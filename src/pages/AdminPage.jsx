import { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DEPARTMENTS, ROLES } from '../data/mockData';
import { useAuth } from '../context/AuthContext';
import { 
  Search, Plus, Edit2, Trash2, X, Save, Shield,
  ShieldAlert, Camera, Users, Award, RefreshCw,
  CheckCircle2, Lock, UserX, AlertTriangle, KeyRound, Megaphone, Target, MapPin
} from 'lucide-react';
import { supabaseSelect } from '../lib/supabaseRest';
import { supabase } from '../supabaseClient';
import { PageHeader, TabBar } from '../components/ui/CouncilUI';
import AdminGpsSettings from '../components/AdminGpsSettings';

const ROLE_LABELS = { admin: 'ผู้ดูแลระบบ', president: 'ประธานสภาฯ', dept_head: 'หัวหน้าฝ่าย', member: 'สมาชิก' };
const ROLE_BADGE  = { admin: 'badge-purple', president: 'badge-purple', dept_head: 'badge-yellow', member: 'badge-green' };
const DEPT_COLORS = { 1:'#e8f5e9',2:'#fce4ec',3:'#e0f7fa',4:'#fff8e1',5:'#fce4ec',6:'#e0f7fa',7:'#ede7f6',8:'#f1f8e9',9:'#fff3e0',10:'#e0f2f1' };
const DEPT_TEXT   = { 1:'#2e7d32',2:'#880e4f',3:'#00838f',4:'#f57f17',5:'#880e4f',6:'#006064',7:'#4527a0',8:'#558b2f',9:'#e65100',10:'#004d40' };
const AVATAR_COLORS = ['#00bcd4','#e91e63','#43a047','#f9a825','#ec407a','#00acc1','#7e57c2','#7cb342','#fb8c00','#26a69a'];

const initForm = { name:'', nickname:'', studentId:'', phone:'', password:'', role: ROLES.MEMBER, deptId:'', position:'', profileImage:'', banned: false };

