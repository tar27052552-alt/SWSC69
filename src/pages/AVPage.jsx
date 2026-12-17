import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Plus, Trash2, CheckCircle2, Clock, Send, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, StatGrid, StatCard, SectionCard, StatusBadge,
  Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const STATUS_META = {
  pending: { label: 'รอดำเนินการ', tone: 'amber' },
  in_progress: { label: 'กำลังทำ', tone: 'purple' },
  review: { label: 'รอตรวจ', tone: 'gold' },
  done: { label: 'เสร็จสิ้น', tone: 'emerald' },
};

export default function AVPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canManageDepartment(user, 9);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [avMembers, setAvMembers] = useState([]);
  const [filter, setFilter] = useState('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    type: 'กราฟิก/โปสเตอร์',
    platform: 'Instagram / Facebook',
    priority: 'normal',
    assignee: '',
    due_date: getThaiTodayStr(),
    note: '',
  });

  const loadData = useCallback(async () => {
    try {
      const [tasksRes, usersRes] = await Promise.all([
        supabase.from('av_tasks').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('users').select('nickname, dept_id').eq('dept_id', 9),
      ]);
      setTasks(tasksRes.data || []);
      setAvMembers((usersRes.data || []).filter((u) => u.nickname).map((u) => u.nickname));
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

  const addTask = async (e) => {
    e.preventDefault();
    if (!canManage || !form.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('av_tasks').insert({
        title: form.title.trim(),
        type: form.type,
        platform: form.platform,
        priority: form.priority,
        assignee: form.assignee || '',
        due_date: form.due_date || '',
        note: form.note.trim(),
        status: 'pending',
      });
      if (error) throw error;
      sendDiscordEmbedViaGAS(
        `🎬 งานสื่อใหม่ (AV) — ${form.title.trim()}`,
        `ประเภท: ${form.type} | ผู้รับผิดชอบ: **${form.assignee || 'ยังไม่ระบุ'}** | กำหนดส่ง: ${form.due_date || '-'}`,
        10181046,
        [],
        null,
        'av',
      );
      setModalOpen(false);
      setForm({ title: '', type: 'กราฟิก/โปสเตอร์', platform: 'Instagram / Facebook', priority: 'normal', assignee: '', due_date: getThaiTodayStr(), note: '' });
      setNotice({ tone: 'success', text: 'เพิ่มงานสื่อ AV เรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updateTask = async (id, patch) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('av_tasks').update(patch).eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const deleteTask = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('av_tasks').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบงานไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดบอร์ดงานฝ่ายโสตทัศนศึกษา..." />;

  const activeCount = tasks.filter((t) => t.status !== 'done').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const filtered = tasks.filter((t) => (filter === 'active' ? t.status !== 'done' : filter === 'done' ? t.status === 'done' : true));

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <PageHeader
        icon={Camera}
        eyebrow="AUDIO VISUAL DEPARTMENT"
        title="ฝ่ายโสตทัศนศึกษา (AV)"
        subtitle="บอร์ดสั่งงานสื่อ กราฟิก ถ่ายภาพ ตัดต่อวิดีโอ และมอบหมายผู้รับผิดชอบ"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/requests?tab=pr')}>
              <Send size={14} /> ส่งข่าวประชาสัมพันธ์
            </button>
            {canManage && (
              <>
                <button type="button" className="btn btn-outline" onClick={() => navigate('/admin-videos')}>
                  <ExternalLink size={14} /> จัดการวิดีโอหน้าเว็บ
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
                  <Plus size={14} /> เพิ่มงาน AV
                </button>
              </>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <StatGrid columns={3}>
        <StatCard icon={Clock} label="งานที่กำลังดำเนินการ" value={activeCount} tone={activeCount ? 'gold' : 'purple'} />
        <StatCard icon={CheckCircle2} label="งานที่เสร็จสิ้นแล้ว" value={doneCount} tone="emerald" />
        <StatCard icon={Camera} label="งานทั้งหมด" value={tasks.length} tone="purple" />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <SectionCard
          title="รายการงานสื่อ AV"
          actions={
            <select className="input" style={{ width: 160 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="active">กำลังทำ / รอทำ ({activeCount})</option>
              <option value="done">เสร็จสิ้น ({doneCount})</option>
              <option value="all">ทั้งหมด ({tasks.length})</option>
            </select>
          }
        >
          {filtered.length === 0 ? (
            <EmptyState icon={Camera} title="ไม่มีงานสื่อในหมวดนี้" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.map((t) => {
                const st = STATUS_META[t.status] || STATUS_META.pending;
                return (
                  <div key={t.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 230 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14.5, color: '#1e0a2e' }}>{t.title}</strong>
                        <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                        {t.priority === 'urgent' && <StatusBadge tone="rose">ด่วนมาก</StatusBadge>}
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        {t.type || '-'} • {t.platform || '-'} • ผู้รับผิดชอบ: <strong>{t.assignee || 'ยังไม่ระบุ'}</strong> • ส่ง: {t.due_date || '-'}
                      </div>
                      {t.note && <p style={{ fontSize: 13, color: '#3f3f46', margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{t.note}</p>}
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          className="input"
                          style={{ width: 125, padding: '5px 8px', fontSize: 12 }}
                          value={t.assignee || ''}
                          onChange={(e) => updateTask(t.id, { assignee: e.target.value || '' })}
                        >
                          <option value="">เลือกผู้ทำ</option>
                          {avMembers.map((nick) => <option key={nick} value={nick}>{nick}</option>)}
                        </select>
                        <select
                          className="input"
                          style={{ width: 125, padding: '5px 8px', fontSize: 12 }}
                          value={t.status || 'pending'}
                          onChange={(e) => updateTask(t.id, { status: e.target.value })}
                        >
                          <option value="pending">รอดำเนินการ</option>
                          <option value="in_progress">กำลังทำ</option>
                          <option value="review">รอตรวจ</option>
                          <option value="done">เสร็จสิ้น</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => deleteTask(t.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="เพิ่มงานสื่อ AV ใหม่" width={520}>
        <form onSubmit={addTask} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่องาน" required>
            <input className="input" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="ประเภทงาน">
              <select className="input" value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}>
                <option value="กราฟิก/โปสเตอร์">กราฟิก/โปสเตอร์</option>
                <option value="ถ่ายภาพ">ถ่ายภาพ</option>
                <option value="วิดีโอ/ตัดต่อ">วิดีโอ/ตัดต่อ</option>
                <option value="เครื่องเสียง">เครื่องเสียง</option>
              </select>
            </Field>
            <Field label="ผู้รับผิดชอบ">
              <select className="input" value={form.assignee} onChange={(e) => setForm((p) => ({ ...p, assignee: e.target.value }))}>
                <option value="">-- ยังไม่ระบุ --</option>
                {avMembers.map((nick) => <option key={nick} value={nick}>{nick}</option>)}
              </select>
            </Field>
            <Field label="ความเร่งด่วน">
              <select className="input" value={form.priority} onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}>
                <option value="normal">ปกติ</option>
                <option value="high">ด่วน</option>
                <option value="urgent">ด่วนมาก</option>
              </select>
            </Field>
            <Field label="กำหนดส่ง">
              <input className="input" type="date" value={form.due_date} onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))} />
            </Field>
          </div>
          <Field label="รายละเอียด / บรีฟ">
            <textarea className="input" rows={3} value={form.note} onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))} />
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'เพิ่มงาน'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
