import { useState, useRef, useEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard, Calendar, Bell, UserCircle,
  Shield, Banknote, BookOpen, Building, Megaphone,
  Music, FileText, Warehouse, Camera, HandHeart, LogOut, Settings, MapPin,
  Sparkles, ClipboardList, ChevronDown, User, X, Menu, RotateCw, Target, Send,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import logoUrl from '../assets/logo.png';
import PWAPrompt from './PWAPrompt';
import { resolveEffectiveSubstitute } from '../lib/dutyHelper';
import { canManageDepartment } from '../lib/councilPermissions';

const ALL_DEPARTMENTS = [
  { id: 2,  to: '/discipline', icon: Shield,    label: 'ฝ่ายปกครอง' },
  { id: 1,  to: '/finance',    icon: Banknote,  label: 'การเงินและพัสดุ' },
  { id: 7,  to: '/secretary',  icon: FileText,  label: 'ฝ่ายเลขานุการ' },
  { id: 5,  to: '/pr',         icon: Megaphone, label: 'ประชาสัมพันธ์' },
  { id: 9,  to: '/av',         icon: Camera,    label: 'โสตทัศนศึกษา' },
  { id: 3,  to: '/academic',   icon: BookOpen,  label: 'ฝ่ายวิชาการ' },
  { id: 4,  to: '/office',     icon: Building,  label: 'สนง.กรรมการ' },
  { id: 6,  to: '/recreation', icon: Music,     label: 'นันทนาการฯ' },
  { id: 8,  to: '/facilities', icon: Warehouse, label: 'อาคารสถานที่' },
  { id: 10, to: '/reception',  icon: HandHeart, label: 'ฝ่ายปฏิคม' },
];

const PAGE_TITLES = {
  '/dashboard': 'หน้าหลัก',
  '/checkin': 'เช็คชื่อเข้าโรงเรียน',
  '/duties': 'เวรประจำวัน',
  '/calendar': 'ปฏิทินกิจกรรม',
  '/schedules': 'ตารางเวรทั้งหมด',
  '/my-fines': 'ค่าปรับ & ค่าบำรุงของฉัน',
  '/requests': 'ศูนย์ส่งคำขอ',
  '/suggestions': 'ข้อเสนอแนะ',
  '/profile': 'โปรไฟล์ & ประวัติของฉัน',
  '/settings': 'ตั้งค่าทั่วไป',
  '/submit-news': 'ส่งข่าวประชาสัมพันธ์',
  '/admin': 'จัดการสมาชิก & พิกัด GPS',
  '/admin-recruitment': 'รับสมัครสภาฯ รุ่น 70',
  '/admin-learning': 'จัดการพลเมือง DNA',
  '/admin-portfolios': 'จัดการผลงานรายปี',
  '/admin-announcements': 'จัดการประกาศหน้าเว็บ',
  '/admin-videos': 'จัดการวิดีโอกิจกรรม',
  '/admin-policies': 'จัดการนโยบายสภาฯ',
  '/discipline': 'ฝ่ายปกครอง',
  '/finance': 'ฝ่ายการเงินและพัสดุ',
  '/secretary': 'ฝ่ายเลขานุการ',
  '/pr': 'ฝ่ายประชาสัมพันธ์',
  '/av': 'ฝ่ายโสตทัศนศึกษา',
  '/academic': 'ฝ่ายวิชาการ',
  '/office': 'ฝ่ายสำนักงานคณะกรรมการฯ',
  '/recreation': 'ฝ่ายนันทนาการและเครือข่ายชุมชน',
  '/facilities': 'ฝ่ายอาคารสถานที่',
  '/reception': 'ฝ่ายปฏิคม',
};

function NotifIcon({ type }) {
  const map = {
    fine: { Icon: Banknote, bg: '#fef2f2', color: '#be123c' },
    task: { Icon: ClipboardList, bg: '#f3e8ff', color: '#6b21a8' },
    event: { Icon: Calendar, bg: '#fef3c7', color: '#b45309' },
    meeting: { Icon: Calendar, bg: '#ede9fe', color: '#4a1270' },
    announcement: { Icon: Megaphone, bg: '#faf5ff', color: '#6b21a8' },
  };
  const cfg = map[type] || { Icon: Bell, bg: '#f3e8ff', color: '#6b21a8' };
  const Icon = cfg.Icon;
  return (
    <span
      style={{
        width: 30,
        height: 30,
        borderRadius: 9,
        background: cfg.bg,
        color: cfg.color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <Icon size={15} />
    </span>
  );
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return '';
  const diffMins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (diffMins < 1) return 'เมื่อสักครู่';
  if (diffMins < 60) return `${diffMins} นาทีที่แล้ว`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} ชั่วโมงที่แล้ว`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'เมื่อวาน';
  if (diffDays < 7) return `${diffDays} วันที่แล้ว`;
  return new Date(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

export default function Layout({ children }) {
  const { user, logout, isAdmin, isPresident, notifications, setNotifications } = useAuth();
  const navigate = useNavigate();
  const { pathname: path } = useLocation();
  const notifs = notifications || [];
  const unread = notifs.filter((n) => !n.read).length;

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState(null);
  const [toastNotif, setToastNotif] = useState(null);
  const [deptOpen, setDeptOpen] = useState(true);
  const toastTimerRef = useRef(null);
  const userMenuRef = useRef(null);
  const notifRef = useRef(null);

  const isExecutive = Boolean(isAdmin || isPresident);
  const myDept = useMemo(
    () => ALL_DEPARTMENTS.find((d) => d.id === Number(user?.deptId)) || null,
    [user?.deptId],
  );

  // Realtime notifications + daily duty reminder (No OneSignal)
  useEffect(() => {
    if (!user) return undefined;

    function triggerNotification(title, body, notifId) {
      setToastNotif({ title, body, id: notifId });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToastNotif(null), 6500);

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, {
            body,
            icon: logoUrl || '/logo.png',
            badge: logoUrl || '/logo.png',
            tag: notifId ? String(notifId) : undefined,
          });
        } catch {
          // ignore browser notification error
        }
      }
    }

    async function fetchNotifications() {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60);
      if (!error && data) {
        setNotifications(
          data.filter((n) => !n.user_id || n.user_id === 'all' || String(n.user_id) === String(user.id)),
        );
      }
    }

    async function checkTodayDutyReminder() {
      if (!user?.nickname) return;
      try {
        const today = new Date();
        const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const daysTh = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
        const todayDayName = daysTh[today.getDay()];

        const { data: existing } = await supabase
          .from('notifications')
          .select('id')
          .eq('user_id', String(user.id))
          .like('message', `%วันนี้ (${todayStr})%`)
          .limit(1);
        if (existing && existing.length > 0) return;

        const [{ data: swaps }, { data: schedules }] = await Promise.all([
          supabase.from('duty_swaps').select('*').eq('date', todayStr),
          supabase.from('schedules').select('*').eq('day', todayDayName),
        ]);

        const duties = [];
        (schedules || []).forEach((sched) => {
          const d = sched.data || {};
          if (sched.type === 'greeting') {
            ['gate1', 'gate2', 'gate3'].forEach((gate) => {
              const gSwaps = (swaps || []).filter((s) => s.duty_type === `greeting_${gate}`);
              const base = d[gate] || [];
              const eff = base.map((m) => resolveEffectiveSubstitute(m, gSwaps));
              if (eff.includes(user.nickname)) {
                const labels = { gate1: 'ประตูไหมไทย', gate2: 'ประตูอำเภอ', gate3: 'ประตูหน้า รร.' };
                duties.push(`เวรยืนไหว้ (${labels[gate] || gate})${!base.includes(user.nickname) ? ' (แทน)' : ''}`);
              }
            });
          } else if (sched.type === 'clean_room') {
            const cSwaps = (swaps || []).filter((s) => s.duty_type === 'clean_room');
            const base = d.members || [];
            const eff = base.map((m) => resolveEffectiveSubstitute(m, cSwaps));
            if (eff.includes(user.nickname)) {
              duties.push(`เวรทำความสะอาดห้องสภา${!base.includes(user.nickname) ? ' (แทน)' : ''}`);
            }
          }
        });

        if (duties.length > 0) {
          const msg = `วันนี้ (${todayStr}) คุณมีเวรประจำวัน: ${duties.join(', ')}`;
          const { data: inserted } = await supabase
            .from('notifications')
            .insert({ user_id: String(user.id), type: 'task', message: msg, read: false })
            .select()
            .single();
          if (inserted) {
            setNotifications((prev) => [inserted, ...(prev || [])]);
            triggerNotification('แจ้งเตือนเวรประจำวัน', msg, inserted.id);
          }
        }
      } catch {
        // non-blocking reminder
      }
    }

    fetchNotifications();
    checkTodayDutyReminder();

    const channel = supabase
      .channel(`council-notifs-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, (payload) => {
        const n = payload.new;
        if (!n.user_id || n.user_id === 'all' || String(n.user_id) === String(user.id)) {
          setNotifications((prev) => {
            if ((prev || []).some((x) => x.id === n.id)) return prev;
            return [n, ...(prev || [])];
          });
          triggerNotification('การแจ้งเตือนจากสภานักเรียน', n.message, n.id);
        }
      })
      .subscribe();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [user, setNotifications]);

  useEffect(() => {
    const onOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setShowUserMenu(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifs(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const markAllRead = async () => {
    const ids = notifs.filter((n) => !n.read).map((n) => n.id);
    if (!ids.length) return;
    const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids);
    if (!error) setNotifications((prev) => (prev || []).map((n) => ({ ...n, read: true })));
  };

  const closeNav = () => setShowSidebar(false);

  const canManageWebAnnouncements = canManageDepartment(user, 5);
  const canManageWebVideos = canManageDepartment(user, 9);
  const canManageRecruitment = isExecutive || Number(user?.deptId) === 3;
  const hasWebOrAdminMenus = isExecutive || canManageWebAnnouncements || canManageWebVideos || canManageRecruitment;

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {showSidebar && <div className="sidebar-overlay" onClick={closeNav} />}

      {/* ── Role-Scoped Sidebar ── */}
      <aside className={`sidebar${showSidebar ? ' open' : ''}`}>
        <div className="sidebar-logo">
          <div className="sidebar-logo-badge">
            <img src={logoUrl} alt="SWSC Logo" />
          </div>
          <div className="sidebar-logo-text">
            <span className="sidebar-logo-title">สภานักเรียน</span>
            <span className="sidebar-logo-sub">SWSC.OFFICIAL</span>
          </div>
          <button
            className="mobile-menu-btn"
            style={{ marginLeft: 'auto', color: 'rgba(255,255,255,0.75)' }}
            onClick={closeNav}
            aria-label="ปิดเมนู"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {/* 1. Personal Daily Operations (Everyone) */}
          <div className="nav-section">
            <div className="nav-section-label">งานประจำวันของฉัน</div>
            <NavLink to="/dashboard" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <LayoutDashboard size={15} /><span>หน้าหลัก</span>
            </NavLink>
            <NavLink to="/checkin" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <MapPin size={15} /><span>เช็คชื่อเข้า รร.</span>
            </NavLink>
            <NavLink to="/duties" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <Sparkles size={15} /><span>เวรประจำวัน</span>
            </NavLink>
            <NavLink to="/calendar" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <Calendar size={15} /><span>ปฏิทินกิจกรรม</span>
            </NavLink>
            <NavLink to="/schedules" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <ClipboardList size={15} /><span>ตารางเวรทั้งหมด</span>
            </NavLink>
            <NavLink to="/my-fines" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <Banknote size={15} /><span>ค่าปรับ &amp; ค่าบำรุง</span>
            </NavLink>
          </div>

          {/* 2. Member Request Hub & Profile (Everyone) */}
          <div className="nav-section">
            <div className="nav-section-label">คำขอ &amp; ข้อมูลส่วนตัว</div>
            <NavLink to="/requests" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <Send size={15} /><span>ศูนย์ส่งคำขอ</span>
            </NavLink>
            <NavLink to="/suggestions" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <FileText size={15} /><span>ข้อเสนอแนะ</span>
            </NavLink>
            <NavLink to="/profile" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <UserCircle size={15} /><span>โปรไฟล์ &amp; ประวัติ</span>
            </NavLink>
          </div>

          {/* 3. Department Back-Office (Own Dept for Members; All 10 Depts for Admin/President) */}
          {isExecutive ? (
            <div className="nav-section">
              <div
                className="nav-section-label"
                style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                onClick={() => setDeptOpen((o) => !o)}
              >
                <span>จัดการงาน 10 ฝ่าย</span>
                <ChevronDown size={12} style={{ transform: deptOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </div>
              {deptOpen && ALL_DEPARTMENTS.map((dept) => {
                const Icon = dept.icon;
                return (
                  <NavLink key={dept.to} to={dept.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                    <Icon size={15} /><span>{dept.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ) : myDept ? (
            <div className="nav-section">
              <div className="nav-section-label">งานฝ่ายของฉัน</div>
              <NavLink to={myDept.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                <myDept.icon size={15} /><span>{myDept.label}</span>
              </NavLink>
            </div>
          ) : null}

          {/* 4. Admin & External Web Portals */}
          {hasWebOrAdminMenus && (
            <div className="nav-section">
              <div className="nav-section-label">ผู้ดูแลระบบ &amp; เว็บไซต์</div>
              {isExecutive && (
                <NavLink to="/admin" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                  <Shield size={15} /><span>จัดการสมาชิก &amp; พิกัด</span>
                </NavLink>
              )}
              {canManageRecruitment && (
                <NavLink to="/admin-recruitment" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                  <ClipboardList size={15} /><span>รับสมัครสภาฯ รุ่น 70</span>
                </NavLink>
              )}
              {isExecutive && (
                <>
                  <NavLink to="/admin-learning" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                    <BookOpen size={15} /><span>พลเมือง DNA</span>
                  </NavLink>
                  <NavLink to="/admin-portfolios" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                    <Target size={15} /><span>ผลงาน Portfolio</span>
                  </NavLink>
                  <NavLink to="/admin-policies" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                    <FileText size={15} /><span>นโยบายหน้าเว็บ</span>
                  </NavLink>
                </>
              )}
              {canManageWebAnnouncements && (
                <NavLink to="/admin-announcements" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                  <Megaphone size={15} /><span>ประกาศหน้าเว็บ</span>
                </NavLink>
              )}
              {canManageWebVideos && (
                <NavLink to="/admin-videos" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
                  <Camera size={15} /><span>วิดีโอหน้าเว็บ</span>
                </NavLink>
              )}
            </div>
          )}

          <div className="nav-section">
            <NavLink to="/settings" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} onClick={closeNav}>
              <Settings size={15} /><span>ตั้งค่าทั่วไป</span>
            </NavLink>
          </div>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            onClick={() => { logout(); navigate('/login'); }}
            style={{ width: '100%', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 8, padding: '8px 12px', color: 'rgba(255,255,255,0.88)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}
          >
            <LogOut size={14} /> ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* ── Main Content Shell ── */}
      <div className="main-layout" style={{ flex: 1 }}>
        <header className="topbar">
          <div className="topbar-title">
            <button type="button" className="mobile-menu-btn" onClick={() => setShowSidebar((p) => !p)} aria-label="เปิดปิดเมนู">
              <Menu size={22} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              สภานักเรียน
              <span className="topbar-breadcrumb">/ {PAGE_TITLES[path] || 'หน้าหลัก'}</span>
            </div>
          </div>

          <div className="topbar-user" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'inherit', padding: 5, opacity: 0.72 }}
              title="รีเฟรชหน้าเว็บ"
            >
              <RotateCw size={15} />
            </button>

            {/* Bell / Notifications */}
            <div ref={notifRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => { setShowNotifs((v) => !v); setShowUserMenu(false); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, color: 'inherit', padding: 5 }}
                aria-label="การแจ้งเตือน"
              >
                <Bell size={17} />
                {unread > 0 && (
                  <span style={{ background: '#ef4444', color: '#fff', borderRadius: 99, fontSize: 10, fontWeight: 700, padding: '1px 6px' }}>
                    {unread}
                  </span>
                )}
              </button>

              {showNotifs && (
                <>
                  <div className="notif-overlay" onClick={() => setShowNotifs(false)} />
                  <div className="notif-dropdown">
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7, color: '#1e0a2e' }}>
                        <Bell size={16} color="#6b21a8" /> การแจ้งเตือน
                      </span>
                      {unread > 0 && (
                        <button type="button" onClick={markAllRead} style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                          อ่านทั้งหมด
                        </button>
                      )}
                    </div>
                    {typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'granted' && (
                      <div style={{ padding: '10px 16px', background: '#faf5ff', borderBottom: '1px solid #ede9fe', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 12, color: '#5b21b6' }}>เปิดแจ้งเตือนเบราว์เซอร์เพื่อไม่พลาดประกาศ</span>
                        <button
                          type="button"
                          onClick={() => { Notification.requestPermission().catch(() => {}); }}
                          style={{ background: 'var(--primary)', color: '#fff', border: 'none', borderRadius: 8, padding: '5px 10px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                        >
                          เปิดแจ้งเตือน
                        </button>
                      </div>
                    )}
                    <div className="notif-body">
                      {notifs.length === 0 ? (
                        <div style={{ padding: 32, textAlign: 'center', color: '#9e9e9e', fontSize: 14 }}>ไม่มีการแจ้งเตือน</div>
                      ) : notifs.map((n) => (
                        <div
                          key={n.id}
                          onClick={async () => {
                            setSelectedNotification(n);
                            setShowNotifs(false);
                            if (!n.read) {
                              const { error } = await supabase.from('notifications').update({ read: true }).eq('id', n.id);
                              if (!error) setNotifications((prev) => (prev || []).map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                            }
                          }}
                          style={{
                            padding: '12px 16px',
                            borderBottom: '1px solid rgba(0,0,0,0.03)',
                            background: n.read ? '#fff' : 'var(--primary-light)',
                            display: 'flex',
                            gap: 10,
                            alignItems: 'flex-start',
                            cursor: 'pointer',
                          }}
                        >
                          <NotifIcon type={n.type} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: n.read ? 400 : 600, color: '#1e0a2e', lineHeight: 1.45, wordBreak: 'break-word' }}>
                              {n.message}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 3 }}>{formatRelativeTime(n.created_at)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* User Avatar Menu */}
            <div ref={userMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => { setShowUserMenu((v) => !v); setShowNotifs(false); }}
                style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: '3px 6px', borderRadius: 99 }}
              >
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: user?.avatarColor || '#6b21a8', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
                  {user?.avatar || (user?.nickname || user?.name || 'ส').slice(0, 1)}
                </div>
                <span className="topbar-username" style={{ fontSize: 13, fontWeight: 600, color: '#1e0a2e' }}>
                  {user?.nickname || user?.name}
                </span>
                <ChevronDown size={14} style={{ opacity: 0.6 }} />
              </button>

              {showUserMenu && (
                <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 220, background: '#fff', borderRadius: 14, border: '1px solid #e9dff2', boxShadow: '0 14px 36px rgba(30,10,46,0.16)', padding: 8, zIndex: 200 }}>
                  <div style={{ padding: '8px 10px', borderBottom: '1px solid #f3edf9', marginBottom: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>{user?.name}</div>
                    <div style={{ fontSize: 12, color: '#6b21a8' }}>{user?.position || myDept?.label || 'สมาชิกสภาฯ'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowUserMenu(false); navigate('/profile'); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', background: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, color: '#27272a', textAlign: 'left' }}
                  >
                    <User size={15} /> โปรไฟล์ &amp; ประวัติของฉัน
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowUserMenu(false); navigate('/settings'); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', background: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, color: '#27272a', textAlign: 'left' }}
                  >
                    <Settings size={15} /> ตั้งค่าบัญชี &amp; รหัสผ่าน
                  </button>
                  <button
                    type="button"
                    onClick={() => { logout(); navigate('/login'); }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', background: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, color: '#dc2626', fontWeight: 600, textAlign: 'left', marginTop: 4 }}
                  >
                    <LogOut size={15} /> ออกจากระบบ
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="main-content">{children}</main>
      </div>

      {/* ── Mobile Bottom Navigation Bar ── */}
      <nav className="mobile-bottom-nav" aria-label="เมนูหลักมือถือ">
        <NavLink to="/dashboard" className={({ isActive }) => `mobile-bottom-nav-item${isActive ? ' active' : ''}`}>
          <LayoutDashboard size={19} /><span>หน้าหลัก</span>
        </NavLink>
        <NavLink to="/checkin" className={({ isActive }) => `mobile-bottom-nav-item${isActive ? ' active' : ''}`}>
          <MapPin size={19} /><span>เช็คชื่อ</span>
        </NavLink>
        <NavLink to="/duties" className={({ isActive }) => `mobile-bottom-nav-item${isActive ? ' active' : ''}`}>
          <Sparkles size={19} /><span>เวร</span>
        </NavLink>
        <NavLink to="/calendar" className={({ isActive }) => `mobile-bottom-nav-item${isActive ? ' active' : ''}`}>
          <Calendar size={19} /><span>ปฏิทิน</span>
        </NavLink>
        <button type="button" className={`mobile-bottom-nav-item${showSidebar ? ' active' : ''}`} onClick={() => setShowSidebar(true)}>
          <Menu size={19} /><span>เมนู</span>
        </button>
      </nav>

      {/* ── In-App Realtime Toast ── */}
      {toastNotif && (
        <div
          style={{
            position: 'fixed',
            top: 72,
            right: 16,
            zIndex: 1300,
            maxWidth: 360,
            background: '#fff',
            border: '1.5px solid #d8b4fe',
            borderLeft: '5px solid #6b21a8',
            borderRadius: 14,
            boxShadow: '0 16px 40px rgba(30, 10, 46, 0.2)',
            padding: '12px 14px',
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
          }}
        >
          <NotifIcon type="announcement" />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>{toastNotif.title}</div>
            <div style={{ fontSize: 12.5, color: '#52525b', marginTop: 2, lineHeight: 1.45 }}>{toastNotif.body}</div>
          </div>
          <button type="button" onClick={() => setToastNotif(null)} style={{ background: 'none', border: 'none', color: '#71717a', cursor: 'pointer', padding: 2 }}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* ── Notification Detail Modal ── */}
      {selectedNotification && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(20,8,36,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setSelectedNotification(null)}
        >
          <div style={{ width: '100%', maxWidth: 440, background: '#fff', borderRadius: 16, padding: 20, boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15.5, color: '#1e0a2e', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <NotifIcon type={selectedNotification.type} /> รายละเอียดการแจ้งเตือน
              </strong>
              <button type="button" onClick={() => setSelectedNotification(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#71717a' }}>
                <X size={18} />
              </button>
            </div>
            <p style={{ fontSize: 14, color: '#27272a', lineHeight: 1.6, margin: '0 0 12px', whiteSpace: 'pre-wrap' }}>{selectedNotification.message}</p>
            <div style={{ fontSize: 12, color: '#71717a' }}>{formatRelativeTime(selectedNotification.created_at)}</div>
          </div>
        </div>
      )}

      <PWAPrompt />
    </div>
  );
}
