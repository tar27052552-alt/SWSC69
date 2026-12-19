import { thaiToday } from '../lib/eventAttendance';
import '../components/eventAttendance.css';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { CheckCircle, AlertTriangle, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import CameraCapture from '../components/CameraCapture';
import { uploadFileToDrive, transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { resolveEffectiveSubstitute, getSchoolDayStatus } from '../lib/dutyHelper';

const TH_DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"];
const toGregorianStr = thaiToday;

export default function CheckInPage() {
  const { eventContext, eventContextReady, eventContextError, user, checkInState, setCheckInState } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0); // 0=start, 1=locating, 2=camera
  const [photoUrl, setPhotoUrl] = useState(null);
  const [distanceInfo, setDistanceInfo] = useState('');
  const [locError, setLocError] = useState(null);
  const [enabledDays, setEnabledDays] = useState(["จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์"]);
  const [disabledDates, setDisabledDates] = useState([]);
  const [substituteDates, setSubstituteDates] = useState([]);
  const [startDate, setStartDate] = useState('');
  const [checkInActive, setCheckInActive] = useState(true);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [greetingSchedules, setGreetingSchedules] = useState([]);
  const [todaySwaps, setTodaySwaps] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const isSubmitting = useRef(false);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [legacyExemptToday, setIsExemptToday] = useState(false);
  const [todayEventTitle, setTodayEventTitle] = useState('');

  const isExemptToday = eventContext ? eventContext.mode === 'exempt' && eventContext.system_active : legacyExemptToday;
  const isEventCheck = eventContext?.mode === 'check';
  const gps = useRef(null);

  // GPS Settings State
  const [schoolCenterLat, setSchoolCenterLat] = useState('16.713228');
  const [schoolCenterLng, setSchoolCenterLng] = useState('98.573082');
  const [schoolRadius, setSchoolRadius] = useState('100');
  const [gate1Coords, setGate1Coords] = useState({ lat: '16.713800', lng: '98.572800', radius: '60' });
  const [gate2Coords, setGate2Coords] = useState({ lat: '16.712600', lng: '98.573300', radius: '60' });
  const [gate3Coords, setGate3Coords] = useState({ lat: '16.713000', lng: '98.572300', radius: '60' });

  useEffect(() => {
    async function checkTodayExemption() {
      if (!user) return;
      try {
        const todayStr = toGregorianStr(new Date());
        const { data: eventsData } = await supabase.from('events').select('*');
        const { data: partData } = await supabase
          .from('event_participants')
          .select('event_id')
          .eq('user_id', String(user.id));
        
        if (eventsData && partData) {
          const myEventIds = partData.map(p => p.event_id);
          const myTodayEvents = eventsData.filter(ev => {
            const start = ev.date;
            const end = ev.end_date || ev.date;
            return !ev.attendance_by_day && ev.location_category === 'external' && myEventIds.includes(ev.id) && todayStr >= start && todayStr <= end;
          });

          if (myTodayEvents.length > 0) {
            setIsExemptToday(true);
            setTodayEventTitle(myTodayEvents.map(e => e.title).join(', '));
          }
        }
      } catch (err) {
        console.error('Error checking today exemption:', err);
      }
    }
    checkTodayExemption();
    async function loadSettings() {
      try {
        const { data, error } = await supabase.from('attendance_settings').select('*');
        if (error) throw error;
        if (data) {
          const days = data.find(d => d.key === 'enabled_days')?.value;
          const dates = data.find(d => d.key === 'disabled_dates')?.value;
          const subDates = data.find(d => d.key === 'substitute_dates')?.value;
          const startD = data.find(d => d.key === 'start_date')?.value;
          const checkInAct = data.find(d => d.key === 'check_in_active')?.value;

          const sLat = data.find(d => d.key === 'school_center_lat')?.value;
          const sLng = data.find(d => d.key === 'school_center_lng')?.value;
          const sRad = data.find(d => d.key === 'school_radius')?.value;
          const g1 = data.find(d => d.key === 'gate1_coords')?.value;
          const g2 = data.find(d => d.key === 'gate2_coords')?.value;
          const g3 = data.find(d => d.key === 'gate3_coords')?.value;

          if (days) setEnabledDays(days);
          if (dates) setDisabledDates(dates);
          if (subDates) setSubstituteDates(subDates);
          if (startD) setStartDate(startD);
          if (checkInAct !== undefined) setCheckInActive(checkInAct !== false && checkInAct !== 'false');

          if (sLat) setSchoolCenterLat(String(sLat));
          if (sLng) setSchoolCenterLng(String(sLng));
          if (sRad) setSchoolRadius(String(sRad));
          if (g1) setGate1Coords(typeof g1 === 'string' ? JSON.parse(g1) : g1);
          if (g2) setGate2Coords(typeof g2 === 'string' ? JSON.parse(g2) : g2);
          if (g3) setGate3Coords(typeof g3 === 'string' ? JSON.parse(g3) : g3);
        }
      } catch (err) {
        console.error('Error loading settings in CheckInPage:', err);
      } finally {
        setLoadingSettings(false);
      }
    }
    async function loadGreetingSchedules() {
      try {
        const todayStr = toGregorianStr(new Date());
        const [schedRes, swapRes] = await Promise.all([
          supabase.from('schedules').select('*').eq('type', 'greeting'),
          supabase.from('duty_swaps').select('*').eq('date', todayStr)
        ]);
        if (!schedRes.error && schedRes.data) {
          setGreetingSchedules(schedRes.data);
        }
        if (!swapRes.error && swapRes.data) {
          setTodaySwaps(swapRes.data);
        }
      } catch (err) {
        console.error('Error loading greeting schedules:', err);
      }
    }
    
    loadSettings();
    loadGreetingSchedules();

    // 10-second interval to check/update date
    const timer = setInterval(() => {
      if (document.hidden) return;
      setCurrentDate(new Date());
    }, 10000);

    // Supabase Realtime channel subscriptions
    const settingsChannel = supabase
      .channel('attendance-settings-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_settings' },
        () => {
          loadSettings();
        }
      )
      .subscribe();

    const schedulesChannel = supabase
      .channel('schedules-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'schedules' },
        () => {
          loadGreetingSchedules();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'duty_swaps' },
        () => {
          loadGreetingSchedules();
        }
      )
      .subscribe();

    return () => {
      clearInterval(timer);
      supabase.removeChannel(settingsChannel);
      supabase.removeChannel(schedulesChannel);
    };
  }, [user]);

  const todayStr = thaiToday(currentDate);
  const dayStatus = getSchoolDayStatus(todayStr, {
    enabled_days: enabledDays,
    disabled_dates: disabledDates,
    substitute_dates: substituteDates,
  });
  const todayDayName = dayStatus.effectiveDayName || TH_DAYS[currentDate.getDay()];

  const isBeforeStart = startDate && todayStr < startDate;
  const isEnabledToday = isEventCheck || (dayStatus.isOpen && !isBeforeStart);

  const getDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3;
    const p1 = lat1 * Math.PI/180;
    const p2 = lat2 * Math.PI/180;
    const dp = (lat2-lat1) * Math.PI/180;
    const dl = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(dp/2) * Math.sin(dp/2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl/2) * Math.sin(dl/2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  };

  const handleStartCheckIn = () => {
    setLocError(null);
    gps.current = null;
    if (!eventContextReady || eventContextError) { alert('ยังอ่านกติกาเช็คชื่อไม่สำเร็จ กรุณารีเฟรช'); return; }
    if (isEventCheck && !eventContext.can_checkin) { alert('ยังไม่ถึงเวลา หรือหมดเวลาเช็คชื่อกิจกรรมแล้ว'); return; }
    if (isEventCheck && !eventContext.requires_gps) { setStep(2); setDistanceInfo('กิจกรรมนอกสถานที่ ไม่บังคับพิกัด GPS'); return; }
    setStep(1);
    
    if (!navigator.geolocation) {
      if (import.meta.env.DEV && !isEventCheck) {
        setDistanceInfo("เบราว์เซอร์ไม่รองรับ GPS (จำลองโหมด Dev)");
        setTimeout(() => setStep(2), 1200);
      } else {
        let msg = "เบราว์เซอร์ไม่รองรับระบบระบุพิกัด GPS";
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
          msg += "\nเนื่องจากไม่ได้เชื่อมต่อแบบปลอดภัย (HTTPS) กรุณาเข้าใช้งานผ่านโดเมน HTTPS หลักของระบบ";
        }
        alert(msg);
        setStep(0);
      }
      return;
    }

    // Determine if user has greeting duty and which gate
    let userAssignedGate = null;
    const effectiveDayName = dayStatus?.effectiveDayName || todayDayName;
    const myNick = (user?.nickname || '').trim();
    const todaySchedule = greetingSchedules.find(s => s.day === effectiveDayName);
    if (todaySchedule && myNick) {
      const scheduleData = todaySchedule.data || {};
      const gate1Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate1');
      const gate2Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate2');
      const gate3Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate3');

      const effectiveGate1 = (scheduleData.gate1 || []).map(n => resolveEffectiveSubstitute(n, gate1Swaps));
      const effectiveGate2 = (scheduleData.gate2 || []).map(n => resolveEffectiveSubstitute(n, gate2Swaps));
      const effectiveGate3 = (scheduleData.gate3 || []).map(n => resolveEffectiveSubstitute(n, gate3Swaps));

      if (effectiveGate1.includes(myNick)) userAssignedGate = 'gate1';
      else if (effectiveGate2.includes(myNick)) userAssignedGate = 'gate2';
      else if (effectiveGate3.includes(myNick)) userAssignedGate = 'gate3';
    }

    const optionsHigh = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };
    const optionsLow = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 };

    const tryGetPosition = (options, isFallback) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          gps.current = { latitude, longitude };
          
          const sLat = parseFloat(schoolCenterLat) || 16.713228;
          const sLng = parseFloat(schoolCenterLng) || 98.573082;
          const sRad = parseFloat(schoolRadius) || 100;
          const centerDist = getDistance(latitude, longitude, sLat, sLng);

          let isPassed = false;
          let checkPointName = 'ลานเสาธง/กลางโรงเรียน';
          let shortestDist = centerDist;
          let allowedRadius = sRad;

          if (centerDist <= sRad) {
            isPassed = true;
            shortestDist = centerDist;
            allowedRadius = sRad;
            checkPointName = 'ลานเสาธง/บริเวณโรงเรียน';
          } else if (userAssignedGate && !isEventCheck) {
            let gateCoord = null;
            let gateName = '';
            if (userAssignedGate === 'gate1') {
              gateCoord = gate1Coords;
              gateName = 'ประตู 1 (ไหมไทย)';
            } else if (userAssignedGate === 'gate2') {
              gateCoord = gate2Coords;
              gateName = 'ประตู 2 (อำเภอ)';
            } else if (userAssignedGate === 'gate3') {
              gateCoord = gate3Coords;
              gateName = 'ประตู 3 (หน้า รร.)';
            }

            if (gateCoord && gateCoord.lat && gateCoord.lng) {
              const gLat = parseFloat(gateCoord.lat);
              const gLng = parseFloat(gateCoord.lng);
              const gRad = parseFloat(gateCoord.radius) || 60;
              const gateDist = getDistance(latitude, longitude, gLat, gLng);

              if (gateDist <= gRad) {
                isPassed = true;
                shortestDist = gateDist;
                allowedRadius = gRad;
                checkPointName = gateName;
              } else if (gateDist < shortestDist) {
                shortestDist = gateDist;
                allowedRadius = gRad;
                checkPointName = gateName;
              }
            }
          }

          if (import.meta.env.DEV && !isEventCheck) {
            setDistanceInfo(`ระยะห่างจาก${checkPointName}: ${Math.round(shortestDist)} เมตร (จำลองโหมด Dev)`);
            setLocError(null);
            setTimeout(() => setStep(2), 1200);
          } else if (!isPassed) {
            setLocError({
              dist: Math.round(shortestDist),
              maxRadius: allowedRadius,
              checkPointName,
              accuracy: Math.round(accuracy || 0)
            });
            setStep(0);
          } else {
            setDistanceInfo(`ระยะห่างจาก${checkPointName}: ${Math.round(shortestDist)} เมตร`);
            setLocError(null);
            setTimeout(() => setStep(2), 1200);
          }
        },
        (err) => {
          if (!isFallback && (err.code === 2 || err.code === 3)) {
            console.warn("Failed high accuracy location check, retrying with normal accuracy...");
            tryGetPosition(optionsLow, true);
            return;
          }

          if (import.meta.env.DEV && !isEventCheck) {
            setDistanceInfo("ดึงพิกัดไม่ได้ (จำลองโหมด Dev)");
            setLocError(null);
            setTimeout(() => setStep(2), 1200);
          } else {
            let msg = "ไม่สามารถดึงตำแหน่งได้ กรุณาเปิด GPS";
            if (err.code === 1) {
              msg = "❌ ไม่ได้รับอนุญาตให้เข้าถึงตำแหน่ง!\nกรุณาไปที่ 'การตั้งค่าเบราว์เซอร์' หรือ 'การตั้งค่าอุปกรณ์' ของคุณ เพื่ออนุญาตสิทธิ์เข้าถึงตำแหน่ง (Location Access) ให้แก่เว็บไซต์นี้";
            } else if (err.code === 2) {
              msg = "❌ สัญญาณพิกัด GPS ไม่พร้อมใช้งาน!\nกรุณาตรวจสอบว่าเปิดระบุตำแหน่งของอุปกรณ์แล้ว และหลีกเลี่ยงการเช็คอินในอาคารทึบ";
            } else if (err.code === 3) {
              msg = "❌ ดึงตำแหน่งหมดเวลา (Timeout)!\nกรุณาตรวจสอบสัญญาณเน็ตและ GPS แล้วลองใหม่อีกครั้ง";
            }
            alert(msg);
            setStep(0);
          }
        },
        options
      );
    };

    tryGetPosition(optionsHigh, false);
  };

  const handleSubmitCheckIn = async () => {
    if (isSubmitting.current || submitting) return;
    isSubmitting.current = true;
    setSubmitting(true);

    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    
    // Check duty
    const dayIndex = currentDate.getDay();
    const daysTh = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
    let todayName = daysTh[dayIndex];
    const sub = substituteDates.find(s => (typeof s === 'string' ? s : s.date) === todayStr);
    if (sub && typeof sub !== 'string' && sub.replaceDay) {
      todayName = sub.replaceDay;
    }
    
    let hasGreetingDuty = false;
    const myNick = (user?.nickname || '').trim();
    const todaySchedule = greetingSchedules.find(s => s.day === todayName);
    if (todaySchedule && myNick) {
      const scheduleData = todaySchedule.data || {};
      const gate1Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate1');
      const gate2Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate2');
      const gate3Swaps = todaySwaps.filter(s => s.duty_type === 'greeting_gate3');

      const effectiveGate1 = (scheduleData.gate1 || []).map(n => resolveEffectiveSubstitute(n, gate1Swaps));
      const effectiveGate2 = (scheduleData.gate2 || []).map(n => resolveEffectiveSubstitute(n, gate2Swaps));
      const effectiveGate3 = (scheduleData.gate3 || []).map(n => resolveEffectiveSubstitute(n, gate3Swaps));

      if (effectiveGate1.includes(myNick) ||
          effectiveGate2.includes(myNick) ||
          effectiveGate3.includes(myNick)) {
        hasGreetingDuty = true;
      }
    }

    const limitM = hasGreetingDuty ? 0 : 35; // 07:00 or 07:35
    let isLate = (h > 7) || (h === 7 && m > limitM);
    let timeStr = `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')} น.`;
    let status = isLate ? 'late' : 'on_time';
    
    try {
      if (user) {
        let finalPhotoUrl = photoUrl;
        if (photoUrl && photoUrl.startsWith('data:')) {
          try {
            const fileName = `selfie_${user.nickname || user.id}_${toGregorianStr(now)}_${Date.now()}.jpg`;
            const uploadResult = await uploadFileToDrive(photoUrl, fileName, 'selfies');
            if (uploadResult && uploadResult.url) {
              finalPhotoUrl = uploadResult.url;
            }
          } catch (uploadErr) {
            console.error("Failed to upload selfie to Google Drive. Storing locally as Base64 as fallback:", uploadErr);
          }
        }

        const { data: checkinResult, error: checkinError } = await supabase.rpc('record_my_checkin', {
          p_photo: finalPhotoUrl,
          ...(isEventCheck ? { p_lat: gps.current?.latitude ?? null, p_lng: gps.current?.longitude ?? null } : {}),
        });
        if (checkinError) throw checkinError;

        // The database clock and authenticated user now determine attendance,
        // lateness, fines, and notifications.
        isLate = Boolean(checkinResult?.is_late);
        status = isLate ? 'late' : 'on_time';
        timeStr = checkinResult?.time || timeStr;
        const minutesLate = Number(checkinResult?.minutes_late || 0);
        const finalAmount = Number(checkinResult?.amount || 0);

        // Notify Discord
        const checkinLabel = checkinResult?.event_title ? `กิจกรรม ${checkinResult.event_title}` : 'เช็คชื่อเข้าแถว';
        let embedTitle = `🟢 [${checkinLabel}] ${user.nickname} เช็คชื่อสำเร็จ`;
        let embedDesc = `เมื่อเวลา **${timeStr}** ของวันที่ **${toGregorianStr(now)}**`;
        let embedColor = 3066993; // Green
        const fields = [];

        if (status === 'late') {
          embedColor = 15158332; // Red
          embedTitle = `🔴 [${checkinLabel}] ${user.nickname} มาสาย!`;
          embedDesc += `\n⚠️ เช็คชื่อสายไป **${minutesLate}** นาที (เกณฑ์ ${checkinResult?.late_at || `07:${limitM.toString().padStart(2,'0')}`} น.)`;
          fields.push({
            name: "ค่าปรับอัตโนมัติ",
            value: `💸 โดนปรับ **${finalAmount}** บาท (บันทึกเข้าระบบ)`,
            inline: true
          });
        }

        // Send to Discord (attendance channel)
        sendDiscordEmbedViaGAS(embedTitle, embedDesc, embedColor, fields, finalPhotoUrl, 'attendance_alerts');
      }
      setCheckInState({ status: status, time: timeStr, photo: photoUrl });
    } catch (err) {
      console.error('Error submitting attendance and logging auto-fine:', err);
      alert('เกิดข้อผิดพลาด: ' + err.message);
    } finally {
      isSubmitting.current = false;
      setSubmitting(false);
    }
  };

  if (user?.role === 'admin' || user?.nickname === 'แอดมิน') {
    return (
      <div style={{ maxWidth: 500, margin: '0 auto', textAlign: 'center', paddingTop: 40 }}>
        <CheckCircle size={64} color="#6b21a8" style={{ margin: '0 auto' }} />
        <h2 style={{ fontSize: 22, fontWeight: 700, color: '#1e0a2e', marginTop: 16 }}>
          บัญชีผู้ดูแลระบบ
        </h2>
        <div style={{ fontSize: 14, color: '#757575', marginTop: 8 }}>
          ในฐานะผู้ดูแลระบบ คุณได้รับการยกเว้นและไม่จำเป็นต้องเช็คชื่อเข้าโรงเรียน
        </div>
        <div style={{ marginTop: 32 }}>
          <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  if (!eventContextReady) return <div className="event-context-banner" role="status">กำลังอ่านกติกาเช็คชื่อของคุณ…</div>;
  if (eventContextError) return <div role="alert" className="event-context-banner">โหลดกติกาไม่สำเร็จ: {eventContextError} กรุณารีเฟรชก่อนเช็คชื่อ</div>;
  if (isEventCheck && !checkInState && eventContext.system_active && !eventContext.can_checkin) return <div className="event-context-banner"><h2>{eventContext.title}</h2><p>เปิด {eventContext.opens_at} · เริ่มสายหลัง {eventContext.late_at} · ปิด {eventContext.closes_at}</p><p>{eventContext.status === 'missing' ? 'หมดเวลาเช็คชื่อแล้ว สถานะขาดให้ฝ่ายปกครองพิจารณา' : 'ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'}</p></div>;
  if (!checkInActive || eventContext?.system_active === false) {
    return (
      <div style={{ maxWidth: 500, margin: '0 auto', textAlign: 'center', paddingTop: 40 }}>
        <AlertTriangle size={64} color="#e53935" style={{ margin: '0 auto' }} />
        <h2 style={{ fontSize: 22, fontWeight: 700, color: '#37474f', marginTop: 16 }}>
          ระบบเช็คชื่อปิดให้บริการชั่วคราวโดยผู้ดูแลระบบ
        </h2>
        <div style={{ fontSize: 14, color: '#757575', marginTop: 8 }}>
          ผู้ดูแลระบบได้ปิดใช้งานส่วนนี้ชั่วคราว กรุณาติดตามประกาศหรือติดต่อฝ่ายปกครอง
        </div>
        <div style={{ marginTop: 32 }}>
          <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  if (isExemptToday && (!checkInState || checkInState.status === 'activity')) {
    return (
      <div style={{ maxWidth: 500, margin: '0 auto', textAlign: 'center', paddingTop: 40 }}>
        <CheckCircle size={64} color="#6b21a8" style={{ margin: '0 auto' }} />
        <h2 style={{ fontSize: 22, fontWeight: 700, color: '#4a1270', marginTop: 16 }}>
          วันนี้คุณได้รับยกเว้นเช็คชื่อจากกิจกรรม
        </h2>
        <div style={{ fontSize: 15, fontWeight: 600, color: '#6b21a8', marginTop: 8 }}>
          {eventContext?.title || todayEventTitle || 'กิจกรรมที่ได้รับยกเว้น'}
        </div>
        <div style={{ fontSize: 14, color: '#757575', marginTop: 8 }}>
          คุณได้รับยกเว้นเช็คชื่อประจำวันจากกิจกรรมนี้ ไม่ใช่การยกเว้นรายงานเวรอื่น
        </div>
        <div style={{ marginTop: 32 }}>
          <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  if (checkInState) {
    let icon = <AlertTriangle size={64} color="#c62828" style={{ margin: '0 auto' }} />;
    let titleText = 'คุณมาสาย!';
    let titleColor = '#c62828';

    if (checkInState.status === 'on_time') {
      icon = <CheckCircle size={64} color="#2e7d32" style={{ margin: '0 auto' }} />;
      titleText = 'เช็คชื่อสำเร็จ!';
      titleColor = '#2e7d32';
    } else if (checkInState.status === 'leave') {
      icon = <CheckCircle size={64} color="#f57f17" style={{ margin: '0 auto' }} />;
      titleText = 'บันทึกการลาแล้ว';
      titleColor = '#f57f17';
    } else if (checkInState.status === 'missing') {
      icon = <AlertTriangle size={64} color="#616161" style={{ margin: '0 auto' }} />;
      titleText = 'คุณขาดแถว!';
      titleColor = '#616161';
    } else if (checkInState.status === 'activity') {
      icon = <CheckCircle size={64} color="#6b21a8" style={{ margin: '0 auto' }} />;
      titleText = 'วันนี้คุณได้รับยกเว้นเช็คชื่อจากกิจกรรม';
      titleColor = '#4a1270';
    } else if (checkInState.status === 'not_required') {
      icon = <CheckCircle size={64} color="#455a64" style={{ margin: '0 auto' }} />;
      titleText = 'ได้รับการยกเว้น';
      titleColor = '#455a64';
    }

    return (
      <div style={{ maxWidth: 500, margin: '0 auto', textAlign: 'center', paddingTop: 40 }}>
        {icon}
        <h2 style={{ fontSize: 24, fontWeight: 700, color: titleColor, marginTop: 16 }}>
          {titleText}
        </h2>
        <div style={{ fontSize: 15, color: '#757575', marginTop: 8 }}>บันทึกเวลา: {checkInState.time || '-'}</div>
        
        {checkInState.photo && (
          <div style={{ marginTop: 24, borderRadius: 12, overflow: 'hidden', border: '4px solid #f0f0f0', display: 'inline-block' }}>
            <img src={transformGoogleDriveUrl(checkInState.photo)} alt="check-in selfie" style={{ width: 200, height: 200, objectFit: 'cover', display: 'block' }} />
          </div>
        )}

        <div style={{ marginTop: 32 }}>
          <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 500, margin: '0 auto' }}>
      <div className="page-header" style={{ textAlign: 'center' }}>
        <div className="page-title">📍 เช็คชื่อมาโรงเรียน</div>
        <div className="page-subtitle">กรุณาเช็คชื่อก่อนเวลา 07:35 น. (เวรยืนไหว้ 07:00 น.)</div>
      </div>

      <div className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
        {step === 0 && (
          loadingSettings ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '20px 0' }}>
              <div style={{ width: 40, height: 40, border: '4px solid #f3e8ff', borderTop: '4px solid #6b21a8', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
              <div style={{ fontSize: 14, color: '#757575' }}>กำลังตรวจสอบการตั้งค่าระบบ...</div>
            </div>
          ) : !isEnabledToday ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '20px 10px' }}>
              <AlertTriangle size={56} color="#e53935" />
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: '#1e0a2e', margin: 0 }}>
                  {isBeforeStart ? 'ยังไม่ถึงกำหนดเริ่มระบบเช็คชื่อ' : 'วันนี้เป็นวันหยุด — งดเช็คชื่อเข้าโรงเรียน'}
                </h3>
                <p style={{ fontSize: 13, color: '#5b4d6e', marginTop: 8, lineHeight: 1.5 }}>
                  {isBeforeStart 
                    ? `ฝ่ายปกครองได้ตั้งค่ากำหนดเริ่มเปิดระบบเช็คชื่อในวันที่ ${new Date(startDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}`
                    : `${dayStatus.reason || 'งดเช็คชื่อและเวรประจำวัน'} (วัน${todayDayName}ที่ ${currentDate.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })})`
                  }
                </p>
              </div>
              <button className="btn btn-gray" onClick={() => navigate('/dashboard')} style={{ width: '100%', marginTop: 8 }}>
                กลับหน้าหลัก
              </button>
            </div>
          ) : locError ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '10px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#ffebee', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#c62828' }}>
                <AlertTriangle size={36} />
              </div>
              <div style={{ width: '100%' }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: '#c62828', margin: 0 }}>
                  อยู่นอกเขตพื้นที่เช็คชื่อ!
                </h3>
                <div style={{ background: '#fff5f5', border: '1px solid #ffcdd2', borderRadius: 10, padding: '12px 16px', marginTop: 12, textAlign: 'left', fontSize: 13, color: '#37474f' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: '#757575' }}>จุดเช็คชื่อ:</span>
                    <span style={{ fontWeight: 600 }}>{locError.checkPointName}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: '#757575' }}>ระยะห่างปัจจุบัน:</span>
                    <span style={{ fontWeight: 700, color: '#c62828' }}>{locError.dist} เมตร</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: '#757575' }}>เกณฑ์ที่อนุญาต:</span>
                    <span style={{ fontWeight: 600, color: '#2e7d32' }}>ไม่เกิน {locError.maxRadius} เมตร</span>
                  </div>
                  {locError.accuracy > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#9e9e9e', borderTop: '1px dashed #e0e0e0', paddingTop: 4, marginTop: 4 }}>
                      <span>ความแม่นยำสัญญาณ GPS:</span>
                      <span>±{locError.accuracy} เมตร</span>
                    </div>
                  )}
                </div>
                <p style={{ fontSize: 13, color: '#555', marginTop: 12, lineHeight: 1.5 }}>
                  💡 <b>คำแนะนำ:</b> กรุณาเดินเข้ามาในบริเวณโรงเรียน/ลานเสาธง แล้วยืนในจุดที่โล่งแจ้งเพื่อรับสัญญาณ GPS ชัดเจน
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                <button className="btn btn-primary" onClick={handleStartCheckIn} style={{ width: '100%', padding: '12px 0', fontSize: 15, fontWeight: 700 }}>
                  🔄 ลองค้นหาตำแหน่งใหม่อีกครั้ง (Retry)
                </button>
                <button className="btn btn-gray" onClick={() => setLocError(null)} style={{ width: '100%', padding: '8px 0', fontSize: 13 }}>
                  กลับหน้าเริ่มต้น
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
              <MapPin size={48} color="#6b21a8" />
              <div style={{ fontSize: 14, color: '#616161' }}>
                {isEventCheck ? `${eventContext.title} · เปิด ${eventContext.opens_at} · เริ่มสาย ${eventContext.late_at} · ปิด ${eventContext.closes_at} · ${eventContext.requires_gps ? 'ตรวจ GPS ในโรงเรียน' : 'ไม่บังคับ GPS'}` : 'ระบบจะทำการตรวจสอบพิกัด GPS ว่าคุณอยู่ในบริเวณโรงเรียนหรือไม่'} (รัศมี {schoolRadius} ม.) จากนั้นให้ถ่ายภาพเซลฟี่ด้วยกล้องสดเพื่อยืนยันตัวตน
              </div>
              <button className="btn btn-primary" onClick={handleStartCheckIn} style={{ marginTop: 16, width: '100%', padding: '12px 0', fontSize: 16 }}>
                เริ่มเช็คชื่อ
              </button>
            </div>
          )
        )}

        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, padding: '20px 0' }}>
            <div style={{ width: 60, height: 60, border: '5px solid #f3e8ff', borderTop: '5px solid #6b21a8', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
            <div>
              <div style={{ fontWeight: 600, fontSize: 16 }}>กำลังดึงตำแหน่ง GPS...</div>
              <div style={{ fontSize: 13, color: '#9e9e9e', marginTop: 4 }}>กรุณารอสักครู่ ระบบกำลังตรวจสอบพิกัดความแม่นยำสูง</div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
            <div style={{ fontSize: 13, background: '#f3e8ff', color: '#4a1270', padding: '8px 16px', borderRadius: 20, fontWeight: 600 }}>
              ✓ ตำแหน่งผ่านเกณฑ์ ({distanceInfo})
            </div>
            
            <CameraCapture
              onCapture={(dataUrl) => setPhotoUrl(dataUrl)}
              allowUpload={false}
              facingMode="user"
              height={280}
            />

            <button 
              className="btn btn-primary" 
              style={{ width: '100%', padding: '12px 0', fontSize: 16 }}
              disabled={!photoUrl || submitting}
              onClick={handleSubmitCheckIn}
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกการเช็คชื่อ'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
