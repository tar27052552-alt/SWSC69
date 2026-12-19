import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera, Plus, Trash2, CheckCircle2, Clock, Send, ExternalLink,
  Newspaper, Upload, Edit2, Image as ImageIcon, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { uploadFileToDrive, transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, StatGrid, StatCard, SectionCard, TabBar, StatusBadge,
  Modal, ConfirmDialog, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'web_news', label: 'ข่าวประชาสัมพันธ์หน้าเว็บ', icon: Newspaper },
  { id: 'tasks', label: 'บอร์ดงานสื่อ AV', icon: Camera },
];

const NEWS_CATEGORIES = ['ข่าวโรงเรียน', 'กิจกรรม', 'ผลงาน', 'ประชาสัมพันธ์', 'วิชาการ', 'กีฬา'];

const STATUS_META = {
  pending: { label: 'รอดำเนินการ', tone: 'amber' },
  backlog: { label: 'รอดำเนินการ', tone: 'amber' },
  in_progress: { label: 'กำลังทำ', tone: 'purple' },
  review: { label: 'รอตรวจ', tone: 'gold' },
  done: { label: 'เสร็จสิ้น', tone: 'emerald' },
};

function compressImageToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const maxSide = 1200;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width > height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
    };
    reader.onerror = reject;
  });
}

const emptyNewsForm = () => ({
  headline: '',
  category: 'ข่าวโรงเรียน',
  forDate: getThaiTodayStr(),
  detail: '',
  imagePreview: null,
  imageFile: null,
  supportingImages: [],
});

