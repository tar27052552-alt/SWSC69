import { useEffect, useState, useCallback } from 'react';
import { Music, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, SectionCard, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const parseGamesList = (text) =>
  String(text || '')
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const formatGamesList = (val) => {
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          return item.name || item.title || item.label || Object.values(item).filter((v) => v != null && v !== '').join(' - ');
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

export default function RecreationPage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 6);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [events, setEvents] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', date: getThaiTodayStr(), host: '', games: '' });

  const loadData = useCallback(async () => {
    try {
      const { data } = await supabase.from('recreation_events').select('*').order('date', { ascending: false }).limit(80);
      setEvents(data || []);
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

  const addEvent = async (e) => {
    e.preventDefault();
    if (!canManage || !form.title.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('recreation_events').insert({
        title: form.title.trim(),
        date: form.date,
        host: form.host.trim() || user.nickname || user.name,
        games: parseGamesList(form.games),
        status: 'planned',
      });
      if (error) throw error;
      setModalOpen(false);
      setForm({ title: '', date: getThaiTodayStr(), host: '', games: '' });
      setNotice({ tone: 'success', text: 'เพิ่มแผนกิจกรรมนันทนาการเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updateEventStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('recreation_events').update({ status }).eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const removeEv = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('recreation_events').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบกิจกรรมไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายนันทนาการ..." />;

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }}>
      <PageHeader
        icon={Music}
        eyebrow="RECREATION DEPARTMENT"
        title="ฝ่ายนันทนาการและเครือข่ายชุมชน"
        subtitle="วางแผนกิจกรรมสันทนาการ กีฬา เกม และกิจกรรมสร้างความสัมพันธ์ในโรงเรียน"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={14} /> เพิ่มกิจกรรมนันทนาการ
            </button>
          ) : null
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <SectionCard title="แผนกิจกรรมนันทนาการทั้งหมด">
        {events.length === 0 ? (
          <EmptyState icon={Music} title="ยังไม่มีแผนกิจกรรมนันทนาการ" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {events.map((ev) => {
              const gamesText = formatGamesList(ev.games);
              return (
                <div key={ev.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 14.5 }}>{ev.title}</strong>
                      <StatusBadge tone={ev.status === 'done' ? 'emerald' : 'purple'}>{ev.status === 'done' ? 'จัดเสร็จแล้ว' : 'วางแผน'}</StatusBadge>
                    </div>
                    <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>วันที่ {ev.date || '-'} • ผู้รับผิดชอบ/พิธีกร: {ev.host || '-'}</div>
                    {gamesText && <div style={{ fontSize: 13, marginTop: 6, color: '#3f3f46' }}>กิจกรรม/เกม: {gamesText}</div>}
                  </div>
                {canManage && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <select
                      className="input"
                      aria-label={`สถานะกิจกรรม ${ev.title || ''}`}
                      disabled={busy}
                      value={ev.status === 'done' ? 'done' : 'planned'}
                      onChange={(e) => updateEventStatus(ev.id, e.target.value)}
                      style={{
                        width: 'auto',
                        minWidth: 132,
                        padding: '5px 32px 5px 10px',
                        fontSize: 12.5,
                        fontWeight: 700,
                        backgroundColor: ev.status === 'done' ? '#f0fdf4' : '#faf5ff',
                        borderColor: ev.status === 'done' ? '#86efac' : '#d8b4fe',
                        color: ev.status === 'done' ? '#15803d' : '#6b21a8',
                      }}
                    >
                      <option value="planned">วางแผน</option>
                      <option value="done">จัดเสร็จแล้ว</option>
                    </select>
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeEv(ev.id)}>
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="เพิ่มกิจกรรมนันทนาการ" width={480}>
        <form onSubmit={addEvent} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่อกิจกรรม" required><input className="input" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="วันที่จัด"><input className="input" type="date" value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} /></Field>
            <Field label="พิธีกร / ผู้รับผิดชอบ"><input className="input" value={form.host} onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))} /></Field>
          </div>
          <Field label="รายละเอียดเกม / กิจกรรม"><textarea className="input" rows={3} value={form.games} onChange={(e) => setForm((p) => ({ ...p, games: e.target.value }))} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
