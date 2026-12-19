import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Edit2, Trash2,
  MapPin, Clock, Users, Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageCalendar } from '../lib/councilPermissions';
import { defaultEventDay, eventDates, thaiToday, validateEventDays } from '../lib/eventAttendance';
import { getThaiDayFromDateStr, resolveEffectiveSubstitute } from '../lib/dutyHelper';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import EventAttendanceEditor from '../components/EventAttendanceEditor';
import {
  PageHeader, StatusBadge, Modal, ConfirmDialog, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const MONTHS_TH = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const MONTHS_SHORT_TH = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];
const DOW_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MAX_VISIBLE_LANES = 3;

const EVENT_TYPES = {
  event: { label: 'กิจกรรม', barBg: '#8b2fc9', barColor: '#ffffff', bg: '#ede9fe', color: '#5b21b6', tone: 'purple' },
  meeting: { label: 'ประชุมสภา', barBg: '#4a1270', barColor: '#ffffff', bg: '#f3e8ff', color: '#4a1270', tone: 'purple' },
  holiday: { label: 'วันหยุด', barBg: '#d91e18', barColor: '#ffffff', bg: '#fee2e2', color: '#991b1b', tone: 'rose' },
  substitute: { label: 'เรียนชดเชย', barBg: '#d97706', barColor: '#ffffff', bg: '#fef3c7', color: '#92400e', tone: 'gold' },
  deadline: { label: 'กำหนดส่ง', barBg: '#ea580c', barColor: '#ffffff', bg: '#ffedd5', color: '#9a3412', tone: 'amber' },
};

const GATE_LABELS = {
  gate1: 'ประตูไหมไทย',
  gate2: 'ประตูอำเภอ',
  gate3: 'ประตูหน้า รร.',
};

const SUBSTITUTE_DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์'];

function formatDateStr(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function buildMonthWeeks(year, month) {
  const firstOfMonth = new Date(year, month, 1);
  const firstDow = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  const startDate = new Date(year, month, 1 - firstDow);

  const weeks = [];
  for (let i = 0; i < totalCells; i += 7) {
    const days = [];
    for (let j = 0; j < 7; j += 1) {
      const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i + j);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      const d = dt.getDate();
      days.push({
        year: y,
        month: m,
        day: d,
        dateStr: formatDateStr(y, m, d),
        isCurrentMonth: m === month && y === year,
        isWeekend: j === 0 || j === 6,
      });
    }
    weeks.push(days);
  }
  return weeks;
}

function layoutWeekEvents(weekDays, filteredEvents) {
  const weekStart = weekDays[0].dateStr;
  const weekEnd = weekDays[6].dateStr;
  const colByDate = Object.fromEntries(weekDays.map((d, idx) => [d.dateStr, idx]));

  const segments = [];
  filteredEvents.forEach((ev) => {
    const evStart = ev.date;
    const evEnd = ev.end_date && ev.end_date >= ev.date ? ev.end_date : ev.date;
    if (evEnd < weekStart || evStart > weekEnd) return;

    const segStart = evStart < weekStart ? weekStart : evStart;
    const segEnd = evEnd > weekEnd ? weekEnd : evEnd;
    const startCol = colByDate[segStart];
    const endCol = colByDate[segEnd];
    if (startCol === undefined || endCol === undefined) return;

    segments.push({
      ev,
      segStart,
      segEnd,
      startCol,
      endCol,
      span: endCol - startCol + 1,
      continuesBefore: evStart < weekStart,
      continuesAfter: evEnd > weekEnd,
    });
  });

  // Sort: earlier start column first, then longer multi-day bars on top, then deterministic title
  segments.sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    if (b.span !== a.span) return b.span - a.span;
    return (a.ev.title || '').localeCompare(b.ev.title || '', 'th');
  });

  const lanes = [];
  const placed = [];

  segments.forEach((seg) => {
    let assignedLane = -1;
    for (let l = 0; l < lanes.length; l += 1) {
      let free = true;
      for (let c = seg.startCol; c <= seg.endCol; c += 1) {
        if (lanes[l][c]) {
          free = false;
          break;
        }
      }
      if (free) {
        assignedLane = l;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = lanes.length;
      lanes.push(Array(7).fill(false));
    }
    for (let c = seg.startCol; c <= seg.endCol; c += 1) {
      lanes[assignedLane][c] = true;
    }
    placed.push({ ...seg, lane: assignedLane });
  });

  const visibleSegments = placed.filter((s) => s.lane < MAX_VISIBLE_LANES);
  const hiddenCounts = Array(7).fill(0);
  placed.forEach((s) => {
    if (s.lane >= MAX_VISIBLE_LANES) {
      for (let c = s.startCol; c <= s.endCol; c += 1) {
        hiddenCounts[c] += 1;
      }
    }
  });

  return { visibleSegments, hiddenCounts };
}

