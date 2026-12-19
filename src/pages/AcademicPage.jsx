import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, FolderOpen, Plus, Trash2, ClipboardList, Upload, ExternalLink,
  Search, Edit2, RefreshCw, FileText,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import { acceptUploadFile } from '../lib/uploadLimits';
import {
  readSheet, writeSheet, updateSheet, deleteSheet, uploadFileToDrive, getGoogleDriveViewUrl,
} from '../lib/googleDriveUpload';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import {
  PageHeader, SectionCard, TabBar, StatusBadge, Modal, ConfirmDialog, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'projects', label: 'โครงการวิชาการ', icon: BookOpen },
  { id: 'docs', label: 'คลังเอกสาร & ไฟล์โครงการ', icon: FolderOpen },
];

const PROJECT_STATUS = {
  planning:    { label: 'วางแผน',         tone: 'gray',    bg: '#f8fafc', border: '#cbd5e1', color: '#475569' },
  in_progress: { label: 'กำลังดำเนินการ',  tone: 'purple',  bg: '#faf5ff', border: '#d8b4fe', color: '#6b21a8' },
  review:      { label: 'รอตรวจสอบ',      tone: 'gold',    bg: '#fffbeb', border: '#fcd34d', color: '#b45309' },
  done:        { label: 'เสร็จสิ้น',       tone: 'emerald', bg: '#f0fdf4', border: '#86efac', color: '#15803d' },
  cancelled:   { label: 'ยกเลิก',          tone: 'rose',    bg: '#fef2f2', border: '#fca5a5', color: '#b91c1c' },
};

const DOC_CATEGORIES = ['ใบขอเวลาเรียน', 'โครงร่างโครงการ', 'หนังสือขออนุญาต', 'แบบประเมิน', 'สรุปโครงการ', 'เอกสารทั่วไป', 'อื่นๆ'];

function extractProjectTag(category) {
  const match = String(category || '').match(/^\[PROJ:([^\]]+)\]\s*(.*)$/);
  if (!match) return { projectId: '', cleanCategory: category || 'เอกสารทั่วไป' };
  return { projectId: match[1], cleanCategory: match[2] || 'ไฟล์โครงการ' };
}

