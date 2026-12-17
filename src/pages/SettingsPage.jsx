import { useState } from 'react';
import { Settings, KeyRound, Bell, Megaphone, Send, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import logoUrl from '../assets/logo.png';
import {
  PageHeader, SectionCard, StatusBadge, Field, InlineAlert,
} from '../components/ui/CouncilUI';

export default function SettingsPage() {
  const { user, isAdmin, isPresident } = useAuth();
  const canBroadcast = Boolean(isAdmin || isPresident);

  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  // Change password state
  const [pwForm, setPwForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });

  // Browser notification state
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  // Urgent announcement broadcast (Admin / President)
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [alsoDiscord, setAlsoDiscord] = useState(true);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!pwForm.oldPassword || !pwForm.newPassword) return;
    if (pwForm.newPassword.length < 6) {
      setNotice({ tone: 'error', text: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร' });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setNotice({ tone: 'error', text: 'รหัสผ่านใหม่และการยืนยันไม่ตรงกัน' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr) throw sessionErr;
      const email = sessionData?.session?.user?.email;
      if (email) {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password: pwForm.oldPassword,
        });
        if (signInErr) {
          throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
        }
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: pwForm.newPassword,
      });
      if (updateErr) throw updateErr;

      setPwForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
      setNotice({ tone: 'success', text: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว กรุณาใช้รหัสผ่านใหม่ในการเข้าสู่ระบบครั้งถัดไป' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาตรวจสอบรหัสผ่านเดิม' });
    } finally {
      setBusy(false);
    }
  };

  const requestBrowserNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
      if (res === 'granted') {
        new Notification('เปิดการแจ้งเตือนสำเร็จ', {
          body: 'คุณจะได้รับการแจ้งเตือนประกาศและกิจกรรมจากสภานักเรียน SWSC.OFFICIAL',
          icon: logoUrl || '/logo.png',
        });
        setNotice({ tone: 'success', text: 'เปิดการแจ้งเตือนเบราว์เซอร์เรียบร้อยแล้ว' });
      } else {
        setNotice({ tone: 'warning', text: 'ยังไม่ได้รับสิทธิ์แจ้งเตือน หากเคยกดบล็อกกรุณาเปิดสิทธิ์ที่ไอคอนแม่กุญแจข้างแถบ URL' });
      }
    } catch {
      setNotice({ tone: 'error', text: 'เบราว์เซอร์นี้ไม่รองรับการขอสิทธิ์แจ้งเตือน' });
    }
  };

  const testBrowserNotification = () => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
    new Notification('ทดสอบการแจ้งเตือน — SWSC.OFFICIAL', {
      body: 'ระบบแจ้งเตือนบนอุปกรณ์ของคุณทำงานปกติแล้วครับ',
      icon: logoUrl || '/logo.png',
    });
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!canBroadcast || !broadcastMsg.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const { data: activeUsers, error: uErr } = await supabase
        .from('users')
        .select('id');
      if (uErr) throw uErr;
      const targetIds = (activeUsers || []).map((u) => u.id);
      const { error } = await supabase.rpc('create_council_announcement', {
        p_target_ids: targetIds,
        p_message: broadcastMsg.trim(),
      });
      if (error) throw error;

      if (alsoDiscord) {
        sendDiscordEmbedViaGAS(
          `📢 ประกาศด่วนจาก${user?.position || 'ผู้บริหารสภานักเรียน'}`,
          broadcastMsg.trim(),
          10181046,
          [],
          null,
          'general',
        );
      }

      setBroadcastMsg('');
      setNotice({ tone: 'success', text: `ส่งประกาศด่วนถึงสมาชิกสภาทั้งหมด (${targetIds.length} คน) เรียบร้อยแล้ว` });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งประกาศด่วนไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        icon={Settings}
        eyebrow="ACCOUNT & NOTIFICATIONS"
        title="ตั้งค่าทั่วไป"
        subtitle="เปลี่ยนรหัสผ่าน จัดการการแจ้งเตือนเบราว์เซอร์ และส่งประกาศด่วนถึงสมาชิกทุกคน"
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      {/* 1. Change Password */}
      <SectionCard title="เปลี่ยนรหัสผ่านบัญชีของฉัน" subtitle={`รหัสประจำตัวนักเรียน: ${user?.studentId || '-'}`}>
        <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: 12, maxWidth: 460 }}>
          <Field label="รหัสผ่านเดิม" required>
            <input
              className="input"
              type="password"
              value={pwForm.oldPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, oldPassword: e.target.value }))}
              required
            />
          </Field>
          <Field label="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)" required>
            <input
              className="input"
              type="password"
              minLength={6}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
              required
            />
          </Field>
          <Field label="ยืนยันรหัสผ่านใหม่" required>
            <input
              className="input"
              type="password"
              minLength={6}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              required
            />
          </Field>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <KeyRound size={15} /> {busy ? 'กำลังบันทึก...' : 'เปลี่ยนรหัสผ่าน'}
            </button>
          </div>
        </form>
      </SectionCard>

      {/* 2. Browser Notifications */}
      <SectionCard title="การแจ้งเตือนบนเบราว์เซอร์ / มือถือ" subtitle="แจ้งเตือนทันทีเมื่อมีประกาศด่วน ค่าปรับ หรือเวรประจำวัน">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={20} color="#6b21a8" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                สถานะสิทธิ์แจ้งเตือน:{' '}
                {notifPerm === 'granted' ? (
                  <StatusBadge tone="emerald"><CheckCircle2 size={12} /> เปิดใช้งานแล้ว</StatusBadge>
                ) : notifPerm === 'denied' ? (
                  <StatusBadge tone="rose">ถูกบล็อกในเบราว์เซอร์</StatusBadge>
                ) : notifPerm === 'unsupported' ? (
                  <StatusBadge tone="amber">เบราว์เซอร์ไม่รองรับ</StatusBadge>
                ) : (
                  <StatusBadge tone="amber">ยังไม่เปิดใช้งาน</StatusBadge>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: '#71717a', marginTop: 3 }}>
                ระบบกระดิ่งและป๊อปอัปในเว็บจะทำงานอัตโนมัติเสมอแม้ปิดการแจ้งเตือนเบราว์เซอร์
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button type="button" className="btn btn-primary" onClick={requestBrowserNotification}>
                <Bell size={14} /> เปิดแจ้งเตือนเบราว์เซอร์
              </button>
            )}
            {notifPerm === 'granted' && (
              <button type="button" className="btn btn-outline" onClick={testBrowserNotification}>
                ทดสอบแจ้งเตือน
              </button>
            )}
          </div>
        </div>
      </SectionCard>

      {/* 3. Urgent Broadcast (Admin / President only) */}
      {canBroadcast && (
        <SectionCard title="ส่งประกาศด่วนถึงสมาชิกสภาทุกคน" subtitle="ข้อความจะเด้งขึ้นกระดิ่ง Realtime และหน้าหลักของสมาชิกทุกคนทันที">
          <form onSubmit={handleBroadcast} style={{ display: 'grid', gap: 12 }}>
            <Field label="ข้อความประกาศ" required>
              <textarea
                className="input"
                rows={3}
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                placeholder="เช่น ประชุมด่วนวันนี้เวลา 16:15 น. ณ ห้องสภานักเรียน ขอให้ครบทุกคน"
                required
              />
            </Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
              <input type="checkbox" checked={alsoDiscord} onChange={(e) => setAlsoDiscord(e.target.checked)} />
              ส่งข้อความประกาศนี้เข้ากลุ่ม Discord ด้วย
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Megaphone size={14} /> <Send size={14} /> {busy ? 'กำลังส่ง...' : 'ส่งประกาศด่วนทุกคน'}
              </button>
            </div>
          </form>
        </SectionCard>
      )}
    </div>
  );
}