export default function AdminPage() {
  const { isAdmin, isPresident, user } = useAuth();
  const canAccess = Boolean(isAdmin || isPresident);
  const [searchParams, setSearchParams] = useSearchParams();
  const adminTab = searchParams.get('tab') === 'gps' ? 'gps' : 'users';
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dbError, setDbError] = useState('');
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [modal, setModal] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [form, setForm] = useState(initForm);

  const mapUserRow = (r) => {
    const isImg = typeof r.avatar === 'string' && (r.avatar.startsWith('data:image') || r.avatar.startsWith('http'));
    const fallbackInitial = r.nickname?.substring(0, 1) || r.name?.charAt(0) || 'U';
    return {
      id: r.id,
      name: r.name,
      nickname: r.nickname,
      studentId: r.student_id || '',
      phone: r.phone || '',
      deptId: r.dept_id,
      role: r.role,
      position: r.position,
      avatar: isImg ? fallbackInitial : (r.avatar || fallbackInitial),
      profileImage: isImg ? r.avatar : null,
      avatarColor: r.avatar_color || AVATAR_COLORS[0],
      banned: r.banned || false,
    };
  };

  const loadUsers = async () => {
    setLoading(true);
    try {
      setDbError('');
      let rows = null;
      if (isAdmin) {
        try {
          const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'list' } });
          if (!error && Array.isArray(data?.users)) {
            rows = data.users;
          }
        } catch {
          // fall back to direct users table query below
        }
      }
      if (!rows) {
        const { data: fallbackRows, error: fallbackError } = await supabase
          .from('users')
          .select('id, name, nickname, dept_id, role, position, avatar_color')
          .order('nickname', { ascending: true });
        if (fallbackError) throw fallbackError;
        rows = fallbackRows || [];
      }
      setUsers(rows.map(mapUserRow));
    } catch (e) {
      setDbError(e?.message || 'โหลดข้อมูลจากฐานข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canAccess) {
      Promise.resolve().then(() => {
        loadUsers();
      });
    }
  }, [canAccess, isAdmin]);

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const q = search.toLowerCase();
      const phone = (u.phone || '').toString();
      const studentId = (u.studentId || '').toString();
      const ms = (u.name || '').toLowerCase().includes(q) || 
                 (u.nickname || '').toLowerCase().includes(q) || 
                 phone.includes(q) || 
                 studentId.includes(q);
      
      if (filterRole === 'banned') return ms && u.banned;
      const mr = filterRole === 'all' || u.role === filterRole;
      return ms && mr;
    });
  }, [users, search, filterRole]);

  // Statistics calculation
  const stats = useMemo(() => {
    const total = users.length;
    const adminCount = users.filter(u => u.role === ROLES.ADMIN).length;
    const leadershipCount = users.filter(u => u.role === ROLES.PRESIDENT || u.role === ROLES.DEPT_HEAD).length;
    const bannedCount = users.filter(u => u.banned).length;

    return { total, adminCount, leadershipCount, bannedCount };
  }, [users]);

  if (!canAccess) return (
    <div style={{ textAlign:'center', padding:'80px 20px', color:'var(--text-muted)' }}>
      <ShieldAlert size={56} style={{ color: 'var(--danger)', marginBottom: 16 }} />
      <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)' }}>ไม่มีสิทธิ์เข้าถึงส่วนผู้ดูแลระบบ</div>
      <div style={{ fontSize: 13, marginTop: 4 }}>ส่วนนี้อนุญาตเฉพาะผู้ดูแลระบบ (Admin) หรือประธานสภาฯ เท่านั้น</div>
    </div>
  );

  const openAdd = () => { if (!isAdmin) return; setEditUser(null); setForm(initForm); setModal(true); };
  
  const openEdit = async u => {
    if (!isAdmin) return;
    setEditUser(u);
    setForm({ name:u.name, nickname:u.nickname, studentId:u.studentId, phone:u.phone||'', password:'', role:u.role, deptId:u.deptId||'', position:u.position, profileImage: u.profileImage || '', banned: u.banned || false });
    setModal(true);
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!isAdmin) return;
    if (!form.name.trim()) {
      alert('กรุณากรอกชื่อ-นามสกุล');
      return;
    }

    setSubmitting(true);
    const deptId = form.deptId ? parseInt(form.deptId) : null;
    try {
      setDbError('');
      const hasImage = form.profileImage && (form.profileImage.startsWith('data:image/') || form.profileImage.length > 50);
      const row = {
        id: editUser ? editUser.id : (window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8); return v.toString(16); })),
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        student_id: form.studentId.trim(),
        phone: form.phone ? form.phone.trim() : null,
        dept_id: deptId,
        role: form.role,
        position: form.position ? form.position.trim() : '',
        avatar: hasImage ? form.profileImage : (editUser?.profileImage ? editUser.profileImage : (form.nickname?.substring(0, 1) || form.name?.charAt(0) || 'U')),
        avatar_color: editUser?.avatarColor || AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
        banned: form.banned || false,
      };
      const { error } = await supabase.functions.invoke('admin-users', {
        body: { action: 'save', user: row, password: form.password, isNew: !editUser },
      });
      if (error) throw error;

      setModal(false);
      await loadUsers();
      alert(editUser ? 'แก้ไขข้อมูลผู้ใช้สำเร็จ!' : 'เพิ่มสมาชิกใหม่สำเร็จ!');
    } catch (e) {
      setDbError(e?.message || 'บันทึกไม่สำเร็จ');
      alert('เกิดข้อผิดพลาด: ' + (e?.message || 'บันทึกไม่สำเร็จ'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (u) => {
    if (!isAdmin) return;
    if (!confirm(`ยืนยันปิดใช้งานสมาชิก "${u.name} (${u.nickname})" ออกจากระบบหรือไม่?\n\nสมาชิกจะเข้าสู่ระบบไม่ได้ โดยเก็บประวัติการเงิน การเช็คชื่อ และรายงานเวรทั้งหมดไว้`)) return;
    try {
      const { error } = await supabase.functions.invoke('admin-users', {
        body: { action: 'archive', userId: u.id },
      });
      if (error) throw error;
      alert('ปิดใช้งานสมาชิกแล้ว ประวัติทั้งหมดถูกเก็บไว้');
      loadUsers();
    } catch (err) {
      alert('ปิดใช้งานไม่สำเร็จ: ' + err.message);
    }
  };

  const handleCleanupOrphanedData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'list' } });
      if (error) throw error;
      const members = data?.users || [];
      const validIds = new Set((members || []).map(member => String(member.id)));
      const fines = await supabaseSelect('discipline_fines', '?select=id,user_id');
      const attendance = await supabaseSelect('student_attendance', '?select=id,user_id');
      const fees = await supabaseSelect('finance_fees', '?select=id,payments');
      const orphanFines = (fines || []).filter(item => !validIds.has(String(item.user_id)));
      const orphanAttendance = (attendance || []).filter(item => !validIds.has(String(item.user_id)));
      const orphanPayments = (fees || []).reduce((count, fee) => count + Object.keys(fee.payments || {}).filter(id => !validIds.has(id)).length, 0);
      alert(`ตรวจพบประวัติที่ไม่มีสมาชิกอ้างอิง: ค่าปรับ ${orphanFines.length} รายการ, เช็คชื่อ ${orphanAttendance.length} รายการ, การชำระ ${orphanPayments} รายการ\nเก็บประวัติทั้งหมดไว้ ไม่มีการลบข้อมูล`);
    } catch (error) { alert('ตรวจสอบประวัติไม่สำเร็จ: ' + error.message); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ paddingBottom: 40 }}>
      {/* ── ADMIN NAV TABS ── */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18, overflowX: 'auto', paddingBottom: 4 }}>
        <Link to="/admin" className="badge badge-purple" style={{ padding: '7px 14px', fontSize: 12.5, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <Shield size={14} /> จัดการผู้ใช้งาน
        </Link>
        <Link to="/admin-announcements" className="badge badge-gray" style={{ padding: '7px 14px', fontSize: 12.5, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Megaphone size={14} /> จัดการประกาศหน้าเว็บ
        </Link>
        <Link to="/admin-videos" className="badge badge-gray" style={{ padding: '7px 14px', fontSize: 12.5, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Camera size={14} /> จัดการวิดีโอกิจกรรม
        </Link>
        <Link to="/admin-policies" className="badge badge-gray" style={{ padding: '7px 14px', fontSize: 12.5, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Target size={14} /> จัดการนโยบายสภาฯ
        </Link>
      </div>

      {/* ── PAGE HEADER ── */}
      <PageHeader
        icon={Shield}
        eyebrow="SWSC ADMIN CONTROL"
        title="จัดการสมาชิก สิทธิ์ & พิกัดโรงเรียน"
        subtitle="บริหารจัดการข้อมูลสมาชิก กำหนดบทบาทสิทธิ์ (Role) และตั้งค่าพิกัด GPS สำหรับเช็คชื่อ"
        actions={
          adminTab === 'users' && isAdmin && (
            <>
              <button
                onClick={handleCleanupOrphanedData}
                className="btn btn-warning"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                title="ตรวจประวัติโดยไม่ลบข้อมูล"
              >
                <Trash2 size={16} />
                <span>ตรวจประวัติที่ไม่มีสมาชิก</span>
              </button>
              <button
                onClick={openAdd}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#eab308', color: '#1e1033', border: 'none' }}
              >
                <Plus size={18} />
                <span>เพิ่มสมาชิกใหม่</span>
              </button>
            </>
          )
        }
      />

      <TabBar
        tabs={[
          { id: 'users', label: 'รายชื่อสมาชิก & สิทธิ์', icon: Users, badge: stats.total },
          { id: 'gps', label: 'พิกัด GPS & รัศมีโรงเรียน', icon: MapPin },
        ]}
        active={adminTab}
        onChange={(id) => {
          setSearchParams(id === 'gps' ? { tab: 'gps' } : {}, { replace: true });
        }}
      />

      {adminTab === 'gps' && <AdminGpsSettings />}

      {adminTab === 'users' && (
      <>

      {dbError && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '14px 18px', borderRadius: 'var(--radius-lg)', marginBottom: 20, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={18} /> {dbError}
        </div>
      )}

      {/* ── STATS CARDS ── */}
      <div className="stats-row" style={{ marginBottom: 24 }}>
        <div className="stat-box">
          <div className="stat-icon-box" style={{ background: '#f3e8ff', color: 'var(--primary)' }}>
            <Users size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-label">สมาชิกทั้งหมด</div>
          </div>
        </div>

        <div className="stat-box">
          <div className="stat-icon-box" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
            <Shield size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.adminCount}</div>
            <div className="stat-label">ผู้ดูแลระบบ (Admin)</div>
          </div>
        </div>

        <div className="stat-box">
          <div className="stat-icon-box" style={{ background: '#fef3c7', color: '#b45309' }}>
            <Award size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.leadershipCount}</div>
            <div className="stat-label">ประธาน & หัวหน้าฝ่าย</div>
          </div>
        </div>

        <div className="stat-box">
          <div className="stat-icon-box" style={{ background: '#fef2f2', color: '#ef4444' }}>
            <ShieldAlert size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.bannedCount}</div>
            <div className="stat-label">บัญชีถูกระงับ</div>
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT CARD ── */}
      <div className="card">
        {/* Controls Header */}
        <div className="card-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 14, padding: '18px 24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="card-title" style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={18} color="var(--primary)" /> รายชื่อผู้ใช้งานในระบบ
              </span>
              <span className="badge badge-purple">{filteredUsers.length} คน</span>
            </div>

            {/* Search Bar */}
            <div style={{ position: 'relative', width: 280 }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-light)' }} />
              <input
                type="text"
                className="input-field"
                placeholder="ค้นหาชื่อ, ชื่อเล่น, รหัสนักเรียน..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 36, fontSize: 13, height: 38 }}
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-light)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Role Filter Tabs */}
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
            <button
              onClick={() => setFilterRole('all')}
              className={`badge ${filterRole === 'all' ? 'badge-purple' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              ทั้งหมด ({users.length})
            </button>
            <button
              onClick={() => setFilterRole(ROLES.ADMIN)}
              className={`badge ${filterRole === ROLES.ADMIN ? 'badge-purple' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              ผู้ดูแลระบบ ({stats.adminCount})
            </button>
            <button
              onClick={() => setFilterRole(ROLES.PRESIDENT)}
              className={`badge ${filterRole === ROLES.PRESIDENT ? 'badge-purple' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              ประธานสภาฯ ({users.filter(u => u.role === ROLES.PRESIDENT).length})
            </button>
            <button
              onClick={() => setFilterRole(ROLES.DEPT_HEAD)}
              className={`badge ${filterRole === ROLES.DEPT_HEAD ? 'badge-yellow' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              หัวหน้าฝ่าย ({users.filter(u => u.role === ROLES.DEPT_HEAD).length})
            </button>
            <button
              onClick={() => setFilterRole(ROLES.MEMBER)}
              className={`badge ${filterRole === ROLES.MEMBER ? 'badge-green' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              สมาชิก ({users.filter(u => u.role === ROLES.MEMBER).length})
            </button>
            <button
              onClick={() => setFilterRole('banned')}
              className={`badge ${filterRole === 'banned' ? 'badge-red' : 'badge-gray'}`}
              style={{ cursor: 'pointer', padding: '6px 14px', fontSize: 12.5, transition: 'var(--transition)' }}
            >
              บัญชีถูกระงับ ({stats.bannedCount})
            </button>
          </div>
        </div>

        {/* Users Table */}
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
              <RefreshCw size={28} style={{ animation: 'spin 1s linear infinite', marginBottom: 12, color: 'var(--primary)' }} />
              <div style={{ fontWeight: 600 }}>กำลังโหลดข้อมูลผู้ใช้งาน...</div>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
              <UserX size={44} style={{ color: 'var(--text-light)', marginBottom: 12 }} />
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>ไม่พบข้อมูลสมาชิก</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>ลองค้นหาด้วยคำค้นอื่น หรือสลับแถบตัวกรองสิทธิ์</div>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="simple-table">
                <thead>
                  <tr>
                    <th>ผู้ใช้งาน / ชื่อ-นามสกุล</th>
                    <th>รหัสนักเรียน / เบอร์โทร</th>
                    <th>ฝ่าย / ตำแหน่ง</th>
                    <th>สิทธิ์ในระบบ (Role)</th>
                    <th>สถานะ</th>
                    {isAdmin && <th style={{ textAlign: 'right' }}>จัดการ</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const dept = DEPARTMENTS.find(d => d.id === u.deptId);
                    const deptBg = DEPT_COLORS[u.deptId] || '#f1f5f9';
                    const deptTxt = DEPT_TEXT[u.deptId] || '#475569';
                    const isSelf = user?.id === u.id;

                    return (
                      <tr key={u.id} style={{ opacity: u.banned ? 0.65 : 1 }}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{
                              width: 40, height: 40, borderRadius: '50%',
                              background: u.avatarColor || 'var(--primary)',
                              color: '#fff', fontWeight: 800, fontSize: 15,
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              flexShrink: 0, boxShadow: 'var(--shadow-sm)', overflow: 'hidden',
                            }}>
                              {u.profileImage ? (
                                <img src={u.profileImage} alt={u.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : u.avatar}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                                {u.name}
                                {u.nickname && <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 13 }}>({u.nickname})</span>}
                                {isSelf && <span className="badge badge-purple" style={{ fontSize: 10.5, padding: '1px 6px' }}>คุณ</span>}
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-light)' }}>
                                ID: {u.id.slice(0, 8)}...
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: 13 }}>
                            {u.studentId || '-'}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {u.phone || '-'}
                          </div>
                        </td>

                        <td>
                          {dept ? (
                            <span style={{
                              background: deptBg, color: deptTxt,
                              padding: '3px 10px', borderRadius: 99,
                              fontSize: 11.5, fontWeight: 700, display: 'inline-block'
                            }}>
                              {dept.name}
                            </span>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-light)' }}>-</span>
                          )}
                          {u.position && (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, fontWeight: 500 }}>
                              {u.position}
                            </div>
                          )}
                        </td>

                        <td>
                          <span className={`badge ${ROLE_BADGE[u.role] || 'badge-gray'}`}>
                            {ROLE_LABELS[u.role] || u.role}
                          </span>
                        </td>

                        <td>
                          {u.banned ? (
                            <span className="badge badge-red" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Lock size={11} /> ถูกระงับ
                            </span>
                          ) : (
                            <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <CheckCircle2 size={11} /> ปกติ
                            </span>
                          )}
                        </td>

                        {isAdmin && (
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              onClick={() => openEdit(u)}
                              className="btn btn-warning btn-sm"
                              style={{ fontSize: 11.5, padding: '4px 8px' }}
                            >
                              <Edit2 size={12} /> แก้ไข
                            </button>
                            <button
                              onClick={() => handleDelete(u)}
                              className="btn btn-danger btn-sm"
                              style={{ fontSize: 11.5, padding: '4px 8px' }}
                              disabled={isSelf}
                            >
                              <UserX size={12} /> ปิดใช้งาน
                            </button>
                          </div>
                        </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── ADD / EDIT USER MODAL ── */}
      {isAdmin && modal && (
        <div className="modal-overlay">
          <div className="modal-box" style={{ maxWidth: 580 }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {editUser ? <Edit2 size={18} /> : <Plus size={18} />}
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
                    {editUser ? 'แก้ไขข้อมูลผู้ใช้งาน' : 'เพิ่มสมาชิกใหม่'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    กรอกข้อมูลสมาชิกและกำหนดบทบาทในระบบ
                  </div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label className="form-label">ชื่อ-นามสกุล <span style={{ color: 'var(--danger)' }}>*</span></label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="เช่น นายนพดล สุขใจ"
                    value={form.name}
                    onChange={e => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <label className="form-label">ชื่อเล่น</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="เช่น นพ"
                    value={form.nickname}
                    onChange={e => setForm({ ...form, nickname: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label className="form-label">รหัสนักเรียน</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="เช่น 12345"
                    value={form.studentId}
                    onChange={e => setForm({ ...form, studentId: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label">เบอร์โทรศัพท์</label>
                  <input
                    type="tel"
                    className="input-field"
                    placeholder="เช่น 0812345678"
                    value={form.phone}
                    onChange={e => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label className="form-label">สิทธิ์ในระบบ (Role) <span style={{ color: 'var(--danger)' }}>*</span></label>
                  <select
                    className="select-field"
                    value={form.role}
                    onChange={e => setForm({ ...form, role: e.target.value })}
                  >
                    <option value={ROLES.MEMBER}>สมาชิก (Member)</option>
                    <option value={ROLES.DEPT_HEAD}>หัวหน้าฝ่าย (Dept Head)</option>
                    <option value={ROLES.PRESIDENT}>ประธานสภาฯ (President)</option>
                    <option value={ROLES.ADMIN}>ผู้ดูแลระบบ (Admin)</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">ฝ่ายที่สังกัด</label>
                  <select
                    className="select-field"
                    value={form.deptId}
                    onChange={e => setForm({ ...form, deptId: e.target.value })}
                  >
                    <option value="">-- ไม่สังกัดฝ่าย --</option>
                    {DEPARTMENTS.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="form-label">ตำแหน่งเฉพาะ (ถ้ามี)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="เช่น กรรมการฝ่ายประชาสัมพันธ์, เลขานุการ"
                  value={form.position}
                  onChange={e => setForm({ ...form, position: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={15} /> รหัสผ่าน {editUser ? '(กรอกเฉพาะเมื่อต้องการเปลี่ยนรหัสผ่าน)' : <span style={{ color: 'var(--danger)' }}>*</span>}
                </label>
                <input
                  type="password"
                  className="input-field"
                  placeholder={editUser ? "ป้อนรหัสผ่านใหม่..." : "กำหนดรหัสผ่านเข้าใช้งาน..."}
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  required={!editUser}
                  minLength={8}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                <input
                  type="checkbox"
                  id="userBannedCheck"
                  checked={form.banned}
                  onChange={e => setForm({ ...form, banned: e.target.checked })}
                  style={{ width: 18, height: 18, cursor: 'pointer' }}
                />
                <label htmlFor="userBannedCheck" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--danger)', cursor: 'pointer' }}>
                  ระงับการใช้งานบัญชีนี้ (Banned Account)
                </label>
              </div>

              <div className="modal-footer" style={{ padding: 0, background: 'transparent', border: 'none', marginTop: 10 }}>
                <button type="button" onClick={() => setModal(false)} className="btn btn-gray" disabled={submitting}>
                  ยกเลิก
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <Save size={16} /> {submitting ? 'กำลังบันทึก...' : (editUser ? 'บันทึกการแก้ไข' : 'เพิ่มสมาชิกใหม่')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
