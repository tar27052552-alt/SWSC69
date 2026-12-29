import { useEffect, useState, useCallback } from 'react';
import {
  Shield, CheckCircle2, Sparkles, Banknote, ArrowLeftRight, Settings,
  Plus, Trash2, Eye, Edit2, Calendar, CalendarOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { DUTY_LABELS, getThaiTodayStr, getSchoolDayStatus } from '../lib/dutyHelper';
import {
  PageHeader, StatGrid, StatCard, SectionCard, TabBar, StatusBadge,
  Modal, ConfirmDialog, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'attendance', label: 'ตรวจเช็คชื่อ', icon: CheckCircle2 },
  { id: 'duties', label: 'ตรวจรูปเวร', icon: Sparkles },
  { id: 'fines', label: 'ใบสั่งค่าปรับ', icon: Banknote },
  { id: 'swaps', label: 'สลับ/แทนเวร', icon: ArrowLeftRight },
  { id: 'settings', label: 'ตั้งค่าวันเช็คชื่อ', icon: Settings },
];

const WEEKDAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const GATE_LABELS = { gate1: 'ประตูไหมไทย', gate2: 'ประตูอำเภอ', gate3: 'ประตูหน้า รร.' };
const VIOLATION_PRESETS = [
  { label: 'มาสาย (นาที)', defaultAmount: 10 },
  { label: 'ไม่เช็คชื่อเข้า รร.', defaultAmount: 30 },
  { label: 'ไม่ปฏิบัติเวรไหว้', defaultAmount: 100 },
  { label: 'ไม่ทำเวรห้องสภา', defaultAmount: 20 },
  { label: 'ไม่เข้าประชุม', defaultAmount: 30 },
  { label: 'อื่นๆ', defaultAmount: 20 },
];

const isPendingSlip = (f) => !f.paid && (f.payment_status === 'slip_uploaded' || f.payment_status === 'pending_review');