function formatBytes(size) {
  if (!size) return '';
  if (size > 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / 1024).toFixed(1)} KB`;
}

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
  const [search, setSearch] = useState('');
  const [docFilterProj, setDocFilterProj] = useState('all');

  // Modals
  const [projModal, setProjModal] = useState(false);
  const [projForm, setProjForm] = useState({
    title: '', category: 'กิจกรรมวิชาการ', owner: '', budget: '0', due_date: getThaiTodayStr(), description: '',
  });
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState({
    title: '', category: 'โครงร่างโครงการ', customCategory: '', projectId: '', files: [],
  });
  const [editDocModal, setEditDocModal] = useState(false);
  const [editDocForm, setEditDocForm] = useState({ id: '', title: '', projectId: '', cleanCategory: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, dRes] = await Promise.allSettled([
        readSheet('Academic_Projects'),
        readSheet('Academic_Docs'),
      ]);
      const errors = [];

      if (pRes.status === 'fulfilled' && Array.isArray(pRes.value)) {
        const sorted = [...pRes.value].sort(
          (a, b) => new Date(b.created_at || b.due_date || 0) - new Date(a.created_at || a.due_date || 0),
        );
        setProjects(sorted);
      } else {
        errors.push(`โครงการ: ${pRes.reason?.message || 'โหลดไม่สำเร็จ'}`);
      }

      if (dRes.status === 'fulfilled' && Array.isArray(dRes.value)) {
        const sortedDocs = [...dRes.value].sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
        );
        setDocs(sortedDocs);
      } else {
        errors.push(`เอกสาร: ${dRes.reason?.message || 'โหลดไม่สำเร็จ'}`);
      }

      if (errors.length > 0) {
        setNotice({ tone: 'error', text: `โหลดข้อมูลจาก Google Sheets ไม่ครบ (${errors.join(' | ')})` });
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ไม่สามารถเชื่อมต่อคลังข้อมูลฝ่ายวิชาการได้' });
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

  const projectMap = useMemo(() => {
    const map = {};
    projects.forEach((p) => { map[String(p.id)] = p; });
    return map;
  }, [projects]);

  const docsByProject = useMemo(() => {
    const map = {};
    docs.forEach((d) => {
      const { projectId } = extractProjectTag(d.category);
      if (projectId) {
        if (!map[projectId]) map[projectId] = [];
        map[projectId].push(d);
      }
    });
    return map;
  }, [docs]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) =>
      String(p.title || '').toLowerCase().includes(q)
      || String(p.owner || '').toLowerCase().includes(q)
      || String(p.category || '').toLowerCase().includes(q),
    );
  }, [projects, search]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      const { projectId, cleanCategory } = extractProjectTag(d.category);
      if (docFilterProj === 'general' && projectId) return false;
      if (docFilterProj !== 'all' && docFilterProj !== 'general' && String(projectId) !== String(docFilterProj)) return false;
      if (!q) return true;
      return (
        String(d.title || '').toLowerCase().includes(q)
        || String(cleanCategory || '').toLowerCase().includes(q)
        || String(d.uploaded_by || '').toLowerCase().includes(q)
      );
    });
  }, [docs, search, docFilterProj]);

  const addProject = async (e) => {
    e.preventDefault();
    if (!canManage || !projForm.title.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const newProj = {
        title: projForm.title.trim(),
        category: projForm.category || 'กิจกรรมวิชาการ',
        owner: projForm.owner.trim() || user?.nickname || user?.name || 'ฝ่ายวิชาการ',
        budget: Number(projForm.budget || 0),
        due_date: projForm.due_date || getThaiTodayStr(),
        status: 'planning',
        description: projForm.description.trim() || '-',
      };
      const saved = await writeSheet('Academic_Projects', newProj);
      if (saved) {
        // Auto-create project folder in Google Drive
        try {
          const placeholderBase64 = 'data:text/plain;base64,4LmA4Lit4LiB4Liq4Liy4Lij4LmB4LmA4LiB4LmB4LiU4LiH';
          await uploadFileToDrive(placeholderBase64, `README_${newProj.title}.txt`, 'academic', newProj.title);
        } catch {
          // non-blocking
        }
        setProjects((prev) => [saved, ...prev]);
        sendDiscordEmbedViaGAS(
          'ฝ่ายวิชาการเสนอโครงการใหม่',
          `หัวข้อโครงการ: **${saved.title}**\nผู้รับผิดชอบ: ${saved.owner} • กำหนดส่ง: ${saved.due_date}`,
          10181046,
          [],
          null,
          'academic',
        );
      }
      setProjModal(false);
      setProjForm({ title: '', category: 'กิจกรรมวิชาการ', owner: '', budget: '0', due_date: getThaiTodayStr(), description: '' });
      setNotice({ tone: 'success', text: 'เพิ่มโครงการวิชาการลง Google Sheets & สร้างโฟลเดอร์ Drive เรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกโครงการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const updateProjectStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      await updateSheet('Academic_Projects', id, { status });
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปเดตสถานะไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files || []);
    if (!selected.length || !selected.every(acceptUploadFile)) return;
    Promise.all(
      selected.map(
        (file) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (ev) => resolve({ fileName: file.name, fileBase64: ev.target.result, size: file.size });
            reader.readAsDataURL(file);
          }),
      ),
    ).then((results) => setDocForm((p) => ({ ...p, files: results })));
  };

  const handleUploadDoc = async (e) => {
    e.preventDefault();
    if (!canManage || docForm.files.length === 0) {
      setNotice({ tone: 'error', text: 'กรุณาเลือกไฟล์เอกสารที่ต้องการอัปโหลด' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      let subFolder = docForm.category === 'อื่นๆ' && docForm.customCategory.trim()
        ? docForm.customCategory.trim()
        : (docForm.category || 'เอกสารทั่วไป');
      if (docForm.projectId && projectMap[String(docForm.projectId)]) {
        subFolder = `โครงการ ${projectMap[String(docForm.projectId)].title}`;
      }

      const uploaded = [];
      for (const f of docForm.files) {
        const ext = (f.fileName.split('.').pop() || '').toUpperCase();
        const uploadRes = await uploadFileToDrive(f.fileBase64, f.fileName, 'academic', subFolder);
        if (uploadRes?.url) {
          let finalCategory = docForm.category === 'อื่นๆ' && docForm.customCategory.trim()
            ? docForm.customCategory.trim()
            : docForm.category;
          if (docForm.projectId) {
            finalCategory = `[PROJ:${docForm.projectId}] ${finalCategory}`;
          }
          const docMeta = {
            title: docForm.files.length === 1 && docForm.title.trim()
              ? docForm.title.trim()
              : f.fileName.replace(/\.[^/.]+$/, ''),
            category: finalCategory,
            type: ['PDF', 'DOCX', 'XLSX', 'PNG', 'JPG', 'PPTX'].includes(ext) ? ext : 'FILE',
            size: formatBytes(f.size),
            uploaded_by: user?.name || user?.nickname || 'ฝ่ายวิชาการ',
            date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }),
            file_url: uploadRes.url,
          };
          const savedDoc = await writeSheet('Academic_Docs', docMeta);
          if (savedDoc) uploaded.push(savedDoc);
        }
      }

      if (uploaded.length > 0) {
        setDocs((prev) => [...uploaded, ...prev]);
        sendDiscordEmbedViaGAS(
          `เอกสารใหม่ของฝ่ายวิชาการลงคลังแล้ว (${uploaded.length} ไฟล์)`,
          uploaded.map((d) => `- **${d.title}** (${d.type})`).join('\n'),
          3447003,
          [],
          null,
          'academic',
        );
      }
      setDocModal(false);
      setDocForm({ title: '', category: 'โครงร่างโครงการ', customCategory: '', projectId: '', files: [] });
      setNotice({ tone: 'success', text: `อัปโหลดไฟล์ลง Google Drive สำเร็จ ${uploaded.length} ไฟล์` });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปโหลดเอกสารไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const openEditDoc = (d) => {
    const { projectId, cleanCategory } = extractProjectTag(d.category);
    setEditDocForm({ id: d.id, title: d.title || '', projectId, cleanCategory });
    setEditDocModal(true);
  };

  const handleSaveEditDoc = async (e) => {
    e.preventDefault();
    if (!canManage || !editDocForm.id) return;
    setBusy(true);
    setNotice(null);
    try {
      const catBase = editDocForm.cleanCategory || 'ไฟล์โครงการ';
      const newCategory = editDocForm.projectId ? `[PROJ:${editDocForm.projectId}] ${catBase}` : catBase;
      await updateSheet('Academic_Docs', editDocForm.id, {
        title: editDocForm.title.trim(),
        category: newCategory,
      });
      setDocs((prev) =>
        prev.map((d) => (d.id === editDocForm.id ? { ...d, title: editDocForm.title.trim(), category: newCategory } : d)),
      );
      setEditDocModal(false);
      setNotice({ tone: 'success', text: 'อัปเดตข้อมูลเอกสารเรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'แก้ไขเอกสารไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteSheet(deleteTarget.sheet, deleteTarget.id);
      if (deleteTarget.sheet === 'Academic_Projects') {
        setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      } else {
        setDocs((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      }
      setDeleteTarget(null);
      setNotice({ tone: 'success', text: 'ลบรายการออกจาก Google Sheets เรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบรายการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const openUploadForProject = (projectId) => {
    setDocForm({ title: '', category: 'โครงร่างโครงการ', customCategory: '', projectId: String(projectId), files: [] });
    setDocModal(true);
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดโครงการและคลังไฟล์ฝ่ายวิชาการจาก Google Drive..." />;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <PageHeader
        icon={BookOpen}
        eyebrow="ACADEMIC DEPARTMENT"
        title="ฝ่ายวิชาการ"
        subtitle="ติดตามโครงการวิชาการ คลังไฟล์โครงการบน Google Drive และระบบรับสมัครสภาฯ รุ่น 70"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={loadData} disabled={busy}>
              <RefreshCw size={14} /> รีเฟรช
            </button>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/admin-recruitment')}>
              <ClipboardList size={14} /> ระบบรับสมัครรุ่น 70
            </button>
            {canManage && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => (tab === 'projects' ? setProjModal(true) : setDocModal(true))}
              >
                {tab === 'projects' ? <><Plus size={14} /> เพิ่มโครงการ</> : <><Upload size={14} /> อัปโหลดไฟล์</>}
              </button>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <TabBar
        tabs={TABS.map((t) => ({
          ...t,
          badge: t.id === 'projects' ? projects.length : docs.length,
        }))}
        active={tab}
        onChange={setTab}
      />

      {/* Search & Filter */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, marginBottom: 14 }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder={tab === 'projects' ? 'ค้นหาชื่อโครงการ, ผู้รับผิดชอบ, หมวดหมู่...' : 'ค้นหาชื่อไฟล์เอกสาร, หมวดหมู่, ผู้อัปโหลด...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {tab === 'docs' && (
          <select
            className="input"
            style={{ width: 'auto', minWidth: 210 }}
            value={docFilterProj}
            onChange={(e) => setDocFilterProj(e.target.value)}
          >
            <option value="all">ทุกไฟล์ ({docs.length})</option>
            <option value="general">เอกสารทั่วไป (ไม่ได้ผูกโครงการ)</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                โครงการ: {p.title} ({(docsByProject[String(p.id)] || []).length})
              </option>
            ))}
          </select>
        )}
      </div>

      <div>
        {tab === 'projects' && (
          <SectionCard title={`โครงการฝ่ายวิชาการ (${filteredProjects.length})`} subtitle="ข้อมูลเชื่อมต่อตรงกับ Google Sheets (Academic_Projects) และโฟลเดอร์ Google Drive">
            {filteredProjects.length === 0 ? (
              <EmptyState icon={BookOpen} title="ไม่พบโครงการวิชาการ" description="กดปุ่ม 'เพิ่มโครงการ' เพื่อสร้างโครงการใหม่พร้อมโฟลเดอร์เก็บไฟล์" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filteredProjects.map((p) => {
                  const st = PROJECT_STATUS[p.status] || PROJECT_STATUS.in_progress;
                  const projFiles = docsByProject[String(p.id)] || [];
                  return (
                    <div key={p.id} style={{ padding: 15, borderRadius: 14, border: '1px solid #e9dff2', background: '#fcfbfe' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 220 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15, color: '#1e0a2e' }}>{p.title}</strong>
                            <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                            {p.category && <StatusBadge tone="purple">{p.category}</StatusBadge>}
                          </div>
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
                            ผู้รับผิดชอบ: {p.owner || '-'} • งบประมาณ: {Number(p.budget || 0).toLocaleString()} ฿ • กำหนดส่ง: {p.due_date || '-'}
                          </div>
                          {p.description && p.description !== '-' && (
                            <p style={{ fontSize: 13, margin: '6px 0 0', color: '#3f3f46', whiteSpace: 'pre-wrap' }}>{p.description}</p>
                          )}
                        </div>
                        {canManage && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openUploadForProject(p.id)}>
                              <Upload size={13} /> แนบไฟล์
                            </button>
                            <select
                              className="input"
                              aria-label={`สถานะโครงการ ${p.title || ''}`}
                              disabled={busy}
                              value={PROJECT_STATUS[p.status] ? p.status : 'in_progress'}
                              onChange={(e) => updateProjectStatus(p.id, e.target.value)}
                              style={{
                                width: 'auto',
                                minWidth: 140,
                                padding: '5px 30px 5px 10px',
                                fontSize: 12.5,
                                fontWeight: 700,
                                backgroundColor: st.bg,
                                borderColor: st.border,
                                color: st.color,
                              }}
                            >
                              {Object.entries(PROJECT_STATUS).map(([k, v]) => (
                                <option key={k} value={k}>{v.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busy}
                              onClick={() => setDeleteTarget({ sheet: 'Academic_Projects', id: p.id, title: p.title })}
                              aria-label="ลบโครงการ"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Linked Project Files */}
                      {projFiles.length > 0 && (
                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #efe7f7' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#4a1270', marginBottom: 6 }}>
                            ไฟล์เอกสารในโครงการนี้ ({projFiles.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {projFiles.map((d) => {
                              const { cleanCategory } = extractProjectTag(d.category);
                              return (
                                <div
                                  key={d.id}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '7px 10px',
                                    borderRadius: 10,
                                    background: '#ffffff',
                                    border: '1px solid #ede9fe',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                    <FileText size={14} color="#6b21a8" />
                                    <span style={{ fontSize: 13, fontWeight: 600, color: '#1e0a2e' }}>{d.title}</span>
                                    <StatusBadge tone="purple">{cleanCategory}</StatusBadge>
                                    {d.size && <span style={{ fontSize: 11.5, color: '#71717a' }}>{d.size}</span>}
                                  </div>
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    {d.file_url && (
                                      <a
                                        href={getGoogleDriveViewUrl(d.file_url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="btn btn-outline btn-sm"
                                      >
                                        <ExternalLink size={12} /> เปิดไฟล์
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'docs' && (
          <SectionCard title={`คลังเอกสารและไฟล์โครงการ (${filteredDocs.length})`} subtitle="ไฟล์เอกสารทั้งหมดบน Google Drive (Academic_Docs)">
            {filteredDocs.length === 0 ? (
              <EmptyState icon={FolderOpen} title="ไม่พบเอกสารในหมวดนี้" description="กดปุ่ม 'อัปโหลดไฟล์' เพื่ออัปโหลดเอกสารลง Google Drive" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredDocs.map((d) => {
                  const { projectId, cleanCategory } = extractProjectTag(d.category);
                  const linkedProj = projectId ? projectMap[String(projectId)] : null;
                  return (
                    <div
                      key={d.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: '1px solid #e9dff2',
                        background: '#fcfbfe',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ minWidth: 200, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14, color: '#1e0a2e' }}>{d.title}</strong>
                          <StatusBadge tone="purple">{d.type || 'FILE'}</StatusBadge>
                          <StatusBadge tone="gray">{cleanCategory}</StatusBadge>
                          {linkedProj && <StatusBadge tone="gold">โครงการ: {linkedProj.title}</StatusBadge>}
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                          {d.date || '-'} • โดย {d.uploaded_by || '-'}{d.size ? ` • ${d.size}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {d.file_url && (
                          <a
                            href={getGoogleDriveViewUrl(d.file_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary btn-sm"
                          >
                            <ExternalLink size={13} /> เปิดไฟล์
                          </a>
                        )}
                        {canManage && (
                          <>
                            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => openEditDoc(d)} aria-label="แก้ไขเอกสาร">
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busy}
                              onClick={() => setDeleteTarget({ sheet: 'Academic_Docs', id: d.id, title: d.title })}
                              aria-label="ลบเอกสาร"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}
      </div>

      {/* Add Project Modal */}
      <Modal open={projModal} onClose={() => !busy && setProjModal(false)} title="เพิ่มโครงการวิชาการ" width={520}>
        <form onSubmit={addProject} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อโครงการ" required>
            <input className="input" value={projForm.title} onChange={(e) => setProjForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div className="swsc-form-grid">
            <Field label="หมวดหมู่">
              <input className="input" value={projForm.category} onChange={(e) => setProjForm((p) => ({ ...p, category: e.target.value }))} />
            </Field>
            <Field label="ผู้รับผิดชอบ">
              <input className="input" placeholder={user?.nickname || user?.name} value={projForm.owner} onChange={(e) => setProjForm((p) => ({ ...p, owner: e.target.value }))} />
            </Field>
          </div>
          <div className="swsc-form-grid">
            <Field label="งบประมาณ (บาท)">
              <input className="input" type="number" min="0" value={projForm.budget} onChange={(e) => setProjForm((p) => ({ ...p, budget: e.target.value }))} />
            </Field>
            <Field label="กำหนดส่ง" required>
              <input className="input" type="date" value={projForm.due_date} onChange={(e) => setProjForm((p) => ({ ...p, due_date: e.target.value }))} required />
            </Field>
          </div>
          <Field label="รายละเอียด">
            <textarea className="input" rows={3} value={projForm.description} onChange={(e) => setProjForm((p) => ({ ...p, description: e.target.value }))} />
          </Field>
          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>สร้างโฟลเดอร์ Google Drive ให้อัตโนมัติ</span>
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setProjModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกโครงการ'}</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Upload Document Modal */}
      <Modal open={docModal} onClose={() => !busy && setDocModal(false)} title="อัปโหลดไฟล์เอกสารวิชาการ" width={520}>
        <form onSubmit={handleUploadDoc} style={{ display: 'grid', gap: 12 }}>
          <Field label="ผูกกับโครงการ (ถ้ามี)">
            <select className="input" value={docForm.projectId} onChange={(e) => setDocForm((p) => ({ ...p, projectId: e.target.value }))}>
              <option value="">-- เอกสารทั่วไป (ไม่ได้ผูกโครงการ) --</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>{p.title}</option>
              ))}
            </select>
          </Field>
          <div className="swsc-form-grid">
            <Field label="หมวดหมู่เอกสาร">
              <select className="input" value={docForm.category} onChange={(e) => setDocForm((p) => ({ ...p, category: e.target.value }))}>
                {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="ชื่อเอกสาร (เว้นว่างใช้ชื่อไฟล์)">
              <input className="input" value={docForm.title} onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))} placeholder="ระบุชื่อเอกสาร..." />
            </Field>
          </div>
          {docForm.category === 'อื่นๆ' && (
            <Field label="ระบุหมวดหมู่เพิ่มเติม">
              <input className="input" value={docForm.customCategory} onChange={(e) => setDocForm((p) => ({ ...p, customCategory: e.target.value }))} />
            </Field>
          )}
          <Field label="เลือกไฟล์ (เลือกได้หลายไฟล์พร้อมกัน)" required>
            <input className="input" type="file" multiple onChange={handleFileChange} required />
            {docForm.files.length > 0 && (
              <div style={{ fontSize: 12, color: '#6b21a8', marginTop: 6, fontWeight: 600 }}>
                เลือกแล้ว {docForm.files.length} ไฟล์: {docForm.files.map((f) => f.fileName).join(', ')}
              </div>
            )}
          </Field>
          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>บันทึกเข้า Google Drive (Academic)</span>
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setDocModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy || docForm.files.length === 0}>
                {busy ? 'กำลังอัปโหลด...' : 'อัปโหลดไฟล์'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit Doc Modal */}
      <Modal open={editDocModal} onClose={() => !busy && setEditDocModal(false)} title="แก้ไขข้อมูลเอกสาร / ย้ายโครงการ" width={460}>
        <form onSubmit={handleSaveEditDoc} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อเอกสาร" required>
            <input className="input" value={editDocForm.title} onChange={(e) => setEditDocForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <Field label="ผูกกับโครงการ">
            <select className="input" value={editDocForm.projectId} onChange={(e) => setEditDocForm((p) => ({ ...p, projectId: e.target.value }))}>
              <option value="">-- เอกสารทั่วไป --</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>{p.title}</option>
              ))}
            </select>
          </Field>
          <div className="swsc-form-footer">
            <span />
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setEditDocModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}</button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบ"
        message={deleteTarget ? `ยืนยันลบ "${deleteTarget.title}" ออกจากคลังข้อมูลหรือไม่?` : ''}
        confirmText="ลบรายการ"
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
