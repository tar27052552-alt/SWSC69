import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, FileText, Plus, Trash2, CheckCircle2, ExternalLink, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, StatGrid, StatCard, SectionCard, TabBar, StatusBadge,
  Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'news', label: 'คิวข่าวประชาสัมพันธ์', icon: Megaphone },
  { id: 'captions', label: 'คิวเขียนแคปชัน (IG/FB)', icon: FileText },
];

export default function PRPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canManageDepartment(user, 5);

  const [tab, setTab] = useState('news');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [newsList, setNewsList] = useState([]);
  const [captions, setCaptions] = useState([]);
  const [captionModalOpen, setCaptionModalOpen] = useState(false);
  const [captionForm, setCaptionForm] = useState({ title: '', type: 'โพสต์ภาพ', platform: 'Instagram / Facebook', due_date: getThaiTodayStr(), caption: '', song: '' });

  const loadData = useCallback(async () => {
    try {
      const [newsRes, capRes] = await Promise.all([
        supabase.from('pr_news').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('pr_caption_queue').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      setNewsList(newsRes.data || []);
      setCaptions(capRes.data || []);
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

  const updateNewsStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('pr_news').update({ status }).eq('id', id);
      if (error) throw error;
      setNotice({ tone: 'success', text: 'อัปเดตสถานะข่าวเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const deleteNews = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('pr_news').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const addCaption = async (e) => {
    e.preventDefault();
    if (!canManage || !captionForm.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('pr_caption_queue').insert({
        title: captionForm.title.trim(),
        type: captionForm.type,
        platform: captionForm.platform,
        due_date: captionForm.due_date || '',
        caption: captionForm.caption.trim(),
        song: captionForm.song.trim(),
        status: 'pending',
      });
      if (error) throw error;
      setCaptionModalOpen(false);
      setCaptionForm({ title: '', type: 'โพสต์ภาพ', platform: 'Instagram / Facebook', due_date: getThaiTodayStr(), caption: '', song: '' });
      setNotice({ tone: 'success', text: 'เพิ่มคิวแคปชันเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updateCaptionStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('pr_caption_queue').update({ status }).eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const deleteCaption = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('pr_caption_queue').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบแคปชันไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายประชาสัมพันธ์..." />;

  const pendingNews = newsList.filter((n) => n.status === 'pending').length;
  const pendingCaps = captions.filter((c) => c.status !== 'done').length;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <PageHeader
        icon={Megaphone}
        eyebrow="PUBLIC RELATIONS"
        title="ฝ่ายประชาสัมพันธ์ (PR)"
        subtitle="จัดการคิวข่าวที่สมาชิกส่งมา คิวเขียนแคปชัน และประกาศหน้าเว็บหลัก"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/requests?tab=pr')}>
              <Send size={14} /> ส่งข่าวประชาสัมพันธ์
            </button>
            {canManage && (
              <>
                <button type="button" className="btn btn-outline" onClick={() => navigate('/admin-announcements')}>
                  <ExternalLink size={14} /> ประกาศหน้าเว็บ
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setCaptionModalOpen(true)}>
                  <Plus size={14} /> เพิ่มคิวแคปชัน
                </button>
              </>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <StatGrid columns={3}>
        <StatCard icon={Megaphone} label="ข่าวรอตรวจสอบ" value={pendingNews} tone={pendingNews ? 'gold' : 'purple'} />
        <StatCard icon={CheckCircle2} label="ข่าวทั้งหมดในระบบ" value={newsList.length} tone="emerald" />
        <StatCard icon={FileText} label="แคปชันรอโพสต์" value={pendingCaps} tone="purple" />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <TabBar
          tabs={TABS.map((t) => ({ ...t, badge: t.id === 'news' ? pendingNews : pendingCaps }))}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div style={{ marginTop: 16 }}>
        {tab === 'news' && (
          <SectionCard title="รายการข่าวที่สมาชิกส่งเข้ามา">
            {newsList.length === 0 ? (
              <EmptyState icon={Megaphone} title="ยังไม่มีข่าวประชาสัมพันธ์" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {newsList.map((n) => (
                  <div key={n.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14.5, color: '#1e0a2e' }}>{n.headline || '(ไม่มีหัวข้อ)'}</strong>
                        <StatusBadge tone={n.status === 'published' || n.status === 'approved' ? 'emerald' : 'amber'}>
                          {n.status === 'published' ? 'เผยแพร่แล้ว' : n.status === 'approved' ? 'รับเรื่องแล้ว' : 'รอตรวจ'}
                        </StatusBadge>
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        ผู้ส่ง: {n.submitter || '-'} • หมวด: {n.category || '-'} • วันที่เผยแพร่: {n.for_date || '-'}
                      </div>
                      {n.detail && <p style={{ fontSize: 13, color: '#3f3f46', margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{n.detail}</p>}
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          aria-label={`สถานะข่าว ${n.headline || ''}`}
                          disabled={busy}
                          value={n.status || 'pending'}
                          onChange={(e) => updateNewsStatus(n.id, e.target.value)}
                          style={{
                            width: 'auto',
                            minWidth: 132,
                            padding: '5px 32px 5px 10px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            backgroundColor: n.status === 'published' ? '#f0fdf4' : n.status === 'approved' ? '#faf5ff' : '#fffbeb',
                            borderColor: n.status === 'published' ? '#86efac' : n.status === 'approved' ? '#d8b4fe' : '#fcd34d',
                            color: n.status === 'published' ? '#15803d' : n.status === 'approved' ? '#6b21a8' : '#b45309',
                          }}
                        >
                          <option value="pending">รอตรวจ</option>
                          <option value="approved">รับเรื่องแล้ว</option>
                          <option value="published">เผยแพร่แล้ว</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => deleteNews(n.id)}><Trash2 size={13} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'captions' && (
          <SectionCard title="คิวเขียนแคปชัน & เพลงประกอบ (IG / FB)">
            {captions.length === 0 ? (
              <EmptyState icon={FileText} title="ยังไม่มีคิวแคปชัน" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {captions.map((c) => (
                  <div key={c.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14.5 }}>{c.title}</strong>
                        <StatusBadge tone={c.status === 'done' ? 'emerald' : 'amber'}>{c.status === 'done' ? 'โพสต์แล้ว' : 'รอโพสต์'}</StatusBadge>
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        {c.type || '-'} • {c.platform || '-'} • กำหนดโพสต์ {c.due_date || '-'}{c.song ? ` • เพลง: ${c.song}` : ''}
                      </div>
                      {c.caption && <p style={{ fontSize: 13, color: '#3f3f46', margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{c.caption}</p>}
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          aria-label={`สถานะแคปชัน ${c.title || ''}`}
                          disabled={busy}
                          value={c.status === 'done' ? 'done' : 'pending'}
                          onChange={(e) => updateCaptionStatus(c.id, e.target.value)}
                          style={{
                            width: 'auto',
                            minWidth: 124,
                            padding: '5px 32px 5px 10px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            backgroundColor: c.status === 'done' ? '#f0fdf4' : '#fffbeb',
                            borderColor: c.status === 'done' ? '#86efac' : '#fcd34d',
                            color: c.status === 'done' ? '#15803d' : '#b45309',
                          }}
                        >
                          <option value="pending">รอโพสต์</option>
                          <option value="done">โพสต์แล้ว</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => deleteCaption(c.id)}><Trash2 size={13} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}
      </div>

      <Modal open={captionModalOpen} onClose={() => setCaptionModalOpen(false)} title="เพิ่มคิวแคปชันใหม่" width={520}>
        <form onSubmit={addCaption} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อโพสต์ / กิจกรรม" required>
            <input className="input" value={captionForm.title} onChange={(e) => setCaptionForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="แพลตฟอร์ม">
              <input className="input" value={captionForm.platform} onChange={(e) => setCaptionForm((p) => ({ ...p, platform: e.target.value }))} />
            </Field>
            <Field label="กำหนดโพสต์">
              <input className="input" type="date" value={captionForm.due_date} onChange={(e) => setCaptionForm((p) => ({ ...p, due_date: e.target.value }))} />
            </Field>
          </div>
          <Field label="เพลงประกอบ (ถ้ามี)">
            <input className="input" value={captionForm.song} onChange={(e) => setCaptionForm((p) => ({ ...p, song: e.target.value }))} />
          </Field>
          <Field label="เนื้อหาแคปชัน">
            <textarea className="input" rows={4} value={captionForm.caption} onChange={(e) => setCaptionForm((p) => ({ ...p, caption: e.target.value }))} />
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setCaptionModalOpen(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'เพิ่มคิว'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
