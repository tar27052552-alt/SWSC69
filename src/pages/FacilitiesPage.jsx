import { useEffect, useState, useCallback } from 'react';
import { Warehouse, Package, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import {
  PageHeader, SectionCard, TabBar, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'requests', label: 'คำขอจองสถานที่ / ยืมอุปกรณ์', icon: ClipboardList },
  { id: 'equipment', label: 'คลังอุปกรณ์อาคารสถานที่', icon: Package },
];

export default function FacilitiesPage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 8);
  const [tab, setTab] = useState('requests');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [requests, setRequests] = useState([]);
  const [equipment, setEquipment] = useState([]);

  const [eqModal, setEqModal] = useState(false);
  const [eqForm, setEqForm] = useState({ name: '', total: '1', available: '1' });

  const loadData = useCallback(async () => {
    try {
      const [reqRes, eqRes] = await Promise.all([
        supabase.from('facilities_requests').select('*').order('created_at', { ascending: false }).limit(80),
        supabase.from('facilities_equipment').select('*').order('name', { ascending: true }),
      ]);
      setRequests(reqRes.data || []);
      setEquipment(eqRes.data || []);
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

  const updateReqStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('facilities_requests').update({ status }).eq('id', id);
      if (error) throw error;
      setNotice({ tone: 'success', text: 'อัปเดตสถานะคำขอเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const addEquipment = async (e) => {
    e.preventDefault();
    if (!canManage || !eqForm.name.trim()) return;
    setBusy(true);
    try {
      const total = Math.max(0, Number(eqForm.total || 0));
      const available = Math.min(total, Math.max(0, Number(eqForm.available || total)));
      const { error } = await supabase.from('facilities_equipment').insert({
        name: eqForm.name.trim(),
        total,
        available,
      });
      if (error) throw error;
      setEqModal(false);
      setEqForm({ name: '', total: '1', available: '1' });
      setNotice({ tone: 'success', text: 'เพิ่มรายการอุปกรณ์ในคลังเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const adjustAvailable = async (eq, delta) => {
    if (!canManage) return;
    const next = Math.max(0, Math.min(Number(eq.total || 0), Number(eq.available || 0) + delta));
    setBusy(true);
    try {
      const { error } = await supabase.from('facilities_equipment').update({ available: next }).eq('id', eq.id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปเดตจำนวนอุปกรณ์ไม่สำเร็จ' });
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

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายอาคารสถานที่..." />;

  const pendingReqs = requests.filter((r) => r.status === 'pending').length;

  return (
    <div style={{ maxWidth: 1060, margin: '0 auto' }}>
      <PageHeader
        icon={Warehouse}
        eyebrow="FACILITIES DEPARTMENT"
        title="ฝ่ายอาคารสถานที่และศาสนพิธี"
        subtitle="จัดการคลังอุปกรณ์และรับคำขอจองสถานที่/ยืมอุปกรณ์จากศูนย์ส่งคำขอ"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setEqModal(true)}>
              <Plus size={14} /> เพิ่มอุปกรณ์เข้าคลัง
            </button>
          ) : null
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}
      <TabBar tabs={TABS.map((t) => (t.id === 'requests' ? { ...t, badge: pendingReqs } : t))} active={tab} onChange={setTab} />

      <div style={{ marginTop: 16 }}>
        {tab === 'requests' && (
          <SectionCard title="คำขอจองสถานที่ / ยืมอุปกรณ์">
            {requests.length === 0 ? (
              <EmptyState icon={ClipboardList} title="ยังไม่มีคำขอเข้ามา" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {requests.map((r) => (
                  <div key={r.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14.5 }}>{r.title}</strong>
                        <StatusBadge tone={r.status === 'returned' || r.status === 'approved' ? 'emerald' : r.status === 'rejected' ? 'rose' : 'amber'}>
                          {r.status === 'approved' ? 'อนุมัติแล้ว' : r.status === 'returned' ? 'คืนของแล้ว' : r.status === 'rejected' ? 'ไม่อนุมัติ' : 'รอตรวจ'}
                        </StatusBadge>
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        ผู้ขอ: {r.requester || '-'} • วันที่ {r.event_date || '-'} ({r.time || '-'}) • เก้าอี้ {r.chairs || 0} / โต๊ะ {r.tables || 0}
                      </div>
                      {r.other && <div style={{ fontSize: 13, marginTop: 4, color: '#3f3f46' }}>เพิ่มเติม: {r.other}</div>}
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          aria-label={`สถานะคำขอ ${r.title || ''}`}
                          disabled={busy}
                          value={r.status || 'pending'}
                          onChange={(e) => updateReqStatus(r.id, e.target.value)}
                          style={{
                            width: 'auto',
                            minWidth: 132,
                            padding: '5px 32px 5px 10px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            backgroundColor: r.status === 'approved' || r.status === 'returned' ? '#f0fdf4' : r.status === 'rejected' ? '#fef2f2' : '#fffbeb',
                            borderColor: r.status === 'approved' || r.status === 'returned' ? '#86efac' : r.status === 'rejected' ? '#fecaca' : '#fcd34d',
                            color: r.status === 'approved' || r.status === 'returned' ? '#15803d' : r.status === 'rejected' ? '#b91c1c' : '#b45309',
                          }}
                        >
                          <option value="pending">รอตรวจ</option>
                          <option value="approved">อนุมัติแล้ว</option>
                          <option value="returned">คืนของแล้ว</option>
                          <option value="rejected">ไม่อนุมัติ</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('facilities_requests', r.id)}>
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

        {tab === 'equipment' && (
          <SectionCard title="รายการอุปกรณ์ในคลัง">
            {equipment.length === 0 ? (
              <EmptyState icon={Package} title="ยังไม่มีรายการอุปกรณ์ในคลัง" />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {equipment.map((eq) => (
                  <div key={eq.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#fff', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 14 }}>{eq.name}</strong>
                      <StatusBadge tone={Number(eq.available) > 0 ? 'emerald' : 'rose'}>
                        ว่าง {eq.available}/{eq.total}
                      </StatusBadge>
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => adjustAvailable(eq, -1)}>-1</button>
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => adjustAvailable(eq, 1)}>+1</button>
                        </div>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('facilities_equipment', eq.id)}>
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
      </div>

      <Modal open={eqModal} onClose={() => setEqModal(false)} title="เพิ่มอุปกรณ์เข้าคลัง" width={420}>
        <form onSubmit={addEquipment} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่ออุปกรณ์" required><input className="input" value={eqForm.name} onChange={(e) => setEqForm((p) => ({ ...p, name: e.target.value }))} required /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="จำนวนทั้งหมด"><input className="input" type="number" min="1" value={eqForm.total} onChange={(e) => setEqForm((p) => ({ ...p, total: e.target.value, available: e.target.value }))} /></Field>
            <Field label="จำนวนที่ว่าง"><input className="input" type="number" min="0" value={eqForm.available} onChange={(e) => setEqForm((p) => ({ ...p, available: e.target.value }))} /></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setEqModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>เพิ่มอุปกรณ์</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