export default function DisciplinePage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 2);

  const [tab, setTab] = useState('attendance');
  const [selectedDate, setSelectedDate] = useState(getThaiTodayStr);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [members, setMembers] = useState([]);
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [eventReport, setEventReport] = useState([]);
  const [greetChecks, setGreetChecks] = useState([]);
  const [cleanChecks, setCleanChecks] = useState([]);
  const [fines, setFines] = useState([]);
  const [swaps, setSwaps] = useState([]);

  // Attendance settings (GPS moved to AdminPage)
  const [enabledDays, setEnabledDays] = useState(['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์']);
  const [disabledDates, setDisabledDates] = useState([]);
  const [substituteDates, setSubstituteDates] = useState([]);
  const [settingsMap, setSettingsMap] = useState({});
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newSubDate, setNewSubDate] = useState('');
  const [newSubReplaceDay, setNewSubReplaceDay] = useState('จันทร์');
  const [sysFlags, setSysFlags] = useState({ checkIn: true, greeting: true, clean: true });

  // Modals
  const [previewImg, setPreviewImg] = useState(null);
  const [fineModalOpen, setFineModalOpen] = useState(false);
  const [editFine, setEditFine] = useState(null);
  const [fineForm, setFineForm] = useState({ user_id: '', violation: 'มาสาย (นาที)', amount: '20', date: getThaiTodayStr(), note: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [fineFilter, setFineFilter] = useState('unpaid');
  const [fineSearch, setFineSearch] = useState('');

  // Swap modal
  const [swapForm, setSwapForm] = useState({ date: getThaiTodayStr(), duty_type: 'greeting_gate1', original_nickname: '', substitute_nickname: '' });

  const loadData = useCallback(async () => {
    try {
      const [
        usersRes,
        attRes,
        evRepRes,
        greetRes,
        cleanRes,
        finesRes,
        swapsRes,
        settingsRes,
      ] = await Promise.all([
        supabase.from('users').select('id, name, nickname, dept_id, role').order('nickname', { ascending: true }),
        supabase.from('student_attendance').select('*').eq('date', selectedDate).order('time', { ascending: true }),
        supabase.rpc('get_event_attendance_report', { p_date: selectedDate }).then((r) => r).catch(() => ({ data: [] })),
        supabase.from('greeting_duty_checks').select('*').eq('date', selectedDate),
        supabase.from('clean_duty_checks').select('*').eq('date', selectedDate),
        supabase.from('discipline_fines').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('duty_swaps').select('*').order('date', { ascending: false }).limit(80),
        supabase.from('attendance_settings').select('*'),
      ]);

      const activeMembers = (usersRes.data || []).filter((u) => u.role !== 'admin');
      setMembers(activeMembers);
      setAttendanceRows(attRes.data || []);
      setEventReport(Array.isArray(evRepRes.data) ? evRepRes.data : []);
      setGreetChecks(greetRes.data || []);
      setCleanChecks(cleanRes.data || []);
      setFines(finesRes.data || []);
      setSwaps(swapsRes.data || []);

      const map = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]));
      setSettingsMap(map);
      if (Array.isArray(map.enabled_days)) setEnabledDays(map.enabled_days);
      if (Array.isArray(map.disabled_dates)) setDisabledDates(map.disabled_dates);
      if (Array.isArray(map.substitute_dates)) setSubstituteDates(map.substitute_dates);
      setSysFlags({
        checkIn: map.check_in_active !== false && map.check_in_active !== 'false',
        greeting: map.greeting_duty_active !== false && map.greeting_duty_active !== 'false',
        clean: map.clean_duty_active !== false && map.clean_duty_active !== 'false',
      });
    } catch {
      // ignore load errors
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  // Manual Attendance Status Set/Update
  const setMemberAttendance = async (member, status) => {
    if (!canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      const existing = attendanceRows.find((a) => String(a.user_id) === String(member.id));
      if (existing) {
        const { error } = await supabase
          .from('student_attendance')
          .update({ status, is_manual: true })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('student_attendance').insert({
          user_id: String(member.id),
          user_name: member.name,
          nickname: member.nickname,
          date: selectedDate,
          time: status === 'leave' ? 'ลา' : (status === 'missing' || status === 'absent') ? '-' : 'บันทึกโดยปกครอง',
          status,
          is_manual: true,
        });
        if (error) throw error;
      }
      setNotice({ tone: 'success', text: `อัปเดตสถานะเช็คชื่อของ ${member.nickname || member.name} แล้ว` });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกสถานะเช็คชื่อไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  // Fines CRUD
  const openNewFine = () => {
    setEditFine(null);
    setFineForm({ user_id: '', violation: 'มาสาย (นาที)', amount: '20', date: selectedDate, note: '' });
    setFineModalOpen(true);
  };

  const openEditFine = (fine) => {
    setEditFine(fine);
    setFineForm({
      user_id: String(fine.user_id || ''),
      violation: fine.violation || 'อื่นๆ',
      amount: String(fine.amount || 0),
      date: fine.date || selectedDate,
      note: fine.note || '',
    });
    setFineModalOpen(true);
  };

  const saveFine = async (e) => {
    e.preventDefault();
    if (!canManage) return;
    const amt = Number(fineForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setNotice({ tone: 'error', text: 'กรุณาระบุยอดค่าปรับมากกว่า 0 บาท' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (editFine) {
        const { error } = await supabase
          .from('discipline_fines')
          .update({ violation: fineForm.violation, amount: amt, date: fineForm.date, note: fineForm.note.trim() })
          .eq('id', editFine.id);
        if (error) throw error;
        setNotice({ tone: 'success', text: 'แก้ไขใบสั่งค่าปรับเรียบร้อยแล้ว' });
      } else {
        const target = members.find((m) => String(m.id) === String(fineForm.user_id));
        if (!target) throw new Error('กรุณาเลือกสมาชิก');
        const { error } = await supabase.from('discipline_fines').insert({
          user_id: String(target.id),
          user_name: target.name,
          nickname: target.nickname,
          violation: fineForm.violation,
          amount: amt,
          date: fineForm.date,
          note: fineForm.note.trim(),
          by: user.nickname || user.name,
          paid: false,
        });
        if (error) throw error;
        await supabase.from('notifications').insert({
          user_id: String(target.id),
          type: 'fine',
          message: `คุณได้รับใบสั่งค่าปรับ ${amt} บาท (${fineForm.violation})${fineForm.note ? ` — ${fineForm.note.trim()}` : ''}`,
          read: false,
        });
        sendDiscordEmbedViaGAS(
          `💸 ออกใบสั่งค่าปรับ — ${target.nickname || target.name}`,
          `ข้อหา: **${fineForm.violation}** | ยอด **${amt} บาท** | วันที่ ${fineForm.date}${fineForm.note ? `\nหมายเหตุ: ${fineForm.note.trim()}` : ''}`,
          15158332,
          [],
          null,
          'discipline',
        );
        setNotice({ tone: 'success', text: `ออกใบสั่งค่าปรับให้ ${target.nickname || target.name} เรียบร้อยแล้ว` });
      }
      setFineModalOpen(false);
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกใบสั่งค่าปรับไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteFine = async () => {
    if (!deleteTarget || !canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('discipline_fines').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      setDeleteTarget(null);
      setNotice({ tone: 'success', text: 'ลบใบสั่งค่าปรับเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบใบสั่งไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  // Duty Swaps CRUD
  const addSwap = async (e) => {
    e.preventDefault();
    if (!canManage || !swapForm.original_nickname || !swapForm.substitute_nickname) return;
    if (swapForm.original_nickname === swapForm.substitute_nickname) {
      setNotice({ tone: 'error', text: 'ผู้มีเวรเดิมและผู้แทนต้องเป็นคนละคนกัน' });
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from('duty_swaps').insert({
        ...swapForm,
        original_nickname: swapForm.original_nickname.trim(),
        substitute_nickname: swapForm.substitute_nickname.trim(),
        created_by: user.nickname || user.name,
      });
      if (error) throw error;

      // If an auto-fine already fired for the original member on this date, transfer it to the new substitute (or clear it if the substitute already checked in on time)
      const isGreetingSwap = swapForm.duty_type.startsWith('greeting_');
      const isCleanSwap = swapForm.duty_type === 'clean_room';
      if (isGreetingSwap || isCleanSwap) {
        const violation = isGreetingSwap ? 'ไม่ปฏิบัติเวรไหว้' : 'ไม่ทำเวรห้องสภา';
        const origNick = swapForm.original_nickname.trim();
        const subNick = swapForm.substitute_nickname.trim();
        const { data: origFines } = await supabase
          .from('discipline_fines')
          .select('id, note')
          .eq('date', swapForm.date)
          .eq('nickname', origNick)
          .eq('violation', violation)
          .eq('paid', false)
          .eq('by', 'ระบบอัตโนมัติ');

        if (origFines?.length) {
          const checkTable = isGreetingSwap ? 'greeting_duty_checks' : 'clean_duty_checks';
          const { data: subChecks } = await supabase
            .from(checkTable)
            .select('status')
            .eq('date', swapForm.date)
            .eq('nickname', subNick);
          const subDoneOnTime = (subChecks || []).some((c) => (isGreetingSwap ? c.status !== 'late' : c.status === 'done'));
          const subUser = members.find((u) => (u.nickname || '').trim() === subNick);

          for (const f of origFines) {
            if (subDoneOnTime || !subUser) {
              await supabase.from('discipline_fines').delete().eq('id', f.id);
            } else {
              const nextAmount = isGreetingSwap ? 100 : (subUser.dept_id === 2 ? 40 : 20);
              await supabase.from('discipline_fines').update({
                user_id: String(subUser.id),
                user_name: subUser.name,
                nickname: subNick,
                amount: nextAmount,
                note: `${f.note || violation} (โอนค่าปรับให้ผู้รับเวรแทน ${origNick})`,
              }).eq('id', f.id);
            }
          }
        }
      }

      setNotice({ tone: 'success', text: 'บันทึกรายการสลับเวรเรียบร้อยแล้ว (ระบบจะคิดค่าปรับกับผู้รับเวรแทนหากไม่ปฏิบัติเวร)' });
      sendDiscordEmbedViaGAS(
        `🔄 สลับ/แทนเวร (${swapForm.date})`,
        `**${DUTY_LABELS[swapForm.duty_type] || swapForm.duty_type}**: ${swapForm.original_nickname} → **${swapForm.substitute_nickname}**`,
        15844367,
        [],
        null,
        'duty',
      );
      setSwapForm({ date: selectedDate, duty_type: 'greeting_gate1', original_nickname: '', substitute_nickname: '' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกการสลับเวรไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const deleteSwap = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('duty_swaps').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบรายการสลับเวรไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  // Save Attendance Settings
  const upsertSetting = async (key, value) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('attendance_settings').upsert({ key, value }, { onConflict: 'key' });
      if (error) throw error;
      setNotice({ tone: 'success', text: 'บันทึกการตั้งค่าเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกการตั้งค่าไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const updateCalendarException = async (kind, date, remove = false, replaceDay = 'จันทร์') => {
    if (!canManage || !date) return false;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.rpc('set_council_calendar_exception', {
        p_kind: kind,
        p_date: date,
        p_remove: remove,
        p_replace_day: replaceDay,
      });
      if (error) throw error;
      setNotice({ tone: 'success', text: remove ? 'ลบวันยกเว้นเรียบร้อยแล้ว' : 'บันทึกวันยกเว้นเรียบร้อยแล้ว' });
      await loadData();
      return true;
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกวันยกเว้นไม่สำเร็จ' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายปกครอง..." />;

  const attByUser = Object.fromEntries(attendanceRows.map((a) => [String(a.user_id), a]));
  const onTimeCount = attendanceRows.filter((a) => a.status === 'on_time' || a.status === 'present').length;
  const lateCount = attendanceRows.filter((a) => a.status === 'late').length;
  const unpaidFines = fines.filter((f) => !f.paid);
  const filteredFines = fines.filter((f) => {
    if (fineFilter === 'unpaid' && f.paid) return false;
    if (fineFilter === 'paid' && !f.paid) return false;
    if (fineSearch.trim()) {
      const q = fineSearch.trim().toLowerCase();
      return `${f.nickname || ''} ${f.user_name || ''} ${f.violation || ''} ${f.note || ''}`.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        icon={Shield}
        eyebrow="DISCIPLINE DEPARTMENT"
        title="ฝ่ายปกครอง"
        subtitle="ตรวจเช็คชื่อรายวัน ตรวจรูปเวร ออกใบสั่งค่าปรับ สลับเวร และตั้งค่าวันเปิด-ปิดระบบเช็คชื่อ"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="date"
              className="input"
              style={{ width: 160 }}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            {canManage && (
              <button type="button" className="btn btn-primary" onClick={openNewFine}>
                <Plus size={15} /> ออกใบสั่งค่าปรับ
              </button>
            )}
          </div>
        }
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <StatGrid columns={4}>
        <StatCard icon={CheckCircle2} label={`มาตรงเวลา (${selectedDate})`} value={onTimeCount} sub={`จากสมาชิก ${members.length} คน`} tone="emerald" />
        <StatCard icon={Calendar} label={`มาสาย (${selectedDate})`} value={lateCount} tone={lateCount > 0 ? 'gold' : 'purple'} />
        <StatCard icon={Sparkles} label="ส่งรูปเวรวันนี้" value={`${greetChecks.length + cleanChecks.length}`} sub={`ยืนไหว้ ${greetChecks.length} • ห้องสภา ${cleanChecks.length}`} tone="purple" />
        <StatCard icon={Banknote} label="ค่าปรับค้างชำระ" value={`${unpaidFines.reduce((s, f) => s + Number(f.amount || 0), 0).toLocaleString()} ฿`} sub={`${unpaidFines.length} รายการ`} tone="rose" />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <TabBar tabs={TABS} active={tab} onChange={setTab} />
      </div>

      <div style={{ marginTop: 16 }}>
        {/* TAB 1: Daily Attendance */}
        {tab === 'attendance' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {eventReport.length > 0 && (
              <SectionCard title={`รายงานเช็คชื่อกิจกรรม (${selectedDate})`} subtitle="ข้อมูลจากกติกาเช็คชื่อกิจกรรมรายวัน">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
                  {eventReport.map((row) => (
                    <div key={row.user_id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{row.nickname || row.name}</div>
                        <div style={{ fontSize: 11.5, color: '#71717a' }}>{row.context?.title || 'กิจกรรม'}</div>
                      </div>
                      <StatusBadge tone={row.context?.status === 'on_time' ? 'emerald' : row.context?.status === 'late' ? 'amber' : 'purple'}>
                        {row.context?.status || '-'}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}

            {!getSchoolDayStatus(selectedDate, { ...settingsMap, enabled_days: enabledDays, disabled_dates: disabledDates, substitute_dates: substituteDates }).isOpen ? (
              <SectionCard title={`เช็คชื่อประจำวันที่ ${selectedDate}`}>
                <EmptyState
                  icon={CalendarOff}
                  title={`วันหยุด — งดเช็คชื่อประจำวัน (${selectedDate})`}
                  description={getSchoolDayStatus(selectedDate, { ...settingsMap, enabled_days: enabledDays, disabled_dates: disabledDates, substitute_dates: substituteDates }).reason}
                />
              </SectionCard>
            ) : (
            <SectionCard title={`รายชื่อเช็คชื่อประจำวันที่ ${selectedDate}`} subtitle="ดูรูปเซลฟี่ และปรับสถานะเช็คชื่อรายบุคคลได้ทันที">
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th>สมาชิก</th>
                      <th>เวลา</th>
                      <th>สถานะ</th>
                      <th>รูปยืนยัน</th>
                      {canManage && <th style={{ textAlign: 'right' }}>บันทึก / แก้สถานะ</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const rec = attByUser[String(m.id)];
                      const currentStatus = !rec
                        ? ''
                        : rec.status === 'present'
                          ? 'on_time'
                          : rec.status === 'absent'
                            ? 'missing'
                            : rec.status;
                      const selectStyleMap = {
                        on_time: { backgroundColor: '#f0fdf4', borderColor: '#86efac', color: '#15803d' },
                        late: { backgroundColor: '#fffbeb', borderColor: '#fcd34d', color: '#b45309' },
                        leave: { backgroundColor: '#faf5ff', borderColor: '#d8b4fe', color: '#6b21a8' },
                        missing: { backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#b91c1c' },
                      };
                      const statusColors = selectStyleMap[currentStatus] || { backgroundColor: '#fcfbff', borderColor: '#dfd4ec', color: '#71717a' };
                      return (
                        <tr key={m.id}>
                          <td>
                            <strong>{m.nickname || m.name}</strong>
                            <div style={{ fontSize: 11.5, color: '#71717a' }}>{m.name}</div>
                          </td>
                          <td>{rec?.time || '–'}</td>
                          <td>
                            {!rec ? (
                              <StatusBadge tone="rose">ยังไม่เช็ค</StatusBadge>
                            ) : rec.status === 'on_time' || rec.status === 'present' ? (
                              <StatusBadge tone="emerald">มาปกติ</StatusBadge>
                            ) : rec.status === 'late' ? (
                              <StatusBadge tone="amber">มาสาย</StatusBadge>
                            ) : rec.status === 'leave' ? (
                              <StatusBadge tone="purple">ลา</StatusBadge>
                            ) : (
                              <StatusBadge tone="rose">ขาด</StatusBadge>
                            )}
                          </td>
                          <td>
                            {rec?.photo ? (
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewImg(transformGoogleDriveUrl(rec.photo))}>
                                <Eye size={13} /> ดูรูป
                              </button>
                            ) : '–'}
                          </td>
                          {canManage && (
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <select
                                className="input"
                                aria-label={`สถานะเช็คชื่อของ ${m.nickname || m.name}`}
                                disabled={busy}
                                value={currentStatus}
                                onChange={(e) => {
                                  if (e.target.value) setMemberAttendance(m, e.target.value);
                                }}
                                style={{
                                  width: 'auto',
                                  minWidth: 136,
                                  padding: '5px 32px 5px 10px',
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  ...statusColors,
                                }}
                              >
                                <option value="">-- ยังไม่เช็ค --</option>
                                <option value="on_time">ปกติ</option>
                                <option value="late">สาย</option>
                                <option value="leave">ลา</option>
                                <option value="missing">ขาด</option>
                              </select>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>
            )}
          </div>
        )}

        {/* TAB 2: Daily Duty Photos */}
        {tab === 'duties' && (
          !getSchoolDayStatus(selectedDate, { ...settingsMap, enabled_days: enabledDays, disabled_dates: disabledDates, substitute_dates: substituteDates }).isOpen ? (
            <SectionCard title={`ตรวจรูปเวรประจำวันที่ ${selectedDate}`}>
              <EmptyState
                icon={CalendarOff}
                title="วันหยุด — งดเวรยืนไหว้และเวรทำความสะอาดห้องสภา"
                description={getSchoolDayStatus(selectedDate, { ...settingsMap, enabled_days: enabledDays, disabled_dates: disabledDates, substitute_dates: substituteDates }).reason}
              />
            </SectionCard>
          ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            <SectionCard title={`เวรยืนไหว้ (${selectedDate})`} subtitle={`ส่งแล้ว ${greetChecks.length} รายการ`}>
              {greetChecks.length === 0 ? (
                <EmptyState icon={Sparkles} title="ยังไม่มีผู้ส่งรูปเวรยืนไหว้" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {greetChecks.map((g) => (
                    <div key={g.id} style={{ padding: 10, borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{g.nickname}</div>
                        <div style={{ fontSize: 12, color: '#71717a' }}>{GATE_LABELS[g.gate] || g.gate}</div>
                      </div>
                      {g.photo && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewImg(transformGoogleDriveUrl(g.photo))}>
                          <Eye size={13} /> ดูรูป
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard title={`เวรทำความสะอาดห้องสภา (${selectedDate})`} subtitle={`ส่งแล้ว ${cleanChecks.length} รายการ`}>
              {cleanChecks.length === 0 ? (
                <EmptyState icon={Sparkles} title="ยังไม่มีผู้ส่งรูปเวรห้องสภา" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {cleanChecks.map((c) => (
                    <div key={c.id} style={{ padding: 10, borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{c.nickname}</div>
                        <div style={{ fontSize: 12, color: '#71717a' }}>ส่งงานเรียบร้อย</div>
                      </div>
                      {c.photo && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewImg(transformGoogleDriveUrl(c.photo))}>
                          <Eye size={13} /> ดูรูป
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
          )
        )}

        {/* TAB 3: Fines Management */}
        {tab === 'fines' && (
          <SectionCard
            title="รายการใบสั่งค่าปรับทั้งหมด"
            actions={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input className="input" style={{ width: 180 }} placeholder="ค้นหาชื่อ/ข้อหา..." value={fineSearch} onChange={(e) => setFineSearch(e.target.value)} />
                <select className="input" style={{ width: 130 }} value={fineFilter} onChange={(e) => setFineFilter(e.target.value)}>
                  <option value="unpaid">ค้างชำระ</option>
                  <option value="paid">ชำระแล้ว</option>
                  <option value="all">ทั้งหมด</option>
                </select>
              </div>
            }
          >
            {filteredFines.length === 0 ? (
              <EmptyState icon={Banknote} title="ไม่พบรายการใบสั่งค่าปรับ" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>สมาชิก</th>
                      <th>ข้อหา / หมายเหตุ</th>
                      <th>ยอดเงิน</th>
                      <th>สถานะ</th>
                      {canManage && <th style={{ textAlign: 'right' }}>จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFines.map((f) => (
                      <tr key={f.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{f.date}</td>
                        <td><strong>{f.nickname || f.user_name}</strong></td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{f.violation}</div>
                          {f.note && <div style={{ fontSize: 11.5, color: '#71717a' }}>{f.note}</div>}
                        </td>
                        <td><strong>{Number(f.amount || 0).toLocaleString()} ฿</strong></td>
                        <td>
                          {f.paid ? (
                            <StatusBadge tone="emerald">ชำระแล้ว</StatusBadge>
                          ) : isPendingSlip(f) ? (
                            <StatusBadge tone="amber">รอตรวจสลิป</StatusBadge>
                          ) : (
                            <StatusBadge tone="rose">ค้างชำระ</StatusBadge>
                          )}
                        </td>
                        {canManage && (
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditFine(f)} style={{ marginRight: 6 }}>
                              <Edit2 size={13} />
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(f)}>
                              <Trash2 size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {/* TAB 4: Duty Swaps (Discipline-only) */}
        {tab === 'swaps' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            {canManage && (
              <SectionCard title="เพิ่มรายการสลับ / แทนเวรเฉพาะวัน">
                <form onSubmit={addSwap} style={{ display: 'grid', gap: 10 }}>
                  <Field label="วันที่" required>
                    <input className="input" type="date" value={swapForm.date} onChange={(e) => setSwapForm((p) => ({ ...p, date: e.target.value }))} required />
                  </Field>
                  <Field label="ประเภทเวร" required>
                    <select className="input" value={swapForm.duty_type} onChange={(e) => setSwapForm((p) => ({ ...p, duty_type: e.target.value }))}>
                      {Object.entries(DUTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="ผู้มีเวรเดิม" required>
                    <select className="input" value={swapForm.original_nickname} onChange={(e) => setSwapForm((p) => ({ ...p, original_nickname: e.target.value }))} required>
                      <option value="">-- เลือกสมาชิก --</option>
                      {members.map((m) => <option key={m.id} value={m.nickname}>{m.nickname} ({m.name})</option>)}
                    </select>
                  </Field>
                  <Field label="ผู้ที่มาแทนเวร" required>
                    <select className="input" value={swapForm.substitute_nickname} onChange={(e) => setSwapForm((p) => ({ ...p, substitute_nickname: e.target.value }))} required>
                      <option value="">-- เลือกสมาชิก --</option>
                      {members.map((m) => <option key={m.id} value={m.nickname}>{m.nickname} ({m.name})</option>)}
                    </select>
                  </Field>
                  <button type="submit" className="btn btn-primary" disabled={busy}>บันทึกการแทนเวร</button>
                </form>
              </SectionCard>
            )}

            <SectionCard title="รายการสลับเวรล่าสุด">
              {swaps.length === 0 ? (
                <EmptyState icon={ArrowLeftRight} title="ยังไม่มีรายการสลับเวร" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {swaps.map((sw) => (
                    <div key={sw.id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{sw.date} • {DUTY_LABELS[sw.duty_type] || sw.duty_type}</div>
                        <div style={{ fontSize: 12.5, color: '#52525b' }}>{sw.original_nickname} → <strong>{sw.substitute_nickname}</strong></div>
                      </div>
                      {canManage && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => deleteSwap(sw.id)} disabled={busy}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        )}

        {/* TAB 5: Attendance Day & System Toggles (GPS moved to AdminPage) */}
        {tab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <SectionCard title="สวิตช์เปิด-ปิดระบบประจำวัน" subtitle="การตั้งค่าพิกัด GPS และรัศมีโรงเรียนย้ายไปอยู่ที่หน้า จัดการสมาชิก & พิกัด (Admin)">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                {[
                  { key: 'check_in_active', label: 'ระบบเช็คชื่อเข้าโรงเรียน', val: sysFlags.checkIn },
                  { key: 'greeting_duty_active', label: 'ระบบเวรยืนไหว้', val: sysFlags.greeting },
                  { key: 'clean_duty_active', label: 'ระบบเวรห้องสภา', val: sysFlags.clean },
                ].map((item) => (
                  <div key={item.key} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>{item.label}</span>
                    <button
                      type="button"
                      disabled={!canManage || busy}
                      className={`btn btn-sm ${item.val ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => upsertSetting(item.key, !item.val)}
                    >
                      {item.val ? 'เปิดใช้งาน' : 'ปิดชั่วคราว'}
                    </button>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="วันที่เปิดเช็คชื่อในสัปดาห์">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {WEEKDAYS.map((day) => {
                  const active = enabledDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={!canManage || busy}
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => {
                        const next = active ? enabledDays.filter((d) => d !== day) : [...enabledDays, day];
                        setEnabledDays(next);
                        upsertSetting('enabled_days', next);
                      }}
                    >
                      วัน{day}
                    </button>
                  );
                })}
              </div>
            </SectionCard>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
              <SectionCard title="วันหยุดพิเศษ (งดเช็คชื่อ)">
                {canManage && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                    <input className="input" type="date" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} />
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={!newHolidayDate || busy}
                      onClick={async () => {
                        const existingDates = disabledDates.map((x) => (typeof x === 'string' ? x : x?.date));
                        if (existingDates.includes(newHolidayDate)) return;
                        const ok = await updateCalendarException('holiday', newHolidayDate, false);
                        if (ok) setNewHolidayDate('');
                      }}
                    >
                      เพิ่ม
                    </button>
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {disabledDates.map((item, idx) => {
                    const dateStr = typeof item === 'string' ? item : item?.date || '';
                    const label = typeof item === 'object' && item?.reason ? `${dateStr} (${item.reason})` : dateStr;
                    return (
                      <span key={`${dateStr}-${idx}`} style={{ padding: '4px 10px', borderRadius: 999, background: '#fee2e2', color: '#991b1b', fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {label}
                        {canManage && (
                          <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, fontWeight: 800 }} onClick={() => updateCalendarException('holiday', dateStr, true)}>×</button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </SectionCard>

              <SectionCard title="วันเรียนชดเชย (เปิดเช็คชื่อเพิ่ม)">
                {canManage && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                    <input className="input" style={{ flex: '1 1 140px' }} type="date" value={newSubDate} onChange={(e) => setNewSubDate(e.target.value)} />
                    <select className="input" style={{ width: 130 }} value={newSubReplaceDay} onChange={(e) => setNewSubReplaceDay(e.target.value)}>
                      {WEEKDAYS.slice(0, 5).map((w) => <option key={w} value={w}>แทนวัน{w}</option>)}
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={!newSubDate || busy}
                      onClick={async () => {
                        const existingDates = substituteDates.map((x) => (typeof x === 'string' ? x : x?.date));
                        if (existingDates.includes(newSubDate)) return;
                        const ok = await updateCalendarException('substitute', newSubDate, false, newSubReplaceDay);
                        if (ok) setNewSubDate('');
                      }}
                    >
                      เพิ่ม
                    </button>
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {substituteDates.map((item, idx) => {
                    const dateStr = typeof item === 'string' ? item : item?.date || '';
                    const replaceDay = typeof item === 'object' && item?.replaceDay ? item.replaceDay : '';
                    return (
                      <span key={`${dateStr}-${idx}`} style={{ padding: '4px 10px', borderRadius: 999, background: '#f3e8ff', color: '#5b21b6', fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {dateStr}{replaceDay ? ` (แทนวัน${replaceDay})` : ''}
                        {canManage && (
                          <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, fontWeight: 800 }} onClick={() => updateCalendarException('substitute', dateStr, true)}>×</button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </SectionCard>
            </div>
          </div>
        )}
      </div>

      {/* Issue / Edit Fine Modal */}
      <Modal
        open={fineModalOpen}
        onClose={() => setFineModalOpen(false)}
        title={editFine ? 'แก้ไขใบสั่งค่าปรับ' : 'ออกใบสั่งค่าปรับใหม่'}
        width={480}
      >
        <form onSubmit={saveFine} style={{ display: 'grid', gap: 12 }}>
          {!editFine && (
            <Field label="สมาชิก" required>
              <select className="input" value={fineForm.user_id} onChange={(e) => setFineForm((p) => ({ ...p, user_id: e.target.value }))} required>
                <option value="">-- เลือกสมาชิก --</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.nickname} — {m.name}{m.dept_id === 2 ? ' (สารวัตรฯ)' : ''}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="ข้อหา / รายการปรับ" required>
            <select
              className="input"
              value={fineForm.violation}
              onChange={(e) => {
                const preset = VIOLATION_PRESETS.find((v) => v.label === e.target.value);
                setFineForm((p) => ({ ...p, violation: e.target.value, amount: preset ? String(preset.defaultAmount) : p.amount }));
              }}
            >
              {VIOLATION_PRESETS.map((v) => <option key={v.label} value={v.label}>{v.label}</option>)}
            </select>
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="จำนวนเงิน (บาท)" required>
              <input className="input" type="number" min="1" value={fineForm.amount} onChange={(e) => setFineForm((p) => ({ ...p, amount: e.target.value }))} required />
            </Field>
            <Field label="วันที่" required>
              <input className="input" type="date" value={fineForm.date} onChange={(e) => setFineForm((p) => ({ ...p, date: e.target.value }))} required />
            </Field>
          </div>
          <Field label="หมายเหตุ">
            <textarea className="input" rows={2} value={fineForm.note} onChange={(e) => setFineForm((p) => ({ ...p, note: e.target.value }))} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" />
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setFineModalOpen(false)} disabled={busy}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกใบสั่ง'}</button>
          </div>
        </form>
      </Modal>

      {/* Photo Preview Modal */}
      <Modal open={Boolean(previewImg)} onClose={() => setPreviewImg(null)} title="ภาพยืนยัน" width={540}>
        {previewImg && <img src={previewImg} alt="ภาพยืนยัน" style={{ width: '100%', borderRadius: 12 }} />}
      </Modal>

      {/* Delete Fine Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบใบสั่งค่าปรับ"
        message={deleteTarget ? `ยืนยันลบใบสั่งค่าปรับของ ${deleteTarget.nickname || deleteTarget.user_name} (${deleteTarget.amount} บาท)?` : ''}
        confirmText="ลบใบสั่ง"
        busy={busy}
        onConfirm={confirmDeleteFine}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
