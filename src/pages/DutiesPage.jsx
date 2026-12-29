import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Sparkles, HandHeart, MapPin, CheckCircle2, Camera, ShieldAlert, CalendarOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import CameraCapture from '../components/CameraCapture';
import { uploadFileToDrive, transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { getThaiTodayStr, getThaiDayFromDateStr, getSchoolDayStatus, resolveEffectiveSubstitute, DUTY_LABELS } from '../lib/dutyHelper';
import { PageHeader, SectionCard, TabBar, StatusBadge, InlineAlert, LoadingSpinner, EmptyState } from '../components/ui/CouncilUI';

const GATE_LABELS = {
  gate1: 'ประตูไหมไทย',
  gate2: 'ประตูอำเภอ',
  gate3: 'ประตูหน้า รร.',
};

const DEFAULT_GATES = {
  gate1: { lat: 16.7138, lng: 98.5728, radius: 60 },
  gate2: { lat: 16.7126, lng: 98.5733, radius: 60 },
  gate3: { lat: 16.7130, lng: 98.5723, radius: 60 },
};

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function DutiesPage() {
  const { user, checkInState } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'clean' ? 'clean' : 'greeting';

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [myGreetingGate, setMyGreetingGate] = useState(null);
  const [hasCleanDutyToday, setHasCleanDutyToday] = useState(false);
  const [greetingRecord, setGreetingRecord] = useState(null);
  const [cleanRecord, setCleanRecord] = useState(null);
  const [todaySwaps, setTodaySwaps] = useState([]);
  const [gateCoords, setGateCoords] = useState(DEFAULT_GATES);
  const [flags, setFlags] = useState({ greetingActive: true, cleanActive: true });
  const [dayStatus, setDayStatus] = useState(() => ({
    isOpen: true,
    isHoliday: false,
    isSubstitute: false,
    effectiveDayName: getThaiDayFromDateStr(getThaiTodayStr()),
    reason: '',
  }));

  // GPS + Camera state for Greeting Duty
  const [gpsStatus, setGpsStatus] = useState('idle'); // idle | locating | ok | error
  const [gpsMessage, setGpsMessage] = useState('');
  const [showGreetCam, setShowGreetCam] = useState(false);
  const [showCleanCam, setShowCleanCam] = useState(false);

  const todayStr = getThaiTodayStr();
  const todayDayName = getThaiDayFromDateStr(todayStr);

  const handleTabChange = (next) => {
    setSearchParams({ tab: next }, { replace: true });
    setNotice(null);
  };

  const loadDutyState = useCallback(async () => {
    if (!user) return;
    try {
      const [schedRes, swapRes, greetRes, cleanRes, settingsRes] = await Promise.all([
        supabase.from('schedules').select('*'),
        supabase.from('duty_swaps').select('*').eq('date', todayStr),
        supabase.from('greeting_duty_checks').select('*').eq('date', todayStr).eq('nickname', user.nickname || ''),
        supabase.from('clean_duty_checks').select('*').eq('date', todayStr).eq('nickname', user.nickname || ''),
        supabase.from('attendance_settings').select('*'),
      ]);

      const settingsMap = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]));
      const status = getSchoolDayStatus(todayStr, settingsMap);
      setDayStatus(status);
      setFlags({
        greetingActive: settingsMap.greeting_duty_active !== false && settingsMap.greeting_duty_active !== 'false',
        cleanActive: settingsMap.clean_duty_active !== false && settingsMap.clean_duty_active !== 'false',
      });

      const parseGate = (raw, fallback) => {
        if (!raw) return fallback;
        try {
          const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
          return { lat: Number(obj.lat) || fallback.lat, lng: Number(obj.lng) || fallback.lng, radius: Number(obj.radius) || fallback.radius };
        } catch {
          return fallback;
        }
      };
      setGateCoords({
        gate1: parseGate(settingsMap.gate1_coords, DEFAULT_GATES.gate1),
        gate2: parseGate(settingsMap.gate2_coords, DEFAULT_GATES.gate2),
        gate3: parseGate(settingsMap.gate3_coords, DEFAULT_GATES.gate3),
      });

      const swaps = swapRes.data || [];
      setTodaySwaps(swaps);

      const myNick = (user.nickname || '').trim();
      let foundGate = null;
      let foundClean = false;
      const effectiveScheds = (schedRes.data || []).filter((s) => s.day === status.effectiveDayName);
      if (status.isOpen) {
        effectiveScheds.forEach((sched) => {
          const d = sched.data || {};
          if (sched.type === 'greeting') {
            ['gate1', 'gate2', 'gate3'].forEach((gate) => {
              const gSwaps = swaps.filter((s) => s.duty_type === `greeting_${gate}`);
              const eff = (d[gate] || []).map((m) => resolveEffectiveSubstitute(m, gSwaps));
              if (myNick && eff.includes(myNick)) foundGate = gate;
            });
          } else if (sched.type === 'clean_room') {
            const cSwaps = swaps.filter((s) => s.duty_type === 'clean_room');
            const eff = (d.members || []).map((m) => resolveEffectiveSubstitute(m, cSwaps));
            if (myNick && eff.includes(myNick)) foundClean = true;
          }
        });
      }

      setMyGreetingGate(foundGate);
      setHasCleanDutyToday(foundClean);
      setGreetingRecord((greetRes.data || [])[0] || null);
      setCleanRecord((cleanRes.data || [])[0] || null);
    } catch {
      // ignore load error
    } finally {
      setLoading(false);
    }
  }, [user, todayDayName, todayStr]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDutyState();
    }, 0);
    const channel = supabase
      .channel(`duties-swaps-${todayStr}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'duty_swaps' }, () => {
        loadDutyState();
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [loadDutyState, todayStr]);

  const verifyGateGps = () => {
    if (!myGreetingGate) return;
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('เบราว์เซอร์นี้ไม่รองรับ GPS กรุณาเปิดใน Chrome หรือ Safari');
      return;
    }
    setGpsStatus('locating');
    setGpsMessage('กำลังตรวจสอบพิกัดประตูเวร...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const target = gateCoords[myGreetingGate] || DEFAULT_GATES[myGreetingGate];
        const dist = Math.round(haversineMeters(pos.coords.latitude, pos.coords.longitude, target.lat, target.lng));
        if (dist <= target.radius) {
          setGpsStatus('ok');
          setGpsMessage(`อยู่ในรัศมี${GATE_LABELS[myGreetingGate]} (${dist} ม. / รัศมี ${target.radius} ม.)`);
          setShowGreetCam(true);
        } else {
          setGpsStatus('error');
          setGpsMessage(`อยู่นอกรัศมี${GATE_LABELS[myGreetingGate]} (ห่าง ${dist} ม. / กำหนดไม่เกิน ${target.radius} ม.)`);
        }
      },
      () => {
        setGpsStatus('error');
        setGpsMessage('ไม่สามารถดึงพิกัด GPS ได้ กรุณาอนุญาตสิทธิ์ตำแหน่งที่ตั้งในเบราว์เซอร์');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const submitGreetingPhoto = async (dataUrl) => {
    if (!dataUrl || !myGreetingGate || submitting) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const nowBkk = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
      const isLateGreeting = (nowBkk.getHours() * 100 + nowBkk.getMinutes()) >= 711;
      const uploaded = await uploadFileToDrive(dataUrl, `greeting_${todayStr}_${user.nickname}.jpg`, 'duties');
      const photoUrl = uploaded?.url || uploaded;
      const { error } = await supabase.from('greeting_duty_checks').insert({
        nickname: user.nickname,
        date: todayStr,
        gate: myGreetingGate,
        status: isLateGreeting ? 'late' : 'done',
        photo: photoUrl,
      });
      if (error) throw error;
      setShowGreetCam(false);
      setNotice({
        tone: isLateGreeting ? 'warning' : 'success',
        text: isLateGreeting
          ? `ส่งรายงานเวรยืนไหว้ (${GATE_LABELS[myGreetingGate]}) หลังเวลา 07:10 น. — บันทึกสถานะสาย (ค่าปรับ 100 บาท)`
          : `ส่งรายงานเวรยืนไหว้ (${GATE_LABELS[myGreetingGate]}) เรียบร้อยแล้ว!`,
      });
      sendDiscordEmbedViaGAS(
        `🙏 รายงานเวรยืนไหว้ — ${user.nickname}`,
        `ประจำจุด **${GATE_LABELS[myGreetingGate]}** วันที่ ${todayStr}`,
        3066993,
        [],
        transformGoogleDriveUrl(photoUrl),
        'duty',
      );
      await loadDutyState();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งรูปเวรยืนไหว้ไม่สำเร็จ' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitCleanPhoto = async (dataUrl) => {
    if (!dataUrl || submitting) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const uploaded = await uploadFileToDrive(dataUrl, `clean_${todayStr}_${user.nickname}.jpg`, 'duties');
      const photoUrl = uploaded?.url || uploaded;
      const { error } = await supabase.from('clean_duty_checks').insert({
        nickname: user.nickname,
        date: todayStr,
        status: 'done',
        photo: photoUrl,
      });
      if (error) throw error;
      setShowCleanCam(false);
      setNotice({ tone: 'success', text: 'ส่งรูปเวรทำความสะอาดห้องสภาเรียบร้อยแล้ว!' });
      sendDiscordEmbedViaGAS(
        `🧹 รายงานเวรห้องสภา — ${user.nickname}`,
        `ส่งภาพทำความสะอาดห้องสภาเรียบร้อย วันที่ ${todayStr}`,
        3066993,
        [],
        transformGoogleDriveUrl(photoUrl),
        'duty',
      );
      await loadDutyState();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งรูปเวรห้องสภาไม่สำเร็จ' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลเวรประจำวัน..." />;

  const tabs = [
    { id: 'greeting', label: 'เวรยืนไหว้ (ก่อน 07:10)', icon: HandHeart, badge: myGreetingGate && !greetingRecord ? 1 : 0 },
    { id: 'clean', label: 'เวรห้องสภา (ก่อน 18:00)', icon: Sparkles, badge: hasCleanDutyToday && !cleanRecord ? 1 : 0 },
  ];

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <PageHeader
        icon={Sparkles}
        eyebrow={`วัน${todayDayName} (${todayStr})`}
        title="เวรประจำวัน"
        subtitle="ส่งภาพรายงานการปฏิบัติหน้าที่เวรยืนไหว้ และเวรทำความสะอาดห้องสภา"
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {!dayStatus.isOpen ? (
        <SectionCard title={`สถานะเวรประจำวันที่ ${todayStr}`}>
          <EmptyState
            icon={CalendarOff}
            title="วันนี้เป็นวันหยุด — งดเวรยืนไหว้และเวรทำความสะอาดห้องสภา"
            description={dayStatus.reason}
          />
        </SectionCard>
      ) : (
        <>
      <TabBar tabs={tabs} active={tab} onChange={handleTabChange} />

      <div style={{ marginTop: 16 }}>
        {tab === 'greeting' && (
          <SectionCard
            title="รายงานเวรยืนไหว้ต้อนรับ"
            subtitle="ต้องเช็คชื่อเข้าโรงเรียนก่อน + ตรวจพิกัด GPS ประตูที่รับผิดชอบ + ถ่ายรูปส่งก่อน 07:10 น."
          >
            {!flags.greetingActive ? (
              <InlineAlert tone="info">ผู้ดูแลระบบปิดรับส่งเวรยืนไหว้ชั่วคราวในวันนี้</InlineAlert>
            ) : !myGreetingGate ? (
              <InlineAlert tone="info">วันนี้ ({dayStatus.effectiveDayName}) คุณไม่มีรายชื่อเวรยืนไหว้</InlineAlert>
            ) : greetingRecord ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', padding: 12 }}>
                <StatusBadge tone="emerald"><CheckCircle2 size={14} /> ส่งรายงานเวรยืนไหว้ ({GATE_LABELS[myGreetingGate]}) เรียบร้อยแล้ว</StatusBadge>
                {greetingRecord.photo && (
                  <img
                    src={transformGoogleDriveUrl(greetingRecord.photo)}
                    alt="ภาพรายงานเวรยืนไหว้"
                    style={{ maxWidth: 320, width: '100%', borderRadius: 12, border: '1px solid #e9dff2' }}
                  />
                )}
              </div>
            ) : !checkInState?.status ? (
              <InlineAlert tone="warning" title="กรุณาเช็คชื่อเข้าโรงเรียนก่อน">
                <div>วันนี้คุณมีเวรยืนไหว้ที่ <strong>{GATE_LABELS[myGreetingGate]}</strong> แต่ต้องเช็คชื่อเข้าโรงเรียนก่อนจึงจะส่งรูปเวรได้</div>
                <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => navigate('/checkin')}>
                  <MapPin size={14} /> ไปหน้าเช็คชื่อตอนนี้
                </button>
              </InlineAlert>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ padding: '12px 14px', borderRadius: 12, background: '#faf5ff', border: '1px solid #e9d5ff', fontSize: 13.5, color: '#2d1046' }}>
                  จุดปฏิบัติหน้าที่วันนี้: <strong>{GATE_LABELS[myGreetingGate]}</strong>
                </div>

                {gpsMessage && (
                  <InlineAlert tone={gpsStatus === 'ok' ? 'success' : gpsStatus === 'error' ? 'error' : 'info'}>
                    {gpsMessage}
                  </InlineAlert>
                )}

                {!showGreetCam ? (
                  <div>
                    <button type="button" className="btn btn-primary" onClick={verifyGateGps} disabled={gpsStatus === 'locating'}>
                      <MapPin size={16} /> {gpsStatus === 'locating' ? 'กำลังเช็คพิกัด...' : 'ตรวจพิกัด GPS และเปิดกล้อง'}
                    </button>
                  </div>
                ) : (
                  <div>
                    <CameraCapture onCapture={submitGreetingPhoto} loading={submitting} />
                  </div>
                )}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'clean' && (
          <SectionCard
            title="รายงานเวรทำความสะอาดห้องสภา"
            subtitle="ถ่ายภาพห้องสภาหลังทำความสะอาดเรียบร้อย ส่งภายในเวลา 18:00 น. (ไม่บังคับ GPS)"
          >
            {!flags.cleanActive ? (
              <InlineAlert tone="info">ผู้ดูแลระบบปิดรับส่งเวรทำความสะอาดห้องสภาชั่วคราวในวันนี้</InlineAlert>
            ) : !hasCleanDutyToday ? (
              <InlineAlert tone="info">วันนี้ ({dayStatus.effectiveDayName}) คุณไม่มีรายชื่อเวรทำความสะอาดห้องสภา</InlineAlert>
            ) : cleanRecord ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', padding: 12 }}>
                <StatusBadge tone="emerald"><CheckCircle2 size={14} /> ส่งรายงานเวรทำความสะอาดห้องสภาเรียบร้อยแล้ว</StatusBadge>
                {cleanRecord.photo && (
                  <img
                    src={transformGoogleDriveUrl(cleanRecord.photo)}
                    alt="ภาพเวรห้องสภา"
                    style={{ maxWidth: 320, width: '100%', borderRadius: 12, border: '1px solid #e9dff2' }}
                  />
                )}
              </div>
            ) : !showCleanCam ? (
              <div>
                <button type="button" className="btn btn-primary" onClick={() => setShowCleanCam(true)}>
                  <Camera size={16} /> เปิดกล้องถ่ายรูปห้องสภา
                </button>
              </div>
            ) : (
              <CameraCapture onCapture={submitCleanPhoto} loading={submitting} />
            )}
          </SectionCard>
        )}
      </div>

      {/* Read-Only Today's Swaps Notice (Discipline-only management) */}
      <div style={{ marginTop: 18 }}>
        <SectionCard
          title="รายการสลับ/แทนเวรวันนี้"
          subtitle="การสลับหรือแทนเวรดำเนินการโดยฝ่ายปกครองเท่านั้น"
        >
          {todaySwaps.length === 0 ? (
            <div style={{ fontSize: 13, color: '#71717a', display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={15} /> วันนี้ไม่มีรายการสลับ/แทนเวร (หากติดภารกิจกรุณาแจ้งฝ่ายปกครองล่วงหน้า)
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {todaySwaps.map((sw) => (
                <div key={sw.id} style={{ padding: '10px 12px', borderRadius: 10, background: '#faf8fc', border: '1px solid #ede9fe', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>
                    <strong>{DUTY_LABELS[sw.duty_type] || sw.duty_type}</strong>: {sw.original_nickname} → <strong>{sw.substitute_nickname}</strong>
                  </span>
                  <StatusBadge tone="purple">อนุมัติโดยฝ่ายปกครอง</StatusBadge>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
        </>
      )}
    </div>
  );
}
