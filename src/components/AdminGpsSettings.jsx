import { useState, useEffect } from 'react';
import { MapPin, Save, Crosshair } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { SectionCard } from './ui/CouncilUI';

const DEFAULT_GATE_1 = { lat: '16.713800', lng: '98.572800', radius: '60' };
const DEFAULT_GATE_2 = { lat: '16.713100', lng: '98.573600', radius: '60' };
const DEFAULT_GATE_3 = { lat: '16.712600', lng: '98.572900', radius: '60' };

export default function AdminGpsSettings() {
  const [schoolLat, setSchoolLat] = useState('16.713228');
  const [schoolLng, setSchoolLng] = useState('98.573082');
  const [schoolRadius, setSchoolRadius] = useState('100');
  const [gate1, setGate1] = useState(DEFAULT_GATE_1);
  const [gate2, setGate2] = useState(DEFAULT_GATE_2);
  const [gate3, setGate3] = useState(DEFAULT_GATE_3);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [gettingKey, setGettingKey] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabase.from('attendance_settings').select('key, value');
        if (!active || !data) return;
        const map = Object.fromEntries(data.map((d) => [d.key, d.value]));
        if (map.school_center_lat) setSchoolLat(String(map.school_center_lat));
        if (map.school_center_lng) setSchoolLng(String(map.school_center_lng));
        if (map.school_radius) setSchoolRadius(String(map.school_radius));
        if (map.gate1_coords && typeof map.gate1_coords === 'object') setGate1({ ...DEFAULT_GATE_1, ...map.gate1_coords });
        if (map.gate2_coords && typeof map.gate2_coords === 'object') setGate2({ ...DEFAULT_GATE_2, ...map.gate2_coords });
        if (map.gate3_coords && typeof map.gate3_coords === 'object') setGate3({ ...DEFAULT_GATE_3, ...map.gate3_coords });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const fetchCurrentLocation = (target) => {
    if (!navigator.geolocation) {
      alert('เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS');
      return;
    }
    setGettingKey(target);
    const applyPos = (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      if (target === 'school') { setSchoolLat(lat); setSchoolLng(lng); }
      else if (target === 'gate1') setGate1((prev) => ({ ...prev, lat, lng }));
      else if (target === 'gate2') setGate2((prev) => ({ ...prev, lat, lng }));
      else if (target === 'gate3') setGate3((prev) => ({ ...prev, lat, lng }));
      setGettingKey(null);
    };
    navigator.geolocation.getCurrentPosition(
      applyPos,
      (err) => {
        if (err.code === 2 || err.code === 3) {
          navigator.geolocation.getCurrentPosition(
            applyPos,
            () => {
              alert('ไม่สามารถดึงพิกัดได้ กรุณาตรวจสอบสิทธิ์ Location ในเบราว์เซอร์');
              setGettingKey(null);
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
          );
        } else {
          alert('ไม่ได้รับอนุญาตเข้าถึงพิกัด GPS กรุณากดอนุญาตที่แถบ URL ของเบราว์เซอร์');
          setGettingKey(null);
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const updates = [
        { key: 'school_center_lat', value: String(schoolLat).trim() },
        { key: 'school_center_lng', value: String(schoolLng).trim() },
        { key: 'school_radius', value: String(schoolRadius).trim() },
        { key: 'gate1_coords', value: gate1 },
        { key: 'gate2_coords', value: gate2 },
        { key: 'gate3_coords', value: gate3 },
      ];
      const { error } = await supabase.from('attendance_settings').upsert(updates, { onConflict: 'key' });
      if (error) throw error;
      setStatusMsg('บันทึกพิกัด GPS และรัศมีโรงเรียนเรียบร้อยแล้ว');
    } catch (err) {
      alert('บันทึกไม่สำเร็จ: ' + (err.message || err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div style={{ padding: 24, color: 'var(--text-muted)' }}>กำลังโหลดค่าพิกัด GPS...</div>;
  }

  const gates = [
    { key: 'gate1', label: 'ประตู 1 (ไหมไทย)', state: gate1, setState: setGate1 },
    { key: 'gate2', label: 'ประตู 2 (อำเภอ)', state: gate2, setState: setGate2 },
    { key: 'gate3', label: 'ประตู 3 (หน้า รร.)', state: gate3, setState: setGate3 },
  ];

  return (
    <SectionCard
      title="ตั้งค่าพิกัด GPS และรัศมีเช็คชื่อโรงเรียน"
      subtitle="ใช้ตรวจสอบตำแหน่งเมื่อกรรมการกดเช็คชื่อเข้าโรงเรียนและเวรยืนไหว้หน้าประตู"
      actions={
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
          <Save size={15} /> {saving ? 'กำลังบันทึก...' : 'บันทึกพิกัดทั้งหมด'}
        </button>
      }
    >
      {statusMsg && (
        <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: '#dcfce7', color: '#15803d', fontSize: 13, fontWeight: 600 }}>
          ✓ {statusMsg}
        </div>
      )}

      <div style={{ padding: 16, borderRadius: 12, border: '1px solid var(--border)', background: '#faf8ff', marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--primary-dark)' }}>
            <MapPin size={16} /> พิกัดกลางโรงเรียน (ลานเสาธง / ห้องสภา)
          </strong>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => fetchCurrentLocation('school')} disabled={gettingKey === 'school'}>
            <Crosshair size={14} /> {gettingKey === 'school' ? 'กำลังดึงพิกัด...' : 'ดึงพิกัดปัจจุบัน'}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <label className="form-group" style={{ margin: 0 }}>
            <span className="form-label">ละติจูด (Lat)</span>
            <input className="form-control" value={schoolLat} onChange={(e) => setSchoolLat(e.target.value)} />
          </label>
          <label className="form-group" style={{ margin: 0 }}>
            <span className="form-label">ลองจิจูด (Lng)</span>
            <input className="form-control" value={schoolLng} onChange={(e) => setSchoolLng(e.target.value)} />
          </label>
          <label className="form-group" style={{ margin: 0 }}>
            <span className="form-label">รัศมีที่อนุญาต (เมตร)</span>
            <input className="form-control" type="number" value={schoolRadius} onChange={(e) => setSchoolRadius(e.target.value)} />
          </label>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        {gates.map(({ key, label, state, setState }) => (
          <div key={key} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
              <strong style={{ fontSize: 13.5 }}>{label}</strong>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => fetchCurrentLocation(key)} disabled={gettingKey === key}>
                <Crosshair size={13} /> {gettingKey === key ? '...' : 'ดึงพิกัด'}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="form-label">Lat</span>
                <input className="form-control" value={state.lat || ''} onChange={(e) => setState({ ...state, lat: e.target.value })} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="form-label">Lng</span>
                <input className="form-control" value={state.lng || ''} onChange={(e) => setState({ ...state, lng: e.target.value })} />
              </label>
              <label className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
                <span className="form-label">รัศมี (เมตร)</span>
                <input className="form-control" type="number" value={state.radius || '60'} onChange={(e) => setState({ ...state, radius: e.target.value })} />
              </label>
            </div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}
