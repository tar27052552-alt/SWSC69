import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Calendar, Plus, Trash2, FolderOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, SectionCard, TabBar, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'meetings', label: 'บันทึกการประชุม', icon: FileText },
  { id: 'docs', label: 'ทะเบียนเอกสารเข้า-ออก', icon: FolderOpen },
];

const parseJsonList = (text) =>
  String(text || '')
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const formatJsonList = (val) => {
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          return item.title || item.name || item.text || item.label || Object.values(item).filter((v) => v != null && v !== '').join(' - ');
        }
        return item != null ? String(item) : '';
      })
      .filter(Boolean)
      .join(', ');
  }
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object') {
    return Object.values(val).filter((v) => v != null && v !== '').map(String).join(', ');
  }
  return '';
};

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

  const [meetModal, setMeetModal] = useState(false);
  const [meetForm, setMeetForm] = useState({ title: '', date: getThaiTodayStr(), time: '16:00', location: 'ห้องสภานักเรียน', agenda: '', resolutions: '', attendees: '' });
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState({ title: '', type: 'หนังสือออก', date: getThaiTodayStr(), size: '' });

  const loadData = useCallback(async () => {
    try {
      const [mRes, dRes] = await Promise.all([
        supabase.from('secretary_meetings').select('*').order('date', { ascending: false }).limit(80),
        supabase.from('secretary_docs').select('*').order('created_at', { ascending: false }).limit(80),
      ]);
      setMeetings(mRes.data || []);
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

  const addMeeting = async (e) => {
    e.preventDefault();
    if (!canManage || !meetForm.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('secretary_meetings').insert({
        title: meetForm.title.trim(),
        date: meetForm.date,
        time: meetForm.time,
        location: meetForm.location.trim(),
        attendees: parseJsonList(meetForm.attendees),
        agenda: parseJsonList(meetForm.agenda),
        resolutions: parseJsonList(meetForm.resolutions),
        status: 'completed',
      });
      if (error) throw error;
      setMeetModal(false);
      setMeetForm({ title: '', date: getThaiTodayStr(), time: '16:00', location: 'ห้องสภานักเรียน', agenda: '', resolutions: '', attendees: '' });
      setNotice({ tone: 'success', text: 'บันทึกการประชุมเรียบร้อยแล้ว' });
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
      const { error } = await supabase.from('secretary_docs').insert({
        title: docForm.title.trim(),
        type: docForm.type,
        date: docForm.date,
        size: docForm.size.trim() || '-',
        uploaded_by: user.nickname || user.name,
      });
      if (error) throw error;
      setDocModal(false);
      setDocForm({ title: '', type: 'หนังสือออก', date: getThaiTodayStr(), size: '' });
      setNotice({ tone: 'success', text: 'บันทึกทะเบียนเอกสารเรียบร้อยแล้ว' });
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

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายเลขานุการ..." />;

  return (
    <div style={{ maxWidth: 1060, margin: '0 auto' }}>
      <PageHeader
        icon={FileText}
        eyebrow="SECRETARY DEPARTMENT"
        title="ฝ่ายเลขานุการ"
        subtitle="บันทึกการประชุม ทะเบียนเอกสารเข้า-ออก และจัดการปฏิทินกิจกรรม"
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => navigate('/calendar')}>
              <Calendar size={14} /> จัดการปฏิทินกิจกรรม
            </button>
            {canManage && (
              <button type="button" className="btn btn-primary" onClick={() => (tab === 'meetings' ? setMeetModal(true) : setDocModal(true))}>
                <Plus size={14} /> {tab === 'meetings' ? 'เพิ่มบันทึกประชุม' : 'ลงทะเบียนเอกสาร'}
              </button>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}
      <TabBar tabs={TABS} active={tab} onChange={setTab} />

      <div style={{ marginTop: 16 }}>
        {tab === 'meetings' && (
          <SectionCard title="บันทึกการประชุมสภานักเรียน">
            {meetings.length === 0 ? (
              <EmptyState icon={FileText} title="ยังไม่มีบันทึกการประชุม" description="กดปุ่ม 'เพิ่มบันทึกประชุม' เพื่อบันทึกวาระและมติที่ประชุม" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {meetings.map((m) => {
                  const attendeesText = formatJsonList(m.attendees);
                  const agendaText = formatJsonList(m.agenda);
                  const resolutionsText = formatJsonList(m.resolutions);
                  return (
                    <div key={m.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div>
                          <strong style={{ fontSize: 14.5 }}>{m.title}</strong>
                          <div style={{ fontSize: 12, color: '#71717a' }}>{m.date} • {m.time || '-'} • {m.location || '-'}</div>
                        </div>
                        {canManage && (
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('secretary_meetings', m.id)}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      {attendeesText && <div style={{ fontSize: 12.5, marginTop: 6, color: '#52525b' }}><strong>ผู้เข้าร่วม:</strong> {attendeesText}</div>}
                      {agendaText && <div style={{ fontSize: 13, marginTop: 8 }}><strong>วาระ:</strong> {agendaText}</div>}
                      {resolutionsText && <div style={{ fontSize: 13, marginTop: 4, color: '#4a1270' }}><strong>มติที่ประชุม:</strong> {resolutionsText}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'docs' && (
          <SectionCard title="ทะเบียนเอกสารเข้า-ออก">
            {docs.length === 0 ? (
              <EmptyState icon={FolderOpen} title="ยังไม่มีรายการเอกสาร" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {docs.map((d) => (
                  <div key={d.id} style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>{d.title}</strong>
                      <div style={{ fontSize: 12, color: '#71717a' }}>{d.date} • โดย {d.uploaded_by || '-'}{d.size && d.size !== '-' ? ` • อ้างอิง: ${d.size}` : ''}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StatusBadge tone="purple">{d.type || 'เอกสาร'}</StatusBadge>
                      {canManage && (
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('secretary_docs', d.id)}>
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

      <Modal open={meetModal} onClose={() => setMeetModal(false)} title="เพิ่มบันทึกการประชุม" width={540}>
        <form onSubmit={addMeeting} style={{ display: 'grid', gap: 10 }}>
          <Field label="หัวข้อการประชุม" required>
            <input className="input" value={meetForm.title} onChange={(e) => setMeetForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <Field label="วันที่"><input className="input" type="date" value={meetForm.date} onChange={(e) => setMeetForm((p) => ({ ...p, date: e.target.value }))} /></Field>
            <Field label="เวลา"><input className="input" value={meetForm.time} onChange={(e) => setMeetForm((p) => ({ ...p, time: e.target.value }))} /></Field>
            <Field label="สถานที่"><input className="input" value={meetForm.location} onChange={(e) => setMeetForm((p) => ({ ...p, location: e.target.value }))} /></Field>
          </div>
          <Field label="วาระการประชุม"><textarea className="input" rows={2} value={meetForm.agenda} onChange={(e) => setMeetForm((p) => ({ ...p, agenda: e.target.value }))} /></Field>
          <Field label="มติ / ข้อสรุป"><textarea className="input" rows={3} value={meetForm.resolutions} onChange={(e) => setMeetForm((p) => ({ ...p, resolutions: e.target.value }))} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setMeetModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>

      <Modal open={docModal} onClose={() => setDocModal(false)} title="ลงทะเบียนเอกสารเข้า-ออก" width={460}>
        <form onSubmit={addDoc} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่อเรื่อง / เอกสาร" required>
            <input className="input" value={docForm.title} onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))} required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="ประเภท">
              <select className="input" value={docForm.type} onChange={(e) => setDocForm((p) => ({ ...p, type: e.target.value }))}>
                <option value="หนังสือออก">หนังสือออก</option>
                <option value="หนังสือเข้า">หนังสือเข้า</option>
                <option value="คำสั่ง/ประกาศ">คำสั่ง/ประกาศ</option>
              </select>
            </Field>
            <Field label="วันที่"><input className="input" type="date" value={docForm.date} onChange={(e) => setDocForm((p) => ({ ...p, date: e.target.value }))} /></Field>
          </div>
          <Field label="เลขที่หนังสือ / ลิงก์ไฟล์ (ถ้ามี)">
            <input className="input" value={docForm.size} onChange={(e) => setDocForm((p) => ({ ...p, size: e.target.value }))} />
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setDocModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
