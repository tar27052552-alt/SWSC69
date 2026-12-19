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
  PageHeader, SectionCard, StatusBadge, Modal, ConfirmDialog, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const MONTHS_TH = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const DOW_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

const EVENT_TYPES = {
  event: { label: 'กิจกรรม', bg: '#ede9fe', color: '#5b21b6', tone: 'purple' },
  meeting: { label: 'ประชุม', bg: '#fef3c7', color: '#92400e', tone: 'gold' },
  deadline: { label: 'กำหนดส่ง', bg: '#ffedd5', color: '#9a3412', tone: 'amber' },
  holiday: { label: 'วันหยุดสภา', bg: '#fee2e2', color: '#991b1b', tone: 'rose' },
  substitute: { label: 'วันเรียนชดเชย', bg: '#dcfce7', color: '#166534', tone: 'emerald' },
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

export default function CalendarPage() {
  const { user } = useAuth();
  const canManage = canManageCalendar(user);
  const todayStr = thaiToday();
  const [initY, initM] = todayStr.split('-').map(Number);

  const [year, setYear] = useState(initY);
  const [month, setMonth] = useState(initM - 1);
  const [selectedDate, setSelectedDate] = useState(todayStr);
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

  // Build calendar cells for current month
  const calendarCells = useMemo(() => {
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = formatDateStr(year, month, d);
      const dow = (firstDow + d - 1) % 7;
      cells.push({ day: d, dateStr, isWeekend: dow === 0 || dow === 6 });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, month]);

  const eventsByDate = useMemo(() => {
    const map = {};
    events.forEach((ev) => {
      if (filterType !== 'all' && ev.type !== filterType) return;
      const start = ev.date;
      const end = ev.end_date || ev.date;
      eventDates(start, end).forEach((d) => {
        if (!map[d]) map[d] = [];
        map[d].push(ev);
      });
    });
    return map;
  }, [events, filterType]);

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
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <PageHeader
        icon={CalendarIcon}
        eyebrow="COUNCIL CALENDAR"
        title="ปฏิทินกิจกรรมสภานักเรียน"
        subtitle="แตะที่วันที่บนปฏิทินเพื่อดูรายละเอียดกิจกรรม ตารางเวร หรือเพิ่มนัดหมายใหม่"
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
          <div style={{ fontWeight: 800, fontSize: 17, color: '#1e0a2e', minWidth: 170, textAlign: 'center' }}>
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
              {meta.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Layout: Monthly Grid + Selected Day Panel */}
      <div className="swsc-cal-layout">
        <div className="swsc-cal-grid">
          {DOW_SHORT.map((d) => (
            <div key={d} className="swsc-cal-dow">{d}</div>
          ))}
          {calendarCells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="swsc-cal-cell is-empty" />;
            const dayEvs = eventsByDate[cell.dateStr] || [];
            const isToday = cell.dateStr === todayStr;
            const isSelected = cell.dateStr === selectedDate;
            const isHoliday = disabledDates.some((item) => (typeof item === 'string' ? item === cell.dateStr : item?.date === cell.dateStr));
            return (
              <button
                key={cell.dateStr}
                type="button"
                className={`swsc-cal-cell${cell.isWeekend ? ' is-weekend' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
                onClick={() => setSelectedDate(cell.dateStr)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <span className="swsc-cal-day-num">{cell.day}</span>
                  {isHoliday && <span style={{ width: 6, height: 6, borderRadius: 99, background: '#dc2626' }} title="วันหยุด" />}
                </div>
                {dayEvs.slice(0, 2).map((ev) => {
                  const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.event;
                  return (
                    <div key={ev.id} className="swsc-cal-pill" style={{ background: meta.bg, color: meta.color }}>
                      {ev.title}
                    </div>
                  );
                })}
                {dayEvs.length > 2 && (
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#6b21a8', paddingLeft: 4 }}>
                    +{dayEvs.length - 2} รายการ
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Date Detail Panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SectionCard
            title={`วัน${selectedDayName}ที่ ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}`}
            subtitle={selectedIsHoliday ? 'วันหยุดพิเศษ (งดเช็คชื่อ)' : selectedIsSubDay ? 'วันเรียนชดเชย (เปิดเช็คชื่อ)' : 'ตารางกิจกรรมประจำวัน'}
            actions={
              canManage ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openAddModal(selectedDate)}>
                  <Plus size={13} /> เพิ่มวันนี้
                </button>
              ) : null
            }
          >
            {selectedDayEvents.length === 0 ? (
              <EmptyState icon={CalendarIcon} title="ไม่มีกิจกรรมในวันนี้" description="เลือกวันอื่นบนปฏิทิน หรือกดปุ่มเพิ่มกิจกรรม" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedDayEvents.map((ev) => {
                  const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.event;
                  return (
                    <div key={ev.id} style={{ padding: 12, borderRadius: 12, border: '1px solid #e9dff2', background: '#faf8fc' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#1e0a2e' }}>{ev.title}</div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            {ev.location_category && (
                              <StatusBadge tone="purple">
                                <MapPin size={11} /> {ev.location_category === 'external' ? 'นอกโรงเรียน' : 'ในโรงเรียน'}
                              </StatusBadge>
                            )}
                          </div>
                        </div>
                        {canManage && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditModal(ev)} aria-label="แก้ไข">
                              <Edit2 size={13} />
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(ev)} aria-label="ลบ">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Clock size={12} /> {ev.date}{ev.end_date && ev.end_date !== ev.date ? ` – ${ev.end_date}` : ''}{ev.time ? ` • ${ev.time}` : ''}
                      </div>
                      {ev.description && <p style={{ fontSize: 12.5, color: '#3f3f46', margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{ev.description}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          {(selectedDayDuties.greeting.length > 0 || selectedDayDuties.clean.length > 0) && (
            <SectionCard title={`เวรประจำวัน${selectedDayName}`} subtitle="รายชื่อผู้รับผิดชอบ (อัปเดตตามการแทนเวร)">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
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
            </SectionCard>
          )}
        </div>
      </div>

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