export default function AVPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canManageDepartment(user, 9);

  const [tab, setTab] = useState('web_news');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  // AV Tasks state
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

  // Public Web News (web_news) state
  const [newsList, setNewsList] = useState([]);
  const [newsModalOpen, setNewsModalOpen] = useState(false);
  const [editingNewsId, setEditingNewsId] = useState(null);
  const [newsForm, setNewsForm] = useState(emptyNewsForm);
  const [deleteNewsTarget, setDeleteNewsTarget] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [tasksRes, usersRes, newsRes] = await Promise.all([
        supabase.from('av_tasks').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('users').select('nickname, dept_id').eq('dept_id', 9),
        supabase
          .from('web_news')
          .select('*')
          .not('category', 'in', '("ประกาศ","ประกาศ_ซ่อน")')
          .order('created_at', { ascending: false })
          .limit(80),
      ]);
      setTasks(tasksRes.data || []);
      setAvMembers((usersRes.data || []).filter((u) => u.nickname).map((u) => u.nickname));
      setNewsList(newsRes.data || []);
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

  // ── AV Tasks Handlers ──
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

  // ── Public Web News (web_news) Handlers ──
  const openCreateNews = () => {
    setEditingNewsId(null);
    setNewsForm(emptyNewsForm());
    setNewsModalOpen(true);
  };

  const openEditNews = (item) => {
    const dateVal = item.created_at
      ? new Date(item.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })
      : getThaiTodayStr();
    setEditingNewsId(item.id);
    setNewsForm({
      headline: item.headline || '',
      category: item.category || 'ข่าวโรงเรียน',
      forDate: dateVal,
      detail: item.detail || '',
      imagePreview: item.image_url || null,
      imageFile: null,
      supportingImages: (item.supporting_images || []).map((url) => ({ file: null, preview: url })),
    });
    setNewsModalOpen(true);
  };

  const handleSaveWebNews = async (e) => {
    e.preventDefault();
    if (!canManage || !newsForm.headline.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const subFolderName = newsForm.headline.trim() || 'ข่าวไม่มีหัวข้อ';
      let finalImageUrl = newsForm.imagePreview || '';
      if (finalImageUrl.startsWith('blob:')) finalImageUrl = '';

      if (newsForm.imageFile) {
        const base64 = await compressImageToBase64(newsForm.imageFile);
        const fileName = `news_${Date.now()}.jpg`;
        const uploadResult = await uploadFileToDrive(base64, fileName, 'pr', subFolderName);
        if (!uploadResult?.url) throw new Error('อัปโหลดรูปหน้าปกเข้า Google Drive ไม่สำเร็จ');
        finalImageUrl = uploadResult.url;
      }

      const finalSupportingImages = [];
      const batchId = Date.now();
      for (let i = 0; i < (newsForm.supportingImages || []).length; i++) {
        const img = newsForm.supportingImages[i];
        if (img.file) {
          const base64 = await compressImageToBase64(img.file);
          const fileName = `news_${batchId}_sub_${i + 1}.jpg`;
          const uploadResult = await uploadFileToDrive(base64, fileName, 'pr', subFolderName);
          if (!uploadResult?.url) throw new Error('อัปโหลดรูปภาพประกอบเข้า Google Drive ไม่สำเร็จ');
          finalSupportingImages.push(uploadResult.url);
        } else if (img.preview && !img.preview.startsWith('blob:')) {
          finalSupportingImages.push(img.preview);
        }
      }

      const dateStr = newsForm.forDate || getThaiTodayStr();
      const dt = new Date(`${dateStr}T09:00:00+07:00`);
      const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
      const dayName = THAI_DAYS[dt.getDay()];
      const thaiDateStr = `วัน${dayName}ที่ ${dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })}`;

      const newsData = {
        headline: newsForm.headline.trim(),
        detail: newsForm.detail.trim(),
        category: newsForm.category,
        for_day: dayName,
        for_date: thaiDateStr,
        image_url: finalImageUrl,
        supporting_images: finalSupportingImages,
        submitter: user?.name || user?.nickname || 'ฝ่ายโสตฯ',
        created_at: dt.toISOString(),
      };

      if (editingNewsId) {
        const { error } = await supabase.from('web_news').update(newsData).eq('id', editingNewsId);
        if (error) throw error;
        setNotice({ tone: 'success', text: 'แก้ไขข่าวประชาสัมพันธ์หน้าเว็บไซต์เรียบร้อยแล้ว' });
      } else {
        const { error } = await supabase.from('web_news').insert([newsData]);
        if (error) throw error;
        setNotice({ tone: 'success', text: 'อัปโหลดข่าวประชาสัมพันธ์ขึ้นหน้าเว็บไซต์เรียบร้อยแล้ว' });
      }

      setNewsModalOpen(false);
      setEditingNewsId(null);
      setNewsForm(emptyNewsForm());
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกข่าวประชาสัมพันธ์ไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteNews = async () => {
    if (!canManage || !deleteNewsTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.from('web_news').delete().eq('id', deleteNewsTarget.id);
      if (error) throw error;
      setDeleteNewsTarget(null);
      setNotice({ tone: 'success', text: 'ลบข่าวประชาสัมพันธ์หน้าเว็บไซต์แล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบข่าวไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายโสตทัศนศึกษา..." />;

  const activeCount = tasks.filter((t) => t.status !== 'done').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const filtered = tasks.filter((t) => (filter === 'active' ? t.status !== 'done' : filter === 'done' ? t.status === 'done' : true));

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        icon={Camera}
        eyebrow="AUDIO VISUAL DEPARTMENT"
        title="ฝ่ายโสตทัศนศึกษา (AV)"
        subtitle="อัปโหลดข่าวประชาสัมพันธ์ขึ้นหน้าเว็บไซต์หลัก และจัดการคิวงานสื่อ กราฟิก ถ่ายภาพ ตัดต่อวิดีโอ"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canManage && (
              <>
                <button type="button" className="btn btn-outline" onClick={() => navigate('/admin-videos')}>
                  <ExternalLink size={14} /> จัดการวิดีโอหน้าเว็บ
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setModalOpen(true)}>
                  <Plus size={14} /> เพิ่มงาน AV
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateNews}>
                  <Upload size={14} /> อัปโหลดข่าวขึ้นเว็บ
                </button>
              </>
            )}
            {!canManage && (
              <button type="button" className="btn btn-outline" onClick={() => navigate('/requests?tab=pr')}>
                <Send size={14} /> ส่งข่าวประชาสัมพันธ์
              </button>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <StatGrid columns={3}>
        <StatCard icon={Newspaper} label="ข่าวประชาสัมพันธ์หน้าเว็บ" value={newsList.length} sub="แสดงบน swscofficial.com" tone="purple" onClick={() => setTab('web_news')} />
        <StatCard icon={Clock} label="งานสื่อ AV ที่กำลังทำ" value={activeCount} tone={activeCount ? 'gold' : 'purple'} onClick={() => setTab('tasks')} />
        <StatCard icon={CheckCircle2} label="งานสื่อที่เสร็จสิ้นแล้ว" value={doneCount} tone="emerald" onClick={() => setTab('tasks')} />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <TabBar
          tabs={TABS.map((t) => ({
            ...t,
            badge: t.id === 'web_news' ? newsList.length : activeCount,
          }))}
          active={tab}
          onChange={setTab}
        />
      </div>

      {/* TAB 1: Public Website News (web_news) */}
      {tab === 'web_news' && (
        <SectionCard
          title="ข่าวประชาสัมพันธ์หน้าเว็บไซต์หลัก (swscofficial.com)"
          subtitle="อัปโหลดข่าวพร้อมรูปหน้าปกและรูปประกอบเพื่อให้แสดงบนหน้าแรกของเว็บไซต์สภานักเรียนทันที"
          actions={
            canManage ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreateNews}>
                <Plus size={14} /> เพิ่มข่าวใหม่ขึ้นเว็บ
              </button>
            ) : null
          }
        >
          {newsList.length === 0 ? (
            <EmptyState
              icon={Newspaper}
              title="ยังไม่มีข่าวประชาสัมพันธ์บนหน้าเว็บ"
              description="กดปุ่ม 'อัปโหลดข่าวขึ้นเว็บ' เพื่อเพิ่มข่าวและรูปภาพชุดแรก"
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {newsList.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    border: '1px solid #e9dff2',
                    background: '#fcfbff',
                    display: 'flex',
                    gap: 14,
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      width: 112,
                      height: 76,
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: '#f3e8ff',
                      border: '1px solid #e9dff2',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {item.image_url ? (
                      <img
                        src={transformGoogleDriveUrl(item.image_url)}
                        alt={item.headline}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <ImageIcon size={22} color="#9333ea" />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14.5, color: '#1e0a2e' }}>{item.headline}</strong>
                      <StatusBadge tone="purple">{item.category || 'ข่าวโรงเรียน'}</StatusBadge>
                      {Array.isArray(item.supporting_images) && item.supporting_images.length > 0 && (
                        <StatusBadge tone="gold">+{item.supporting_images.length} รูปประกอบ</StatusBadge>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                      {item.for_date || '-'} • โดย {item.submitter || 'ฝ่ายโสตฯ'}
                    </div>
                    {item.detail && (
                      <p style={{ fontSize: 13, color: '#3f3f46', margin: '6px 0 0', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {item.detail}
                      </p>
                    )}
                  </div>
                  {canManage && (
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditNews(item)} disabled={busy}>
                        <Edit2 size={13} /> แก้ไข
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteNewsTarget(item)} disabled={busy}>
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

      {/* TAB 2: AV Tasks Board */}
      {tab === 'tasks' && (
        <SectionCard
          title="รายการงานสื่อ AV"
          actions={
            <select className="input" style={{ width: 170 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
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
      )}

      {/* Upload / Edit Public Web News Modal */}
      <Modal
        open={newsModalOpen}
        onClose={() => !busy && setNewsModalOpen(false)}
        title={editingNewsId ? 'แก้ไขข่าวประชาสัมพันธ์หน้าเว็บ' : 'อัปโหลดข่าวประชาสัมพันธ์ขึ้นหน้าเว็บ'}
        subtitle="ข่าวและรูปภาพจะแสดงบนหน้าเว็บไซต์หลัก swscofficial.com ทันที"
        width={620}
      >
        <form onSubmit={handleSaveWebNews} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="หัวข้อข่าว" required>
            <input
              className="input"
              value={newsForm.headline}
              onChange={(e) => setNewsForm((p) => ({ ...p, headline: e.target.value }))}
              placeholder="เช่น สภานักเรียนจัดกิจกรรมวันไหว้ครู ประจำปีการศึกษา 2569"
              required
            />
          </Field>

          <div className="swsc-form-grid">
            <Field label="หมวดหมู่ข่าว">
              <select
                className="input"
                value={newsForm.category}
                onChange={(e) => setNewsForm((p) => ({ ...p, category: e.target.value }))}
              >
                {NEWS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="วันที่ของข่าว / กิจกรรม" required>
              <input
                className="input"
                type="date"
                value={newsForm.forDate}
                onChange={(e) => setNewsForm((p) => ({ ...p, forDate: e.target.value }))}
                required
              />
            </Field>
          </div>

          <Field label="เนื้อหาข่าวประชาสัมพันธ์" required>
            <textarea
              className="input"
              rows={4}
              value={newsForm.detail}
              onChange={(e) => setNewsForm((p) => ({ ...p, detail: e.target.value }))}
              placeholder="พิมพ์รายละเอียดข่าวกิจกรรม..."
              required
            />
          </Field>

          <Field label="รูปภาพหน้าปกข่าว (Cover)" hint="ระบบจะบีบอัดและอัปโหลดเข้า Google Drive ให้อัตโนมัติ">
            <input
              className="input"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setNewsForm((p) => ({ ...p, imageFile: file, imagePreview: URL.createObjectURL(file) }));
              }}
            />
            {newsForm.imagePreview && (
              <div style={{ marginTop: 8, position: 'relative', display: 'inline-block' }}>
                <img
                  src={newsForm.imagePreview.startsWith('blob:') ? newsForm.imagePreview : transformGoogleDriveUrl(newsForm.imagePreview)}
                  alt="ตัวอย่างรูปหน้าปก"
                  style={{ maxHeight: 160, borderRadius: 10, border: '1px solid #e9dff2', objectFit: 'cover' }}
                  referrerPolicy="no-referrer"
                />
                <button
                  type="button"
                  onClick={() => setNewsForm((p) => ({ ...p, imageFile: null, imagePreview: null }))}
                  style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: '50%', background: 'rgba(0,0,0,0.65)', color: '#fff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  aria-label="ลบรูปหน้าปก"
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </Field>

          <Field label="รูปภาพประกอบเพิ่มเติม (เลือกได้หลายรูป)">
            <input
              className="input"
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (!files.length) return;
                setNewsForm((p) => ({
                  ...p,
                  supportingImages: [
                    ...(p.supportingImages || []),
                    ...files.map((file) => ({ file, preview: URL.createObjectURL(file) })),
                  ],
                }));
              }}
            />
            {newsForm.supportingImages?.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {newsForm.supportingImages.map((img, idx) => (
                  <div key={idx} style={{ position: 'relative', width: 72, height: 72 }}>
                    <img
                      src={img.preview.startsWith('blob:') ? img.preview : transformGoogleDriveUrl(img.preview)}
                      alt={`รูปประกอบ ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8, border: '1px solid #e9dff2' }}
                      referrerPolicy="no-referrer"
                    />
                    <button
                      type="button"
                      onClick={() => setNewsForm((p) => ({ ...p, supportingImages: p.supportingImages.filter((_, i) => i !== idx) }))}
                      style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,0,0,0.65)', color: '#fff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      aria-label="ลบรูปประกอบ"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Field>

          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>บันทึกเข้าตาราง web_news ของเว็บไซต์หลัก</span>
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setNewsModalOpen(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Upload size={14} /> {busy ? 'กำลังอัปโหลด...' : editingNewsId ? 'บันทึกการแก้ไข' : 'อัปโหลดข่าวขึ้นเว็บ'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Create AV Task Modal */}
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

      <ConfirmDialog
        open={Boolean(deleteNewsTarget)}
        title="ลบข่าวประชาสัมพันธ์หน้าเว็บ"
        message={deleteNewsTarget ? `ยืนยันลบข่าว "${deleteNewsTarget.headline}" ออกจากหน้าเว็บไซต์หลัก?` : ''}
        confirmText="ลบข่าว"
        busy={busy}
        onConfirm={confirmDeleteNews}
        onCancel={() => setDeleteNewsTarget(null)}
      />
    </div>
  );
}
