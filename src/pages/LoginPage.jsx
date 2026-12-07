import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import logoUrl from '../assets/logo.png';

export default function LoginPage() {
  const { login, mustChangePassword, completeInitialPasswordChange } = useAuth();
  const navigate = useNavigate();
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const applyUrl = `${import.meta.env.BASE_URL || '/'}apply/`;

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    const result = await login(studentId, password);
    setLoading(false);
    if (result.success && !result.needsPasswordChange) navigate('/dashboard');
    else setError(result.error);
  };

  const handleInitialPasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('รหัสผ่านใหม่ไม่ตรงกัน');
      return;
    }
    setLoading(true);
    setError('');
    const result = await completeInitialPasswordChange(newPassword);
    setLoading(false);
    if (result.success) navigate('/dashboard');
    else setError(result.error);
  };

  return (
    <div style={{
      minHeight: '100vh',
      width: '100vw',
      background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 50%, #e2e8f0 100%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Subtle ambient lighting */}
      <div style={{ position: 'absolute', top: '-10%', left: '-10%', width: '40vw', height: '40vw', borderRadius: '50%', background: 'radial-gradient(circle, rgba(226,232,240,0.6) 0%, rgba(255,255,255,0) 70%)', pointerEvents: 'none' }} />

      <div style={{ width: '100%', maxWidth: 400, margin: '0 auto', position: 'relative', zIndex: 1 }}>
        {/* Apple-style Minimal Slate Card */}
        <div style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 24,
          boxShadow: '0 20px 45px -12px rgba(0, 0, 0, 0.08), 0 2px 6px rgba(0, 0, 0, 0.02)',
          padding: '36px 32px',
          transition: 'all 0.3s ease'
        }}>
          {/* Logo & Header */}
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <img
              src={logoUrl}
              alt="SWSC Logo"
              style={{
                width: 130,
                height: 'auto',
                maxHeight: 130,
                objectFit: 'contain',
                margin: '0 auto 12px',
                display: 'block'
              }}
            />

            <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
              {mustChangePassword ? 'ตั้งรหัสผ่านใหม่' : 'สภานักเรียน'}
            </h1>
            <p style={{ fontSize: 12.5, color: '#64748b', marginTop: 3, fontWeight: 500 }}>
              Student Council Portal SWSC69
            </p>
          </div>

          {/* Form */}
          {mustChangePassword ? (
            <form onSubmit={handleInitialPasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                ยืนยันบัญชีเดิมแล้ว กรุณาตั้งรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษรก่อนเริ่มใช้งาน
              </p>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12.5, color: '#334155', marginBottom: 6, display: 'block' }}>
                  รหัสผ่านใหม่
                </label>
                <input type="password" className="input-field" value={newPassword}
                  onChange={e => setNewPassword(e.target.value)} required minLength={8}
                  autoComplete="new-password" style={{ height: 48, fontSize: 16, borderRadius: 12, paddingLeft: 14 }} />
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12.5, color: '#334155', marginBottom: 6, display: 'block' }}>
                  ยืนยันรหัสผ่านใหม่
                </label>
                <input type="password" className="input-field" value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)} required minLength={8}
                  autoComplete="new-password" style={{ height: 48, fontSize: 16, borderRadius: 12, paddingLeft: 14 }} />
              </div>
              {error && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '10px 14px', color: '#dc2626', fontSize: 12.5, fontWeight: 600 }}>
                  ⚠️ {error}
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={loading}
                style={{ width: '100%', justifyContent: 'center', height: 48, borderRadius: 12, fontSize: 15, fontWeight: 700 }}>
                {loading ? '⏳ กำลังบันทึกรหัสผ่าน...' : 'บันทึกรหัสผ่านและเข้าใช้งาน'}
              </button>
            </form>
          ) : <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <label className="form-label" style={{ fontWeight: 700, fontSize: 12.5, color: '#334155', marginBottom: 6, display: 'block' }}>
                รหัสประจำตัวนักเรียน
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="กรอกรหัสนักเรียน (เช่น 12345)"
                value={studentId}
                onChange={e => setStudentId(e.target.value)}
                required
                autoComplete="username"
                inputMode="numeric"
                id="login-student-id"
                style={{
                  height: 48,
                  fontSize: 16, // 16px prevents iOS Safari auto-zoom
                  borderRadius: 12,
                  paddingLeft: 14,
                  background: '#f8fafc',
                  border: '1.5px solid #e2e8f0',
                  color: '#0f172a',
                  touchAction: 'manipulation'
                }}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 700, fontSize: 12.5, color: '#334155', marginBottom: 6, display: 'block' }}>
                รหัสผ่าน
              </label>
              <input
                type="password"
                className="input-field"
                placeholder="กรอกรหัสผ่าน"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                id="login-password"
                style={{
                  height: 48,
                  fontSize: 16, // 16px prevents iOS Safari auto-zoom
                  borderRadius: 12,
                  paddingLeft: 14,
                  background: '#f8fafc',
                  border: '1.5px solid #e2e8f0',
                  color: '#0f172a',
                  touchAction: 'manipulation'
                }}
              />
            </div>

            {error && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '10px 14px', color: '#dc2626', fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{
                width: '100%',
                justifyContent: 'center',
                marginTop: 4,
                height: 48,
                borderRadius: 12,
                fontSize: 15,
                fontWeight: 700,
                background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                boxShadow: '0 4px 14px rgba(99, 102, 241, 0.3)',
                touchAction: 'manipulation',
                WebkitTapHighlightColor: 'transparent'
              }}
              id="login-submit"
            >
              {loading ? '⏳ กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
          </form>}
        </div>

        {/* Term 70 M.4 Recruitment Callout (Purple-Gold) */}
        {!mustChangePassword && (
          <div
            style={{
              marginTop: 16,
              background: 'linear-gradient(135deg, #faf5ff 0%, #fffbeb 100%)',
              border: '1.5px solid #e9d5ff',
              borderRadius: 18,
              padding: '14px 16px',
              boxShadow: '0 10px 24px -12px rgba(107, 33, 168, 0.18)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span
                style={{
                  background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
                  color: '#92400e',
                  border: '1px solid #f59e0b',
                  borderRadius: 999,
                  padding: '2px 9px',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: '0.01em'
                }}
              >
                รับสมัคร รุ่น 70
              </span>
              <span style={{ fontSize: 13, fontWeight: 800, color: '#4a1270' }}>
                สำหรับน้อง ม.4 ที่มาสมัครสภานักเรียน
              </span>
            </div>

            <p style={{ margin: '0 0 11px', fontSize: 12.25, lineHeight: 1.55, color: '#5b4d6e', fontWeight: 500 }}>
              น้อง ม.4 ที่ต้องการสมัครสภานักเรียน รุ่น 70 ไม่ต้องใช้รหัสผ่านหน้านี้ (หน้านี้สำหรับกรรมการสภาฯ ปัจจุบัน)
            </p>

            <a
              href={applyUrl}
              id="login-go-to-apply"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                width: '100%',
                padding: '10px 14px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, #4a1270 0%, #6b21a8 100%)',
                border: '1px solid rgba(251, 191, 36, 0.5)',
                boxShadow: '0 4px 12px rgba(107, 33, 168, 0.22)',
                color: '#fffbeb',
                textDecoration: 'none',
                fontSize: 12.5,
                fontWeight: 700,
                lineHeight: 1.45,
                touchAction: 'manipulation'
              }}
            >
              <span>ไปหน้ารับสมัครสภานักเรียน รุ่น 70 (ล็อกอินด้วยเมล @sappha.ac.th)</span>
              <span aria-hidden="true" style={{ color: '#fbbf24', fontSize: 16, fontWeight: 800, flexShrink: 0 }}>
                →
              </span>
            </a>
          </div>
        )}

        {/* Footer Text */}
        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 11.5, color: '#94a3b8', fontWeight: 500 }}>
          ระบบสารสนเทศสภานักเรียน คณะกรรมการนักเรียนโรงเรียนสรรพวิทยาคม
        </div>
      </div>
    </div>
  );
}