export default function CalendarPage() {
  const { user } = useAuth();
  const canManage = canManageCalendar(user);
  const todayStr = thaiToday();
  const [initY, initM] = todayStr.split('-').map(Number);

  const [year, setYear] = useState(initY);
  const [month, setMonth] = useState(initM - 1);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [dayModalOpen, setDayModalOpen] = useState(false);
  const [focusedEventId, setFocusedEventId] = useState(null);
  const [filterType, setFilterType] = useState('all');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [events, setEvents] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [dutySwaps, setDutySwaps] = useState([]);
  const [disabledDates, setDisabledDates] = useState([]);
  const [substituteDates, setSubstituteDates] = useState([]);

  // Event modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    date: todayStr,
    endDate: todayStr,
    time: '',
    type: 'event',
    locationCategory: 'internal',
    substituteForDay: 'จันทร์',
    desc: '',
  });
  const [dayRules, setDayRules] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genForm, setGenForm] = useState({ startDate: todayStr, endDate: '2027-03-31', skipHolidays: true });
  const editorEpoch = useRef(0);

  const loadData = useCallback(async () => {
    try {
      const [evRes, usersRes, schedRes, swapRes, settingsRes] = await Promise.all([
        supabase.from('events').select('*').order('date', { ascending: true }),
        supabase.from('user_directory').select('id, name, nickname, dept_id, role').order('name'),
        supabase.from('schedules').select('*'),
        supabase.from('duty_swaps').select('*'),
        supabase.from('attendance_settings').select('*'),
      ]);
      setEvents(evRes.data || []);
      setUsersList((usersRes.data || []).filter((u) => u.role !== 'admin'));
      setSchedules(schedRes.data || []);
      setDutySwaps(swapRes.data || []);
      const sMap = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]));
      setDisabledDates(Array.isArray(sMap.disabled_dates) ? sMap.disabled_dates : []);
      setSubstituteDates(Array.isArray(sMap.substitute_dates) ? sMap.substitute_dates : []);
    } catch {
      // handled by empty state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const filteredEvents = useMemo(
    () => events.filter((ev) => filterType === 'all' || ev.type === filterType),
    [events, filterType],
  );

  // Build Google Calendar week rows (including leading/trailing days of adjacent months)
  const calendarWeeks = useMemo(() => {
    const rawWeeks = buildMonthWeeks(year, month);
    return rawWeeks.map((days) => ({
      days,
      ...layoutWeekEvents(days, filteredEvents),
    }));
  }, [year, month, filteredEvents]);

  const eventsByDate = useMemo(() => {
    const map = {};
    filteredEvents.forEach((ev) => {
      const start = ev.date;
      const end = ev.end_date && ev.end_date >= ev.date ? ev.end_date : ev.date;
      eventDates(start, end).forEach((d) => {
        if (!map[d]) map[d] = [];
        map[d].push(ev);
      });
    });
    return map;
  }, [filteredEvents]);

  const holidayDateSet = useMemo(() => {
    const set = new Set();
    disabledDates.forEach((item) => {
      const d = typeof item === 'string' ? item : item?.date;
      if (d) set.add(d);
    });
    return set;
  }, [disabledDates]);

  const openDayDetail = (dateStr, eventId = null) => {
    setSelectedDate(dateStr);
    setFocusedEventId(eventId);
    setDayModalOpen(true);
  };

  const selectedDayEvents = eventsByDate[selectedDate] || [];
  const selectedDayName = getThaiDayFromDateStr(selectedDate);
  const selectedIsHoliday = disabledDates.some((item) => (typeof item === 'string' ? item === selectedDate : item?.date === selectedDate));
  const selectedIsSubDay = substituteDates.some((item) => (typeof item === 'string' ? item === selectedDate : item?.date === selectedDate));

  // Duties for selected day
  const selectedDayDuties = useMemo(() => {
    const dayScheds = schedules.filter((s) => s.day === selectedDayName);
    const daySwaps = dutySwaps.filter((s) => s.date === selectedDate);
    const result = { greeting: [], clean: [] };
    dayScheds.forEach((s) => {
      const d = s.data || {};
      if (s.type === 'greeting') {
        ['gate1', 'gate2', 'gate3'].forEach((gate) => {
          const gSwaps = daySwaps.filter((sw) => sw.duty_type === `greeting_${gate}`);
          const names = (d[gate] || []).filter((n) => n && n !== '–').map((n) => resolveEffectiveSubstitute(n, gSwaps));
          if (names.length) result.greeting.push({ gate: GATE_LABELS[gate], names });
        });
      } else if (s.type === 'clean_room') {
        const cSwaps = daySwaps.filter((sw) => sw.duty_type === 'clean_room');
        result.clean = (d.members || []).filter((n) => n && n !== '–').map((n) => resolveEffectiveSubstitute(n, cSwaps));
      }
    });
    return result;
  }, [schedules, dutySwaps, selectedDate, selectedDayName]);

  const prevMonth = () => {
    if (month === 0) { setYear((y) => y - 1); setMonth(11); }
    else setMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (month === 11) { setYear((y) => y + 1); setMonth(0); }
    else setMonth((m) => m + 1);
  };
  const goToday = () => {
    const [y, m] = todayStr.split('-').map(Number);
    setYear(y);
    setMonth(m - 1);
    setSelectedDate(todayStr);
  };

  // Sync dayRules when start/end date changes inside modal
  const syncDayRules = (start, end, prevRules) => {
    const dates = eventDates(start, end || start);
    const next = {};
    dates.forEach((d) => {
      next[d] = prevRules[d] || defaultEventDay(d);
    });
    return next;
  };

  const openAddModal = (dateStr = selectedDate) => {
    editorEpoch.current += 1;
    setEditId(null);
    setForm({ title: '', date: dateStr, endDate: dateStr, time: '', type: 'event', locationCategory: 'internal', substituteForDay: 'จันทร์', desc: '' });
    setDayRules({ [dateStr]: defaultEventDay(dateStr) });
    setModalOpen(true);
  };

  const openEditModal = async (ev) => {
    const epoch = ++editorEpoch.current;
    const start = ev.date;
    const end = ev.end_date || ev.date;
    setEditId(ev.id);
    setForm({
      title: ev.title || '',
      date: start,
      endDate: end,
      time: ev.time || '',
      type: ev.type || 'event',
      locationCategory: ev.location_category || 'internal',
      substituteForDay: ev.substitute_for_day === 'พฤหัสบดี' ? 'พฤหัส' : (ev.substitute_for_day || 'จันทร์'),
      desc: ev.description || '',
    });
    setDayRules(syncDayRules(start, end, {}));
    setModalOpen(true);

    if (!['holiday', 'substitute'].includes(ev.type)) {
      try {
        const { data, error } = await supabase.rpc('get_event_attendance_editor', { p_event_id: ev.id });
        if (!error && Array.isArray(data) && editorEpoch.current === epoch) {
          const map = {};
          data.forEach((r) => {
            map[r.date] = {
              date: r.date,
              mode: r.mode || 'exempt',
              opens_at: r.opens_at || '07:00',
              late_at: r.late_at || '07:35',
              closes_at: r.closes_at || '08:00',
              participants: Array.isArray(r.participants) ? r.participants.map(String) : [],
              locked: Boolean(r.locked),
            };
          });
          setDayRules(map);
        }
      } catch {
        // keep default dayRules
      }
    }
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    if (!canManage || !form.title.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const start = form.date;
      const end = form.endDate >= start ? form.endDate : start;
      const isSpecialDay = ['holiday', 'substitute'].includes(form.type);
      const dates = isSpecialDay ? [] : eventDates(start, end);
      const daysPayload = isSpecialDay
        ? []
        : validateEventDays(dates.map((d) => dayRules[d] || defaultEventDay(d)));

      const allParticipants = Array.from(new Set(daysPayload.flatMap((d) => d.participants || [])));
      const eventPayload = {
        title: form.title.trim(),
        date: start,
        end_date: end,
        type: form.type,
        location_category: form.locationCategory,
        description: form.desc.trim(),
        check_attendance: daysPayload.some((d) => d.mode === 'check'),
        ...(form.type === 'substitute' ? { substitute_for_day: form.substituteForDay } : {}),
      };

      const { error } = await supabase.rpc('save_council_event', {
        p_event: eventPayload,
        p_participants: allParticipants,
        p_event_id: editId || null,
        p_days: daysPayload,
      });
      if (error) throw error;

      if (!editId) {
        sendDiscordEmbedViaGAS(
          `กิจกรรมปฏิทินใหม่ — ${form.title.trim()}`,
          `วันที่: **${start}${end !== start ? ` ถึง ${end}` : ''}** | ประเภท: ${EVENT_TYPES[form.type]?.label || form.type}${form.desc ? `\n${form.desc.trim()}` : ''}`,
          10181046,
          [],
          null,
          'general',
        );
      }

      setModalOpen(false);
      setNotice({ tone: 'success', text: editId ? 'แก้ไขกิจกรรมเรียบร้อยแล้ว' : 'เพิ่มกิจกรรมลงปฏิทินเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกกิจกรรมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateMeetings = async (e) => {
    e.preventDefault();
    if (!canManage || !genForm.startDate || !genForm.endDate) return;
    setBusy(true);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc('generate_thursday_meetings', {
        p_start_date: genForm.startDate,
        p_end_date: genForm.endDate,
        p_skip_holidays: Boolean(genForm.skipHolidays),
      });
      if (error) throw error;
      setGenModalOpen(false);
      setNotice({
        tone: 'success',
        text: `สร้างตารางประชุมภายในทุกวันพฤหัสบดีแล้ว ${data?.created ?? 0} ครั้ง (ข้าม ${data?.skipped ?? 0} วันที่มีอยู่แล้วหรือเป็นวันหยุด) และรันเลขต่อเนื่องให้อัตโนมัติ`,
      });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'สร้างตารางประชุมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteEvent = async () => {
    if (!deleteTarget || !canManage) return;
    const isInternalMeeting = /^ประชุมภายในครั้งที่\s*\d+/.test(deleteTarget.title || '');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('delete_council_event', { p_event_id: deleteTarget.id });
      if (error) throw error;
      setDeleteTarget(null);
      setNotice({
        tone: 'success',
        text: isInternalMeeting
          ? 'ยกเลิกการประชุมและรันเลขการประชุมครั้งถัดไปใหม่อัตโนมัติแล้ว'
          : 'ลบกิจกรรมเรียบร้อยแล้ว',
      });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบกิจกรรมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดปฏิทินกิจกรรม..." />;

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto' }}>
      <PageHeader
        icon={CalendarIcon}
        eyebrow="COUNCIL CALENDAR"
        title="ปฏิทินกิจกรรมสภานักเรียน"
        subtitle="มุมมองปฏิทินรายเดือน — แตะที่วันหรือแถบกิจกรรมเพื่อดูรายละเอียด ตารางเวร หรือแก้ไขนัดหมาย"
        actions={
          canManage ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline" onClick={() => setGenModalOpen(true)}>
                <CalendarIcon size={15} /> สร้างประชุมพฤหัสฯ
              </button>
              <button type="button" className="btn btn-primary" onClick={() => openAddModal(selectedDate)}>
                <Plus size={15} /> เพิ่มกิจกรรม
              </button>
            </div>
          ) : null
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      {/* Filter Pills & Month Switcher */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={prevMonth} aria-label="เดือนก่อนหน้า">
            <ChevronLeft size={16} />
          </button>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#1e0a2e', minWidth: 175, textAlign: 'center' }}>
            {MONTHS_TH[month]} {year + 543}
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={nextMonth} aria-label="เดือนถัดไป">
            <ChevronRight size={16} />
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={goToday}>วันนี้</button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${filterType === 'all' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilterType('all')}
          >
            ทั้งหมด
          </button>
          {Object.entries(EVENT_TYPES).map(([key, meta]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${filterType === key ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setFilterType(key)}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 99,
                  background: filterType === key ? '#ffffff' : meta.barBg,
                  display: 'inline-block',
                }}
              />
              {meta.label}
            </button>
          ))}
        </div>
      </div>

      {/* Full-Width Google Calendar Month View */}
      <div className="swsc-gcal-shell">
        <div className="swsc-gcal-header">
          {DOW_SHORT.map((d, idx) => (
            <div key={d} className={`swsc-gcal-dow${idx === 0 || idx === 6 ? ' is-weekend' : ''}`}>
              {d}
            </div>
          ))}
        </div>

        {calendarWeeks.map((week, wIdx) => {
          const hasOverflow = week.hiddenCounts.some((c) => c > 0);
          return (
            <div key={week.days[0].dateStr || wIdx} className="swsc-gcal-week">
              {/* Background interactive day cells */}
              <div className="swsc-gcal-bg-row">
                {week.days.map((dayObj) => {
                  const isSelected = dayObj.dateStr === selectedDate && dayModalOpen;
                  return (
                    <button
                      key={dayObj.dateStr}
                      type="button"
                      aria-label={`ดูรายละเอียดวันที่ ${dayObj.dateStr}`}
                      className={`swsc-gcal-bg-cell${!dayObj.isCurrentMonth ? ' is-outside' : ''}${dayObj.isWeekend ? ' is-weekend' : ''}${isSelected ? ' is-selected' : ''}`}
                      onClick={() => openDayDetail(dayObj.dateStr, null)}
                    />
                  );
                })}
              </div>

              {/* Foreground date numbers + spanning event bars */}
              <div className="swsc-gcal-content">
                <div className="swsc-gcal-dates-row">
                  {week.days.map((dayObj) => {
                    const isToday = dayObj.dateStr === todayStr;
                    const isHoliday = holidayDateSet.has(dayObj.dateStr);
                    const dateLabel = dayObj.day === 1
                      ? `1 ${MONTHS_SHORT_TH[dayObj.month]}`
                      : String(dayObj.day);
                    return (
                      <div
                        key={dayObj.dateStr}
                        className={`swsc-gcal-date-head${!dayObj.isCurrentMonth ? ' is-outside' : ''}${isToday ? ' is-today' : ''}`}
                      >
                        <span className="swsc-gcal-day-num">{dateLabel}</span>
                        {isHoliday && <span className="swsc-gcal-holiday-dot" title="วันหยุดพิเศษ (งดเช็คชื่อ)" />}
                      </div>
                    );
                  })}
                </div>

                <div className="swsc-gcal-lanes">
                  {week.visibleSegments.map((seg) => {
                    const meta = EVENT_TYPES[seg.ev.type] || EVENT_TYPES.event;
                    return (
                      <button
                        key={`${seg.ev.id}-${seg.segStart}`}
                        type="button"
                        className="swsc-gcal-bar"
                        title={seg.ev.title}
                        style={{
                          gridColumn: `${seg.startCol + 1} / span ${seg.span}`,
                          gridRow: seg.lane + 1,
                          background: meta.barBg,
                          color: meta.barColor,
                          borderTopLeftRadius: seg.continuesBefore ? 0 : 6,
                          borderBottomLeftRadius: seg.continuesBefore ? 0 : 6,
                          borderTopRightRadius: seg.continuesAfter ? 0 : 6,
                          borderBottomRightRadius: seg.continuesAfter ? 0 : 6,
                          marginLeft: seg.continuesBefore ? 0 : 3,
                          marginRight: seg.continuesAfter ? 0 : 3,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openDayDetail(seg.segStart, seg.ev.id);
                        }}
                      >
                        <span className="swsc-gcal-bar-text">{seg.ev.title}</span>
                      </button>
                    );
                  })}

                  {hasOverflow && week.hiddenCounts.map((count, colIdx) => {
                    if (count <= 0) return null;
                    const dayObj = week.days[colIdx];
                    return (
                      <button
                        key={`more-${dayObj.dateStr}`}
                        type="button"
                        className="swsc-gcal-more-btn"
                        style={{
                          gridColumn: colIdx + 1,
                          gridRow: MAX_VISIBLE_LANES + 1,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openDayDetail(dayObj.dateStr, null);
                        }}
                      >
                        อีก {count} รายการ
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Color Legend */}
      <div className="swsc-gcal-legend">
        {Object.entries(EVENT_TYPES).map(([key, meta]) => (
          <span key={key} className="swsc-gcal-legend-item">
            <span className="swsc-gcal-legend-swatch" style={{ background: meta.barBg }} />
            {meta.label}
          </span>
        ))}
      </div>

      {/* Day Detail Modal (opens when clicking any day cell or event bar) */}
      <Modal
        open={dayModalOpen}
        onClose={() => setDayModalOpen(false)}
        title={`วัน${selectedDayName}ที่ ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}`}
        subtitle={
          selectedIsHoliday
            ? 'วันหยุดพิเศษ (งดเช็คชื่อและงดเวรประจำวัน)'
            : selectedIsSubDay
              ? 'วันเรียนชดเชย (เปิดเช็คชื่อตามตารางชดเชย)'
              : 'รายละเอียดกิจกรรมและตารางเวรประจำวัน'
        }
        width={600}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {canManage && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setDayModalOpen(false);
                  openAddModal(selectedDate);
                }}
              >
                <Plus size={14} /> เพิ่มกิจกรรมในวันนี้
              </button>
            </div>
          )}

          {/* Events list */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#4a1270', marginBottom: 8 }}>
              กิจกรรมและนัดหมาย ({selectedDayEvents.length})
            </div>
            {selectedDayEvents.length === 0 ? (
              <EmptyState icon={CalendarIcon} title="ไม่มีกิจกรรมในวันนี้" description={canManage ? 'กดปุ่ม "เพิ่มกิจกรรมในวันนี้" เพื่อเพิ่มรายการใหม่' : 'ไม่มีรายการกิจกรรมที่บันทึกไว้ในวันนี้'} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedDayEvents.map((ev) => {
                  const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.event;
                  const isFocused = focusedEventId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: isFocused ? `1.5px solid ${meta.barBg}` : '1px solid #e9dff2',
                        borderLeft: `4px solid ${meta.barBg}`,
                        background: isFocused ? '#faf5ff' : '#fcfbfe',
                        boxShadow: isFocused ? '0 4px 14px rgba(107, 33, 168, 0.1)' : 'none',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5, color: '#1e0a2e' }}>{ev.title}</div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            {ev.location_category && !['holiday', 'substitute'].includes(ev.type) && (
                              <StatusBadge tone="purple">
                                <MapPin size={11} /> {ev.location_category === 'external' ? 'นอกโรงเรียน' : 'ในโรงเรียน'}
                              </StatusBadge>
                            )}
                          </div>
                        </div>
                        {canManage && (
                          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setDayModalOpen(false);
                                openEditModal(ev);
                              }}
                              aria-label="แก้ไข"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setDayModalOpen(false);
                                setDeleteTarget(ev);
                              }}
                              aria-label="ลบ"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 7, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Clock size={12} /> {ev.date}{ev.end_date && ev.end_date !== ev.date ? ` – ${ev.end_date}` : ''}{ev.time ? ` • ${ev.time}` : ''}
                      </div>
                      {ev.description && (
                        <p style={{ fontSize: 12.5, color: '#3f3f46', margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>
                          {ev.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily Duties section */}
          {(selectedDayDuties.greeting.length > 0 || selectedDayDuties.clean.length > 0) && (
            <div style={{ padding: '14px 16px', borderRadius: 14, border: '1px solid #e9dff2', background: '#ffffff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e0a2e' }}>
                  เวรประจำวัน{selectedDayName}
                </div>
                {selectedIsHoliday && <StatusBadge tone="rose">งดเวร (วันหยุด)</StatusBadge>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                {selectedDayDuties.greeting.map((g) => (
                  <div key={g.gate} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingBottom: 6, borderBottom: '1px solid #f3eef9' }}>
                    <span style={{ color: '#52525b', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Users size={13} color="#6b21a8" /> {g.gate}
                    </span>
                    <strong style={{ color: '#1e0a2e', textAlign: 'right' }}>{g.names.join(', ')}</strong>
                  </div>
                ))}
                {selectedDayDuties.clean.length > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ color: '#52525b', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={13} color="#b45309" /> เวรห้องสภา
                    </span>
                    <strong style={{ color: '#1e0a2e', textAlign: 'right' }}>{selectedDayDuties.clean.join(', ')}</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Add / Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !busy && setModalOpen(false)}
        title={editId ? 'แก้ไขกิจกรรมปฏิทิน' : 'เพิ่มกิจกรรมใหม่ลงปฏิทิน'}
        width={640}
      >
        <form onSubmit={handleSaveEvent} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อกิจกรรม / หัวข้อ" required>
            <input className="input" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            <Field label="วันที่เริ่มต้น" required>
              <input
                className="input"
                type="date"
                value={form.date}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  const nextEnd = form.endDate < nextStart ? nextStart : form.endDate;
                  setForm((p) => ({ ...p, date: nextStart, endDate: nextEnd }));
                  setDayRules((prev) => syncDayRules(nextStart, nextEnd, prev));
                }}
                required
              />
            </Field>
            <Field label="วันที่สิ้นสุด" required>
              <input
                className="input"
                type="date"
                min={form.date}
                value={form.endDate}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  setForm((p) => ({ ...p, endDate: nextEnd }));
                  setDayRules((prev) => syncDayRules(form.date, nextEnd, prev));
                }}
                required
              />
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="ประเภท">
              <select className="input" value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}>
                {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="สถานที่จัดกิจกรรม">
              <select className="input" value={form.locationCategory} onChange={(e) => setForm((p) => ({ ...p, locationCategory: e.target.value }))}>
                <option value="internal">ในโรงเรียน (ต้องตรวจ GPS)</option>
                <option value="external">นอกโรงเรียน (ไม่ต้องตรวจ GPS)</option>
              </select>
            </Field>
          </div>
          {form.type === 'substitute' && (
            <Field label="เรียนชดเชยแทนตารางวัน" required>
              <select
                className="input"
                value={form.substituteForDay}
                onChange={(e) => setForm((p) => ({ ...p, substituteForDay: e.target.value }))}
                required
              >
                {SUBSTITUTE_DAYS.map((day) => (
                  <option key={day} value={day}>วัน{day}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="รายละเอียดเพิ่มเติม">
            <textarea className="input" rows={2} value={form.desc} onChange={(e) => setForm((p) => ({ ...p, desc: e.target.value }))} />
          </Field>

          {!['holiday', 'substitute'].includes(form.type) && (
            <EventAttendanceEditor
              start={form.date}
              end={form.endDate || form.date}
              members={usersList}
              rules={dayRules}
              setRules={setDayRules}
              disabled={busy}
              today={todayStr}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)} disabled={busy}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'กำลังบันทึก...' : editId ? 'บันทึกการแก้ไข' : 'เพิ่มกิจกรรม'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={genModalOpen}
        onClose={() => !busy && setGenModalOpen(false)}
        title="สร้างตารางประชุมภายในทุกวันพฤหัสบดี"
        subtitle="ระบบจะสร้าง 'ประชุมภายในครั้งที่ ...' และรันเลขต่อเนื่องให้อัตโนมัติ (เมื่อลบ/เลื่อนวันจะรันเลขใหม่ให้อัตโนมัติ)"
        width={480}
      >
        <form onSubmit={handleGenerateMeetings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="swsc-form-grid">
            <Field label="ตั้งแต่วันที่" required>
              <input
                className="input"
                type="date"
                value={genForm.startDate}
                onChange={(e) => setGenForm((p) => ({ ...p, startDate: e.target.value }))}
                required
              />
            </Field>
            <Field label="จนถึงวันที่" required>
              <input
                className="input"
                type="date"
                min={genForm.startDate}
                value={genForm.endDate}
                onChange={(e) => setGenForm((p) => ({ ...p, endDate: e.target.value }))}
                required
              />
            </Field>
          </div>
          <label className="swsc-checkbox-card">
            <input
              type="checkbox"
              checked={genForm.skipHolidays}
              onChange={(e) => setGenForm((p) => ({ ...p, skipHolidays: e.target.checked }))}
            />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e0a2e' }}>ข้ามวันหยุดพิเศษอัตโนมัติ</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>ไม่สร้างการประชุมในวันที่อยู่ในรายการวันหยุดหรือกิจกรรมประเภทวันหยุด</div>
            </div>
          </label>
          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>วันพฤหัสฯ ที่มีประชุมอยู่แล้วจะไม่สร้างซ้ำ</span>
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setGenModalOpen(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'กำลังสร้าง...' : 'สร้างตารางประชุม'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบกิจกรรม"
        message={
          deleteTarget
            ? /^ประชุมภายในครั้งที่\s*\d+/.test(deleteTarget.title || '')
              ? `ยืนยันยกเลิก "${deleteTarget.title}" ออกจากปฏิทิน? ระบบจะรันเลขการประชุมครั้งถัดไปใหม่อัตโนมัติทันที`
              : `ยืนยันลบกิจกรรม "${deleteTarget.title}" ออกจากปฏิทินหรือไม่?`
            : ''
        }
        confirmText="ลบกิจกรรม"
        busy={busy}
        onConfirm={confirmDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
