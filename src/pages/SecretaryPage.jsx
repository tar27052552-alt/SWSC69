import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Calendar, Plus, Trash2, FolderOpen, Upload, ExternalLink, RefreshCw, Edit2,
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
  { id: 'meetings', label: 'บันทึกการประชุม', icon: FileText },
  { id: 'docs', label: 'คลังเอกสารฝ่ายเลขาฯ', icon: FolderOpen },
];

const DOC_CATEGORIES = ['วาระการประชุม', 'รายงานการประชุม', 'หนังสือออก', 'หนังสือเข้า', 'คำสั่ง/ประกาศ', 'อื่นๆ'];

function isUrlStr(val) {
  return typeof val === 'string' && /^https?:\/\//i.test(val.trim());
}

function formatFieldText(val) {
  if (Array.isArray(val)) {
    return val
      .map((item) => (typeof item === 'string' ? item.trim() : item?.title || item?.name || ''))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof val === 'string') return val.trim();
  return '';
}

function extractFirstUrl(val) {
  if (isUrlStr(val)) return val.trim();
  if (Array.isArray(val)) {
    const found = val.find((item) => isUrlStr(item));
    return found ? found.trim() : '';
  }
  return '';
}

function formatBytes(size) {
  if (!size) return '';
  if (size > 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / 1024).toFixed(1)} KB`;
}

export default function SecretaryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManage = canManageDepartment(user, 7);

  const [tab, setTab] = useState('meetings');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [docs, setDocs] = useState([]);

  // Modals
  const [meetModal, setMeetModal] = useState(false);
  const [meetForm, setMeetForm] = useState({
    title: '', date: getThaiTodayStr(), time: '12:30', location: 'ห้องสภานักเรียน', agendaText: '', fileName: '', fileBase64: '',
  });
  const [editMeetModal, setEditMeetModal] = useState(false);
  const [editMeetForm, setEditMeetForm] = useState({
    id: '', title: '', status: 'completed', resolutionsText: '', fileName: '', fileBase64: '',
  });
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState({
    title: '', category: 'วาระการประชุม', customCategory: '', fileName: '', fileBase64: '', fileSize: 0,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, dRes] = await Promise.allSettled([
        readSheet('Secretary_Meetings'),
        readSheet('Secretary_Docs'),
      ]);
      const errors = [];

      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value)) {
        const sorted = [...mRes.value].sort(
          (a, b) => new Date(b.created_at || b.date || 0) - new Date(a.created_at || a.date || 0),
        );
        setMeetings(sorted);
      } else {
        errors.push(`การประชุม: ${mRes.reason?.message || 'โหลดไม่สำเร็จ'}`);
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
      setNotice({ tone: 'error', text: err.message || 'ไม่สามารถเชื่อมต่อคลังข้อมูลฝ่ายเลขานุการได้' });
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

  const readSingleFile = (file, onLoaded) => {
    if (!file || !acceptUploadFile(file)) return;
    const reader = new FileReader();
    reader.onload = (ev) => onLoaded(file.name, ev.target.result, file.size);
    reader.readAsDataURL(file);
  };

  const addMeeting = async (e) => {
    e.preventDefault();
    if (!canManage || !meetForm.title.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      let agendaValue = meetForm.agendaText.trim();
      if (meetForm.fileBase64 && meetForm.fileName) {
        const up = await uploadFileToDrive(meetForm.fileBase64, meetForm.fileName, 'secretary');
        if (!up?.url) throw new Error('อัปโหลดไฟล์วาระการประชุมล้มเหลว');
        agendaValue = up.url;
      }

      const newMeeting = {
        title: meetForm.title.trim(),
        date: meetForm.date,
        time: meetForm.time.includes('น.') ? meetForm.time : `${meetForm.time} น.`,
        location: meetForm.location.trim() || 'ห้องสภานักเรียน',
        attendees: [],
        absent: [],
        agenda: agendaValue,
        resolutions: [],
        status: 'upcoming',
      };
      const saved = await writeSheet('Secretary_Meetings', newMeeting);
      if (saved) {
        setMeetings((prev) => [saved, ...prev]);
        sendDiscordEmbedViaGAS(
          'มีการกำหนดการประชุมสภานักเรียนใหม่',
          `หัวข้อ: **${saved.title}**\nวันที่: ${saved.date} • เวลา: ${saved.time} • สถานที่: ${saved.location}`,
          10181046,
          [],
          null,
          'secretary',
        );
      }
      setMeetModal(false);
      setMeetForm({ title: '', date: getThaiTodayStr(), time: '12:30', location: 'ห้องสภานักเรียน', agendaText: '', fileName: '', fileBase64: '' });
      setNotice({ tone: 'success', text: 'บันทึกการประชุมลง Google Sheets เรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกการประชุมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const openEditMeeting = (m) => {
    setEditMeetForm({
      id: m.id,
      title: m.title || '',
      status: m.status || 'completed',
      resolutionsText: extractFirstUrl(m.resolutions) ? '' : formatFieldText(m.resolutions),
      fileName: '',
      fileBase64: '',
    });
    setEditMeetModal(true);
  };

  const handleUpdateMeeting = async (e) => {
    e.preventDefault();
    if (!canManage || !editMeetForm.id) return;
    setBusy(true);
    setNotice(null);
    try {
      const patch = { status: editMeetForm.status };
      if (editMeetForm.fileBase64 && editMeetForm.fileName) {
        const up = await uploadFileToDrive(editMeetForm.fileBase64, editMeetForm.fileName, 'secretary');
        if (!up?.url) throw new Error('อัปโหลดไฟล์รายงาน/มติที่ประชุมล้มเหลว');
        patch.resolutions = up.url;
      } else if (editMeetForm.resolutionsText.trim()) {
        patch.resolutions = editMeetForm.resolutionsText.trim();
      }

      await updateSheet('Secretary_Meetings', editMeetForm.id, patch);
      setMeetings((prev) => prev.map((m) => (m.id === editMeetForm.id ? { ...m, ...patch } : m)));
      setEditMeetModal(false);
      setNotice({ tone: 'success', text: 'อัปเดตบันทึกการประชุมเรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปเดตบันทึกการประชุมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const addDoc = async (e) => {
    e.preventDefault();
    if (!canManage || !docForm.fileBase64 || !docForm.fileName) {
      setNotice({ tone: 'error', text: 'กรุณาเลือกไฟล์เอกสารที่ต้องการอัปโหลด' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const ext = (docForm.fileName.split('.').pop() || '').toUpperCase();
      const up = await uploadFileToDrive(docForm.fileBase64, docForm.fileName, 'secretary');
      if (!up?.url) throw new Error('อัปโหลดไฟล์เข้า Google Drive ล้มเหลว');

      const finalCategory = docForm.category === 'อื่นๆ' && docForm.customCategory.trim()
        ? docForm.customCategory.trim()
        : docForm.category;
      const docMeta = {
        title: docForm.title.trim() || docForm.fileName.replace(/\.[^/.]+$/, ''),
        category: finalCategory || 'อื่นๆ',
        type: ['PDF', 'DOCX', 'XLSX', 'PNG', 'JPG', 'PPTX'].includes(ext) ? ext : 'FILE',
        size: formatBytes(docForm.fileSize),
        uploaded_by: user?.name || user?.nickname || 'ฝ่ายเลขานุการ',
        date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }),
        file_url: up.url,
      };
      const saved = await writeSheet('Secretary_Docs', docMeta);
      if (saved) setDocs((prev) => [saved, ...prev]);

      setDocModal(false);
      setDocForm({ title: '', category: 'วาระการประชุม', customCategory: '', fileName: '', fileBase64: '', fileSize: 0 });
      setNotice({ tone: 'success', text: 'อัปโหลดเอกสารฝ่ายเลขานุการลง Google Drive เรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปโหลดเอกสารไม่สำเร็จ' });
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
      if (deleteTarget.sheet === 'Secretary_Meetings') {
        setMeetings((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      } else {
        setDocs((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      }
      setDeleteTarget(null);
      setNotice({ tone: 'success', text: 'ลบรายการเรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบรายการไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดบันทึกการประชุมและเอกสารฝ่ายเลขานุการ..." />;

  return (
    <div style={{ maxWidth: 1060, margin: '0 auto' }}>
      <PageHeader
        icon={FileText}
        eyebrow="SECRETARY DEPARTMENT"
        title="ฝ่ายเลขานุการ"
        subtitle="บันทึกการประชุม คลังเอกสาร Google Drive และจัดการปฏิทินกิจกรรม"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={loadData} disabled={busy}>
              <RefreshCw size={14} /> รีเฟรช
            </button>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/calendar')}>
              <Calendar size={14} /> จัดการปฏิทินกิจกรรม
            </button>
            {canManage && (
              <button type="button" className="btn btn-primary" onClick={() => (tab === 'meetings' ? setMeetModal(true) : setDocModal(true))}>
                {tab === 'meetings' ? <><Plus size={14} /> เพิ่มบันทึกประชุม</> : <><Upload size={14} /> อัปโหลดเอกสาร</>}
              </button>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <TabBar
        tabs={TABS.map((t) => ({
          ...t,
          badge: t.id === 'meetings' ? meetings.length : docs.length,
        }))}
        active={tab}
        onChange={setTab}
      />

      <div style={{ marginTop: 16 }}>
        {tab === 'meetings' && (
          <SectionCard title={`บันทึกการประชุมสภานักเรียน (${meetings.length})`} subtitle="เชื่อมต่อตรงกับ Google Sheets (Secretary_Meetings) และ Google Drive">
            {meetings.length === 0 ? (
              <EmptyState icon={FileText} title="ยังไม่มีบันทึกการประชุม" description="กดปุ่ม 'เพิ่มบันทึกประชุม' เพื่อบันทึกวาระและไฟล์การประชุม" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {meetings.map((m) => {
                  const agendaUrl = extractFirstUrl(m.agenda);
                  const agendaText = agendaUrl ? '' : formatFieldText(m.agenda);
                  const resUrl = extractFirstUrl(m.resolutions);
                  const resText = resUrl ? '' : formatFieldText(m.resolutions);
                  const isDone = m.status === 'completed';
                  return (
                    <div key={m.id} style={{ padding: 15, borderRadius: 14, border: '1px solid #e9dff2', background: '#fcfbfe' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15, color: '#1e0a2e' }}>{m.title}</strong>
                            <StatusBadge tone={isDone ? 'emerald' : 'purple'}>{isDone ? 'ประชุมแล้ว' : 'กำหนดการ'}</StatusBadge>
                          </div>
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
                            {m.date || '-'} • {m.time || '-'} • {m.location || '-'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {agendaUrl && (
                            <a href={getGoogleDriveViewUrl(agendaUrl)} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                              <ExternalLink size={12} /> ไฟล์วาระ
                            </a>
                          )}
                          {resUrl && (
                            <a href={getGoogleDriveViewUrl(resUrl)} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
                              <ExternalLink size={12} /> ไฟล์มติ/รายงาน
                            </a>
                          )}
                          {canManage && (
                            <>
                              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => openEditMeeting(m)} aria-label="อัปเดตการประชุม">
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={busy}
                                onClick={() => setDeleteTarget({ sheet: 'Secretary_Meetings', id: m.id, title: m.title })}
                                aria-label="ลบการประชุม"
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {agendaText && <div style={{ fontSize: 13, marginTop: 8, color: '#3f3f46' }}><strong>วาระ:</strong> {agendaText}</div>}
                      {resText && <div style={{ fontSize: 13, marginTop: 6, color: '#4a1270' }}><strong>มติที่ประชุม:</strong> {resText}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'docs' && (
          <SectionCard title={`คลังเอกสารฝ่ายเลขานุการ (${docs.length})`} subtitle="ไฟล์เอกสารทั้งหมดบน Google Drive (Secretary_Docs)">
            {docs.length === 0 ? (
              <EmptyState icon={FolderOpen} title="ยังไม่มีรายการเอกสาร" description="กดปุ่ม 'อัปโหลดเอกสาร' เพื่อเพิ่มเอกสารลงคลัง" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {docs.map((d) => (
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
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14, color: '#1e0a2e' }}>{d.title}</strong>
                        <StatusBadge tone="purple">{d.type || 'FILE'}</StatusBadge>
                        {d.category && <StatusBadge tone="gray">{d.category}</StatusBadge>}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                        {d.date || '-'} • โดย {d.uploaded_by || '-'}{d.size ? ` • ${d.size}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {d.file_url && (
                        <a href={getGoogleDriveViewUrl(d.file_url)} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
                          <ExternalLink size={13} /> เปิดไฟล์
                        </a>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busy}
                          onClick={() => setDeleteTarget({ sheet: 'Secretary_Docs', id: d.id, title: d.title })}
                          aria-label="ลบเอกสาร"
                        >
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

      {/* Add Meeting Modal */}
      <Modal open={meetModal} onClose={() => !busy && setMeetModal(false)} title="เพิ่มบันทึกการประชุม" width={540}>
        <form onSubmit={addMeeting} style={{ display: 'grid', gap: 12 }}>
          <Field label="หัวข้อการประชุม" required>
            <input className="input" value={meetForm.title} onChange={(e) => setMeetForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <Field label="วันที่" required><input className="input" type="date" value={meetForm.date} onChange={(e) => setMeetForm((p) => ({ ...p, date: e.target.value }))} required /></Field>
            <Field label="เวลา"><input className="input" value={meetForm.time} onChange={(e) => setMeetForm((p) => ({ ...p, time: e.target.value }))} /></Field>
            <Field label="สถานที่"><input className="input" value={meetForm.location} onChange={(e) => setMeetForm((p) => ({ ...p, location: e.target.value }))} /></Field>
          </div>
          <Field label="แนบไฟล์วาระการประชุม (Google Drive)">
            <input
              className="input"
              type="file"
              onChange={(e) => readSingleFile(e.target.files?.[0], (fileName, fileBase64) => setMeetForm((p) => ({ ...p, fileName, fileBase64 })))}
            />
            {meetForm.fileName && <div style={{ fontSize: 12, color: '#6b21a8', marginTop: 4 }}>ไฟล์ที่เลือก: {meetForm.fileName}</div>}
          </Field>
          <Field label="หรือพิมพ์วาระการประชุม (กรณีไม่แนบไฟล์)">
            <textarea className="input" rows={2} value={meetForm.agendaText} onChange={(e) => setMeetForm((p) => ({ ...p, agendaText: e.target.value }))} />
          </Field>
          <div className="swsc-form-footer">
            <span />
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setMeetModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกการประชุม'}</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Update Meeting / Upload Minutes Modal */}
      <Modal open={editMeetModal} onClose={() => !busy && setEditMeetModal(false)} title={`อัปเดตการประชุม: ${editMeetForm.title}`} width={500}>
        <form onSubmit={handleUpdateMeeting} style={{ display: 'grid', gap: 12 }}>
          <Field label="สถานะการประชุม">
            <select className="input" value={editMeetForm.status} onChange={(e) => setEditMeetForm((p) => ({ ...p, status: e.target.value }))}>
              <option value="upcoming">กำหนดการ (ยังไม่ประชุม)</option>
              <option value="completed">ประชุมแล้ว (เสร็จสิ้น)</option>
            </select>
          </Field>
          <Field label="แนบไฟล์รายงาน/มติที่ประชุม (Google Drive)">
            <input
              className="input"
              type="file"
              onChange={(e) => readSingleFile(e.target.files?.[0], (fileName, fileBase64) => setEditMeetForm((p) => ({ ...p, fileName, fileBase64 })))}
            />
            {editMeetForm.fileName && <div style={{ fontSize: 12, color: '#6b21a8', marginTop: 4 }}>ไฟล์ที่เลือก: {editMeetForm.fileName}</div>}
          </Field>
          <Field label="หรือสรุปมติที่ประชุม (ข้อความ)">
            <textarea className="input" rows={3} value={editMeetForm.resolutionsText} onChange={(e) => setEditMeetForm((p) => ({ ...p, resolutionsText: e.target.value }))} />
          </Field>
          <div className="swsc-form-footer">
            <span />
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setEditMeetModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกการอัปเดต'}</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Upload Doc Modal */}
      <Modal open={docModal} onClose={() => !busy && setDocModal(false)} title="อัปโหลดเอกสารฝ่ายเลขานุการ" width={480}>
        <form onSubmit={addDoc} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อเอกสาร (เว้นว่างใช้ชื่อไฟล์)">
            <input className="input" value={docForm.title} onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))} />
          </Field>
          <Field label="หมวดหมู่เอกสาร">
            <select className="input" value={docForm.category} onChange={(e) => setDocForm((p) => ({ ...p, category: e.target.value }))}>
              {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          {docForm.category === 'อื่นๆ' && (
            <Field label="ระบุหมวดหมู่เพิ่มเติม">
              <input className="input" value={docForm.customCategory} onChange={(e) => setDocForm((p) => ({ ...p, customCategory: e.target.value }))} />
            </Field>
          )}
          <Field label="เลือกไฟล์เอกสาร" required>
            <input
              className="input"
              type="file"
              onChange={(e) => readSingleFile(e.target.files?.[0], (fileName, fileBase64, fileSize) => setDocForm((p) => ({ ...p, fileName, fileBase64, fileSize })))}
              required
            />
            {docForm.fileName && <div style={{ fontSize: 12, color: '#6b21a8', marginTop: 4 }}>ไฟล์ที่เลือก: {docForm.fileName}</div>}
          </Field>
          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>บันทึกเข้า Google Drive (Secretary)</span>
            <div className="swsc-form-footer-actions">
              <button type="button" className="btn btn-outline" onClick={() => setDocModal(false)} disabled={busy}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={busy || !docForm.fileBase64}>{busy ? 'กำลังอัปโหลด...' : 'อัปโหลดเอกสาร'}</button>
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
