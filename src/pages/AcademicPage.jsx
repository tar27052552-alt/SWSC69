import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, FolderOpen, Plus, Trash2, ClipboardList } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, SectionCard, TabBar, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'projects', label: 'โครงการวิชาการ', icon: BookOpen },
  { id: 'docs', label: 'คลังเอกสารวิชาการ', icon: FolderOpen },
];

export default function AcademicPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canManageDepartment(user, 3);

  const [tab, setTab] = useState('projects');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [projects, setProjects] = useState([]);
  const [docs, setDocs] = useState([]);

  const [projModal, setProjModal] = useState(false);
  const [projForm, setProjForm] = useState({ title: '', category: 'กิจกรรมวิชาการ', owner: '', budget: '0', due_date: getThaiTodayStr(), description: '' });
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState({ title: '', type: 'โครงร่างโครงการ', date: getThaiTodayStr() });

  const loadData = useCallback(async () => {
    try {
      const [pRes, dRes] = await Promise.all([
        supabase.from('academic_projects').select('*').order('created_at', { ascending: false }),
        supabase.from('academic_docs').select('*').order('created_at', { ascending: false }),
      ]);
      setProjects(pRes.data || []);
      setDocs(dRes.data || []);
    } catch {
      // ignore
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

  const addProject = async (e) => {
    e.preventDefault();
    if (!canManage || !projForm.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('academic_projects').insert({
        title: projForm.title.trim(),
        category: projForm.category,
        owner: projForm.owner.trim() || user.nickname || user.name,
        budget: Number(projForm.budget || 0),
        due_date: projForm.due_date || '',
        description: projForm.description.trim(),
        status: 'in_progress',
      });
      if (error) throw error;
      setProjModal(false);
      setProjForm({ title: '', category: 'กิจกรรมวิชาการ', owner: '', budget: '0', due_date: getThaiTodayStr(), description: '' });
      setNotice({ tone: 'success', text: 'เพิ่มโครงการวิชาการเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const addDoc = async (e) => {
    e.preventDefault();
    if (!canManage || !docForm.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('academic_docs').insert({
        title: docForm.title.trim(),
        type: docForm.type,
        date: docForm.date,
        uploaded_by: user.nickname || user.name,
      });
      if (error) throw error;
      setDocModal(false);
      setDocForm({ title: '', type: 'โครงร่างโครงการ', date: getThaiTodayStr() });
      setNotice({ tone: 'success', text: 'บันทึกเอกสารวิชาการเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updateProjectStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('academic_projects').update({ status }).eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const removeRow = async (table, id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบรายการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายวิชาการ..." />;

  return (
    <div style={{ maxWidth: 1060, margin: '0 auto' }}>
      <PageHeader
        icon={BookOpen}
        eyebrow="ACADEMIC DEPARTMENT"
        title="ฝ่ายวิชาการ"
        subtitle="ติดตามโครงการวิชาการ คลังเอกสาร และระบบรับสมัครสภาฯ รุ่น 70"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/admin-recruitment')}>
              <ClipboardList size={14} /> ระบบรับสมัครรุ่น 70
            </button>
            {canManage && (
              <button type="button" className="btn btn-primary" onClick={() => (tab === 'projects' ? setProjModal(true) : setDocModal(true))}>
                <Plus size={14} /> {tab === 'projects' ? 'เพิ่มโครงการ' : 'เพิ่มเอกสาร'}
              </button>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}
      <TabBar tabs={TABS} active={tab} onChange={setTab} />

      <div style={{ marginTop: 16 }}>
        {tab === 'projects' && (
          <SectionCard title="โครงการฝ่ายวิชาการ">
            {projects.length === 0 ? (
              <EmptyState icon={BookOpen} title="ยังไม่มีโครงการวิชาการ" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {projects.map((p) => (
                  <div key={p.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14.5 }}>{p.title}</strong>
                        <StatusBadge tone={p.status === 'done' ? 'emerald' : 'purple'}>{p.status === 'done' ? 'เสร็จสิ้น' : 'กำลังดำเนินการ'}</StatusBadge>
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        ผู้รับผิดชอบ: {p.owner || '-'} • งบ: {Number(p.budget || 0).toLocaleString()} ฿ • กำหนดส่ง: {p.due_date || '-'}
                      </div>
                      {p.description && <p style={{ fontSize: 13, margin: '6px 0 0', color: '#3f3f46' }}>{p.description}</p>}
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          aria-label={`สถานะโครงการ ${p.title || ''}`}
                          disabled={busy}
                          value={p.status === 'done' ? 'done' : 'in_progress'}
                          onChange={(e) => updateProjectStatus(p.id, e.target.value)}
                          style={{
                            width: 'auto',
                            minWidth: 140,
                            padding: '5px 32px 5px 10px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            backgroundColor: p.status === 'done' ? '#f0fdf4' : '#faf5ff',
                            borderColor: p.status === 'done' ? '#86efac' : '#d8b4fe',
                            color: p.status === 'done' ? '#15803d' : '#6b21a8',
                          }}
                        >
                          <option value="in_progress">กำลังดำเนินการ</option>
                          <option value="done">เสร็จสิ้น</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('academic_projects', p.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'docs' && (
          <SectionCard title="คลังเอกสารวิชาการ">
            {docs.length === 0 ? (
              <EmptyState icon={FolderOpen} title="ยังไม่มีเอกสารวิชาการ" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {docs.map((d) => (
                  <div key={d.id} style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>{d.title}</strong>
                      <div style={{ fontSize: 12, color: '#71717a' }}>{d.date} • โดย {d.uploaded_by || '-'}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StatusBadge tone="purple">{d.type || 'เอกสาร'}</StatusBadge>
                      {canManage && (
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('academic_docs', d.id)}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}
      </div>

      <Modal open={projModal} onClose={() => setProjModal(false)} title="เพิ่มโครงการวิชาการ" width={500}>
        <form onSubmit={addProject} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่อโครงการ" required><input className="input" value={projForm.title} onChange={(e) => setProjForm((p) => ({ ...p, title: e.target.value }))} required /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="ผู้รับผิดชอบ"><input className="input" value={projForm.owner} onChange={(e) => setProjForm((p) => ({ ...p, owner: e.target.value }))} /></Field>
            <Field label="งบประมาณ (บาท)"><input className="input" type="number" min="0" value={projForm.budget} onChange={(e) => setProjForm((p) => ({ ...p, budget: e.target.value }))} /></Field>
          </div>
          <Field label="กำหนดส่ง"><input className="input" type="date" value={projForm.due_date} onChange={(e) => setProjForm((p) => ({ ...p, due_date: e.target.value }))} /></Field>
          <Field label="รายละเอียด"><textarea className="input" rows={3} value={projForm.description} onChange={(e) => setProjForm((p) => ({ ...p, description: e.target.value }))} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setProjModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>

      <Modal open={docModal} onClose={() => setDocModal(false)} title="เพิ่มเอกสารวิชาการ" width={440}>
        <form onSubmit={addDoc} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่อเอกสาร" required><input className="input" value={docForm.title} onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))} required /></Field>
          <Field label="ประเภท"><input className="input" value={docForm.type} onChange={(e) => setDocForm((p) => ({ ...p, type: e.target.value }))} /></Field>
          <Field label="วันที่"><input className="input" type="date" value={docForm.date} onChange={(e) => setDocForm((p) => ({ ...p, date: e.target.value }))} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setDocModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
