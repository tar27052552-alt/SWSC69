import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin, Sparkles, Banknote, Calendar, CalendarOff, CheckCircle2, AlertTriangle,
  Clock, Megaphone, ArrowRight, ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { getThaiTodayStr, getThaiDayFromDateStr, getSchoolDayStatus, resolveEffectiveSubstitute } from '../lib/dutyHelper';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { PageHeader, StatGrid, StatCard, SectionCard, StatusBadge, EmptyState, LoadingSpinner } from '../components/ui/CouncilUI';

const GATE_LABELS = {
  gate1: 'ประตูไหมไทย',
  gate2: 'ประตูอำเภอ',
  gate3: 'ประตูหน้า รร.',
};

const EVENT_TYPE_LABEL = {
  meeting: 'ประชุม',
  event: 'กิจกรรม',
  deadline: 'กำหนดส่ง',
  holiday: 'วันหยุด',
  substitute: 'วันชดเชย',
};

export default function Dashboard() {
  const { user, checkInState, eventContext, notifications } = useAuth();
  const navigate = useNavigate();
  const autoFineRanRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [todayDuties, setTodayDuties] = useState([]);
  const [greetingDone, setGreetingDone] = useState(false);
  const [cleanDone, setCleanDone] = useState(false);
  const [unpaidFinesTotal, setUnpaidFinesTotal] = useState(0);
  const [unpaidFinesCount, setUnpaidFinesCount] = useState(0);
  const [unpaidFeesTotal, setUnpaidFeesTotal] = useState(0);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [systemFlags, setSystemFlags] = useState({ checkIn: true, greeting: true, clean: true });
  const [dayStatus, setDayStatus] = useState(() => ({
    isOpen: true,
    isHoliday: false,
    isSubstitute: false,
    effectiveDayName: getThaiDayFromDateStr(getThaiTodayStr()),
    reason: '',
  }));

  const todayStr = getThaiTodayStr();
  const todayDayName = getThaiDayFromDateStr(todayStr);

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;

    async function loadDashboard() {
      try {
        const [
          schedRes,
          swapRes,
          greetRes,
          cleanRes,
          finesRes,
          feesRes,
          eventsRes,
          settingsRes,
        ] = await Promise.all([
          supabase.from('schedules').select('*'),
          supabase.from('duty_swaps').select('*').eq('date', todayStr),
          supabase.from('greeting_duty_checks').select('*').eq('date', todayStr),
          supabase.from('clean_duty_checks').select('*').eq('date', todayStr),
          supabase.from('discipline_fines').select('*').eq('user_id', String(user.id)).eq('paid', false),
          supabase.rpc('get_my_finance_fees').then((r) => r).catch(() => ({ data: [] })),
          supabase.from('events').select('*').gte('date', todayStr).order('date', { ascending: true }).limit(5),
          supabase.from('attendance_settings').select('*'),
        ]);

        if (!alive) return;

        const settingsMap = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]));
        const status = getSchoolDayStatus(todayStr, settingsMap);
        setDayStatus(status);
        const checkInActive = settingsMap.check_in_active !== 'false' && settingsMap.check_in_active !== false;
        const greetingActive = settingsMap.greeting_duty_active !== 'false' && settingsMap.greeting_duty_active !== false;
        const cleanActive = settingsMap.clean_duty_active !== 'false' && settingsMap.clean_duty_active !== false;
        setSystemFlags({ checkIn: checkInActive, greeting: greetingActive, clean: cleanActive });

        const swaps = swapRes.data || [];
        const duties = [];
        let myGate = null;
        const effectiveScheds = status.isOpen
          ? (schedRes.data || []).filter((s) => s.day === status.effectiveDayName)
          : [];

        const myNick = (user.nickname || '').trim();
        effectiveScheds.forEach((sched) => {
          const d = sched.data || {};
          if (sched.type === 'greeting') {
            ['gate1', 'gate2', 'gate3'].forEach((gate) => {
              const gSwaps = swaps.filter((s) => s.duty_type === `greeting_${gate}`);
              const base = (d[gate] || []).map((m) => String(m || '').trim());
              const eff = base.map((m) => resolveEffectiveSubstitute(m, gSwaps));
              if (myNick && eff.includes(myNick)) {
                myGate = gate;
                duties.push({
                  type: 'greeting',
                  gate,
                  label: `เวรยืนไหว้ (${GATE_LABELS[gate] || gate})`,
                  isSub: !base.includes(myNick),
                });
              }
            });
          } else if (sched.type === 'clean_room') {
            const cSwaps = swaps.filter((s) => s.duty_type === 'clean_room');
            const base = (d.members || []).map((m) => String(m || '').trim());
            const eff = base.map((m) => resolveEffectiveSubstitute(m, cSwaps));
            if (myNick && eff.includes(myNick)) {
              duties.push({
                type: 'clean',
                label: 'เวรทำความสะอาดห้องสภา',
                isSub: !base.includes(myNick),
              });
            }
          } else if (sched.type === 'national_flag' || sched.type === 'color_flag') {
            const fSwaps = swaps.filter((s) => s.duty_type === sched.type);
            const base = (d.members || []).map((m) => String(m || '').trim());
            const eff = base.map((m) => resolveEffectiveSubstitute(m, fSwaps));
            if (myNick && eff.includes(myNick)) {
              duties.push({
                type: 'flag',
                label: sched.type === 'national_flag' ? 'เวรเชิญธงชาติ' : 'เวรเชิญธงสี',
                isSub: !base.includes(myNick),
              });
            }
          }
        });

        setTodayDuties(duties);
        setGreetingDone(
          Boolean(myGate && (greetRes.data || []).some((g) => (g.nickname || '').trim() === myNick && (g.status === 'done' || g.status === 'late'))),
        );
        setCleanDone(
          (cleanRes.data || []).some((c) => (c.nickname || '').trim() === myNick && c.status === 'done'),
        );

        const unpaidFines = finesRes.data || [];
        setUnpaidFinesCount(unpaidFines.length);
        setUnpaidFinesTotal(unpaidFines.reduce((sum, f) => sum + Number(f.amount || 0), 0));

        const unpaidFees = (feesRes.data || []).filter((f) => {
          const entry = f?.payments?.[String(user.id)];
          return !(entry === true || entry?.paid === true);
        });
        setUnpaidFeesTotal(unpaidFees.reduce((sum, f) => sum + Number(f.amount || 0), 0));

        setUpcomingEvents(eventsRes.data || []);

        // Guarded auto-fine check (only runs for Discipline / Admin / President to avoid RLS failures & duplicate fires)
        const canAutoFine = ['admin', 'president'].includes(user.role) || Number(user.deptId) === 2;
        if (canAutoFine && !autoFineRanRef.current) {
          autoFineRanRef.current = true;
          runAutoFineCheck(settingsMap, effectiveScheds, swaps, greetRes.data || [], cleanRes.data || []);
        }
      } catch {
        // non-blocking dashboard load
      } finally {
        if (alive) setLoading(false);
      }
    }

    async function runAutoFineCheck(settingsMap, todayScheds, todaySwaps, todayGreetChecks, todayCleanChecks) {
      try {
        const nowBkk = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
        const hhmm = nowBkk.getHours() * 100 + nowBkk.getMinutes();
        const schoolDay = getSchoolDayStatus(todayStr, settingsMap);
        if (!schoolDay.isOpen) return;

        const { data: allUsers } = await supabase.from('users').select('id, name, nickname, dept_id');
        if (!allUsers?.length) return;
        const userByNick = Object.fromEntries(
          allUsers
            .filter((u) => u.nickname && u.nickname.trim())
            .map((u) => [u.nickname.trim(), u]),
        );

        // 1. Missing or Late Greeting Duty after 07:10 (fine 100 THB — fines effective substitute on swaps)
        if (settingsMap.greeting_duty_active !== false && settingsMap.greeting_duty_active !== 'false' && hhmm >= 711) {
          const { data: existingFines } = await supabase
            .from('discipline_fines')
            .select('user_id, nickname')
            .eq('date', todayStr)
            .eq('violation', 'ไม่ปฏิบัติเวรไหว้');
          const finedNicks = new Set((existingFines || []).map((f) => (f.nickname || '').trim()).filter(Boolean));
          const finedUserIds = new Set((existingFines || []).map((f) => String(f.user_id || '')).filter(Boolean));
          const onTimeNicks = new Set(
            todayGreetChecks
              .filter((g) => g.status !== 'late')
              .map((g) => (g.nickname || '').trim())
              .filter(Boolean),
          );

          for (const sched of todayScheds.filter((s) => s.type === 'greeting')) {
            const d = sched.data || {};
            for (const gate of ['gate1', 'gate2', 'gate3']) {
              const gSwaps = todaySwaps.filter((s) => s.duty_type === `greeting_${gate}`);
              const baseMembers = (d[gate] || []).map((m) => String(m || '').trim()).filter((m) => m && m !== '–');
              for (const origNick of baseMembers) {
                const effNick = (resolveEffectiveSubstitute(origNick, gSwaps) || '').trim();
                const u = userByNick[effNick];
                if (!u || onTimeNicks.has(effNick) || finedNicks.has(effNick) || finedUserIds.has(String(u.id))) continue;
                finedNicks.add(effNick);
                finedUserIds.add(String(u.id));
                const amount = 100;
                const subTag = effNick !== origNick ? ` (รับเวรแทน ${origNick})` : '';
                const note = `มาเวรยืนไหว้สายหลัง 07:10 น. หรือไม่รายงานเวร (${GATE_LABELS[gate]})${subTag}`;
                const { error } = await supabase.from('discipline_fines').insert({
                  user_id: String(u.id),
                  user_name: u.name,
                  nickname: effNick,
                  violation: 'ไม่ปฏิบัติเวรไหว้',
                  amount,
                  date: todayStr,
                  note,
                  by: 'ระบบอัตโนมัติ',
                  paid: false,
                });
                if (!error) {
                  sendDiscordEmbedViaGAS(
                    `🔴 [ปรับอัตโนมัติ] ${effNick} เวรยืนไหว้หลัง 07:10 น.`,
                    `โดนปรับ **${amount} บาท** — ${note} (${todayStr})`,
                    15158332,
                    [],
                    null,
                    'discipline',
                  );
                }
              }
            }
          }
        }

        // 2. Missing Clean Room Duty after 18:00 (fines effective substitute on swaps)
        if (settingsMap.clean_duty_active !== false && settingsMap.clean_duty_active !== 'false' && hhmm >= 1801) {
          const { data: existingFines } = await supabase
            .from('discipline_fines')
            .select('user_id, nickname')
            .eq('date', todayStr)
            .eq('violation', 'ไม่ทำเวรห้องสภา');
          const finedNicks = new Set((existingFines || []).map((f) => (f.nickname || '').trim()).filter(Boolean));
          const finedUserIds = new Set((existingFines || []).map((f) => String(f.user_id || '')).filter(Boolean));
          const checkedNicks = new Set(todayCleanChecks.map((c) => (c.nickname || '').trim()).filter(Boolean));

          for (const sched of todayScheds.filter((s) => s.type === 'clean_room')) {
            const cSwaps = todaySwaps.filter((s) => s.duty_type === 'clean_room');
            const baseMembers = (sched.data?.members || []).map((m) => String(m || '').trim()).filter((m) => m && m !== '–');
            for (const origNick of baseMembers) {
              const effNick = (resolveEffectiveSubstitute(origNick, cSwaps) || '').trim();
              const u = userByNick[effNick];
              if (!u || checkedNicks.has(effNick) || finedNicks.has(effNick) || finedUserIds.has(String(u.id))) continue;
              finedNicks.add(effNick);
              finedUserIds.add(String(u.id));
              const amount = u.dept_id === 2 ? 40 : 20;
              const subTag = effNick !== origNick ? ` (รับเวรแทน ${origNick})` : '';
              const note = `ไม่รายงานเวรห้องสภาภายในเวลา 18:00 น.${subTag}${u.dept_id === 2 ? ' (สารวัตรฯ x2)' : ''}`;
              const { error } = await supabase.from('discipline_fines').insert({
                user_id: String(u.id),
                user_name: u.name,
                nickname: effNick,
                violation: 'ไม่ทำเวรห้องสภา',
                amount,
                date: todayStr,
                note,
                by: 'ระบบอัตโนมัติ',
                paid: false,
              });
              if (!error) {
                sendDiscordEmbedViaGAS(
                  `🔴 [ปรับอัตโนมัติ] ${effNick} ขาดรายงานเวรห้องสภา`,
                  `โดนปรับ **${amount} บาท** — ${note} (${todayStr})`,
                  15158332,
                  [],
                  null,
                  'discipline',
                );
              }
            }
          }
        }
      } catch {
        // non-blocking auto-fine guard
      }
    }

    loadDashboard();
    return () => { alive = false; };
  }, [user, todayStr, todayDayName]);

  const announcements = (notifications || []).filter((n) => n.type === 'announcement').slice(0, 4);
  const totalOwed = unpaidFinesTotal + unpaidFeesTotal;
  const isCheckedIn = Boolean(checkInState?.status);
  const isHolidayCheckInOff = !dayStatus.isOpen && eventContext?.mode !== 'check';

  if (loading) return <LoadingSpinner label="กำลังโหลดหน้าหลัก..." />;

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <PageHeader
        eyebrow={`วัน${todayDayName}ที่ ${new Date(`${todayStr}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}`}
        title={`สวัสดี, ${user?.nickname || user?.name}`}
        subtitle={user?.position || 'คณะกรรมการสภานักเรียน โรงเรียนสรรพวิทยาคม'}
        actions={
          !isCheckedIn && !isHolidayCheckInOff && systemFlags.checkIn && eventContext?.mode !== 'exempt' ? (
            <button type="button" className="btn btn-primary" onClick={() => navigate('/checkin')}>
              <MapPin size={15} /> เช็คชื่อตอนนี้
            </button>
          ) : null
        }
      />

      {/* Event Context Banner */}
      {eventContext && eventContext.mode !== 'regular' && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 14,
            background: 'linear-gradient(135deg, #f3e8ff, #fef3c7)',
            border: '1px solid #d8b4fe',
            marginBottom: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5, color: '#2d1046', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Calendar size={16} color="#6b21a8" /> กิจกรรมวันนี้: {eventContext.title}
            </div>
            <div style={{ fontSize: 12.5, color: '#5b21b6', marginTop: 2 }}>
              {eventContext.mode === 'exempt'
                ? 'วันนี้คุณได้รับยกเว้นการเช็คชื่อเข้าโรงเรียนจากกิจกรรมนี้'
                : `เช็คชื่อกิจกรรม • เปิด ${eventContext.opens_at} • เริ่มสายหลัง ${eventContext.late_at} • ปิด ${eventContext.closes_at}`}
            </div>
          </div>
          {eventContext.mode === 'check' && !isCheckedIn && (
            <button type="button" className="btn btn-primary" onClick={() => navigate('/checkin')}>
              <MapPin size={14} /> เช็คชื่อกิจกรรม
            </button>
          )}
        </div>
      )}

      {/* Top KPI Cards */}
      <StatGrid columns={4}>
        <StatCard
          icon={isHolidayCheckInOff ? CalendarOff : isCheckedIn ? CheckCircle2 : MapPin}
          label="สถานะเช็คชื่อวันนี้"
          value={
            isHolidayCheckInOff
              ? 'วันหยุด'
              : eventContext?.mode === 'exempt'
                ? 'ยกเว้น'
                : !systemFlags.checkIn
                  ? 'ปิดระบบ'
                  : isCheckedIn
                    ? checkInState.time || 'เช็คแล้ว'
                    : 'ยังไม่เช็ค'
          }
          sub={
            isHolidayCheckInOff
              ? 'งดเช็คชื่อประจำวัน'
              : eventContext?.mode === 'exempt'
                ? 'มีกิจกรรมยกเว้น'
                : isCheckedIn
                  ? (
                    checkInState.status === 'late'
                      ? 'มาสาย'
                      : checkInState.status === 'leave'
                        ? 'ลา'
                        : checkInState.status === 'missing' || checkInState.status === 'absent'
                          ? 'ขาด'
                          : checkInState.status === 'activity'
                            ? 'ร่วมกิจกรรม'
                            : 'มาตรงเวลา'
                  )
                  : 'แตะเพื่อไปหน้าเช็คชื่อ'
          }
          tone={
            isHolidayCheckInOff
              ? 'purple'
              : isCheckedIn
                ? (
                  checkInState.status === 'missing' || checkInState.status === 'absent'
                    ? 'rose'
                    : checkInState.status === 'late'
                      ? 'gold'
                      : checkInState.status === 'leave'
                        ? 'purple'
                        : 'emerald'
                )
                : 'purple'
          }
          onClick={() => navigate('/checkin')}
        />
        <StatCard
          icon={!dayStatus.isOpen ? CalendarOff : Sparkles}
          label="เวรประจำวันวันนี้"
          value={!dayStatus.isOpen ? 'วันหยุด' : `${todayDuties.length} รายการ`}
          sub={!dayStatus.isOpen ? 'งดเวรประจำวัน' : todayDuties.length ? todayDuties.map((d) => d.label).join(', ') : 'วันนี้ไม่มีเวร'}
          tone={!dayStatus.isOpen ? 'purple' : todayDuties.length ? 'gold' : 'purple'}
          onClick={() => navigate('/duties')}
        />
        <StatCard
          icon={Banknote}
          label="ยอดค้างชำระทั้งหมด"
          value={`${totalOwed.toLocaleString()} ฿`}
          sub={
            totalOwed > 0
              ? [
                unpaidFinesCount ? `ค่าปรับ ${unpaidFinesCount} รายการ` : '',
                unpaidFeesTotal > 0 ? `ค่าบำรุง ${unpaidFeesTotal.toLocaleString()} ฿` : '',
              ].filter(Boolean).join(' • ')
              : 'ไม่มียอดค้างชำระ'
          }
          tone={totalOwed > 0 ? 'rose' : 'emerald'}
          onClick={() => navigate('/my-fines')}
        />
        <StatCard
          icon={Calendar}
          label="กิจกรรมใกล้ถึง"
          value={`${upcomingEvents.length} งาน`}
          sub={upcomingEvents[0] ? upcomingEvents[0].title : 'ไม่มีกิจกรรมในเร็วๆ นี้'}
          tone="purple"
          onClick={() => navigate('/calendar')}
        />
      </StatGrid>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 18 }}>
        {/* Today's Duties */}
        <SectionCard
          title="เวรประจำวันของฉันวันนี้"
          subtitle={`วัน${todayDayName} (${todayStr})`}
          actions={
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/duties')}>
              ไปหน้าส่งเวร <ArrowRight size={13} />
            </button>
          }
        >
          {!dayStatus.isOpen ? (
            <EmptyState icon={CalendarOff} title="วันหยุด — งดเวรประจำวัน" description={dayStatus.reason} />
          ) : todayDuties.length === 0 ? (
            <EmptyState icon={Sparkles} title="วันนี้คุณไม่มีเวรประจำวัน" description="สามารถดูตารางเวรทั้งสัปดาห์ได้ที่หน้าตารางเวรทั้งหมด" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {todayDuties.map((duty, i) => {
                const done = duty.type === 'greeting' ? greetingDone : duty.type === 'clean' ? cleanDone : false;
                return (
                  <div
                    key={`${duty.type}-${i}`}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: `1px solid ${done ? '#bbf7d0' : '#fde68a'}`,
                      background: done ? '#f0fdf4' : '#fffbeb',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#1e0a2e' }}>
                        {duty.label} {duty.isSub && <StatusBadge tone="purple">แทนเวร</StatusBadge>}
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                        {duty.type === 'greeting'
                          ? 'เช็คชื่อก่อน แล้วส่งรูปที่ประตูภายใน 07:10 น.'
                          : duty.type === 'clean'
                            ? 'ถ่ายรูปห้องสภาส่งภายใน 18:00 น.'
                            : 'ปฏิบัติหน้าที่ตามเวลาเข้าแถว'}
                      </div>
                    </div>
                    {duty.type !== 'flag' && (
                      done ? (
                        <StatusBadge tone="emerald"><CheckCircle2 size={12} /> ส่งแล้ว</StatusBadge>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate(`/duties?tab=${duty.type === 'greeting' ? 'greeting' : 'clean'}`)}
                        >
                          ส่งรูปเวร
                        </button>
                      )
                    )}
                  </div>
                );
              })}
              <div style={{ fontSize: 12, color: '#71717a', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                <ShieldAlert size={13} /> หากต้องการขอสลับ/แทนเวร กรุณาแจ้งฝ่ายปกครองเป็นผู้ดำเนินการในระบบ
              </div>
            </div>
          )}
        </SectionCard>

        {/* Upcoming Events */}
        <SectionCard
          title="กิจกรรมใกล้ถึง"
          subtitle="จากปฏิทินสภานักเรียน"
          actions={
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/calendar')}>
              ดูปฏิทิน <ArrowRight size={13} />
            </button>
          }
        >
          {upcomingEvents.length === 0 ? (
            <EmptyState icon={Calendar} title="ยังไม่มีกิจกรรมเร็วๆ นี้" description="เมื่อฝ่ายปกครองหรือเลขาฯ เพิ่มกิจกรรมจะแสดงที่นี่ทันที" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {upcomingEvents.map((ev) => (
                <div key={ev.id} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>{ev.title}</div>
                    <div style={{ fontSize: 12, color: '#71717a', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Clock size={12} /> {ev.date}{ev.end_date && ev.end_date !== ev.date ? ` – ${ev.end_date}` : ''} {ev.time ? `• ${ev.time}` : ''}
                    </div>
                  </div>
                  <StatusBadge tone={ev.type === 'holiday' ? 'rose' : ev.type === 'meeting' ? 'gold' : 'purple'}>
                    {EVENT_TYPE_LABEL[ev.type] || ev.type || 'กิจกรรม'}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Latest Announcements */}
      <div style={{ marginTop: 16 }}>
        <SectionCard title="ประกาศด่วนล่าสุด" subtitle="แจ้งเตือนสำคัญจากประธานสภาและผู้ดูแลระบบ">
          {announcements.length === 0 ? (
            <EmptyState icon={Megaphone} title="ยังไม่มีประกาศด่วน" description="ประกาศใหม่จะแจ้งเตือนที่กระดิ่งมุมขวาบนและแสดงที่นี่" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {announcements.map((a) => (
                <div key={a.id} style={{ padding: '11px 14px', borderRadius: 12, background: '#faf5ff', border: '1px solid #e9d5ff', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <AlertTriangle size={16} color="#6b21a8" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, color: '#1e0a2e', fontWeight: 600 }}>{a.message}</div>
                    <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 3 }}>
                      {a.created_at ? new Date(a.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
