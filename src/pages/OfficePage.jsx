import { useEffect, useState, useCallback } from 'react';
import { Building, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, SectionCard, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

export default function OfficePage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 4);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [logs, setLogs] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ date: getThaiTodayStr(), time: '12:00 - 13:00', by: '', purpose: '', clean: true });

  const loadData = useCallback(async () => {
    try {
      const { data } = await supabase.from('office_usage_log').select('*').order('created_at', { ascending: false }).limit(80);
      setLogs(data || []);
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

  const addLog = async (e) => {
    e.preventDefault();
    if (!canManage || !form.purpose.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('office_usage_log').insert({
        date: form.date,
        time: form.time.trim(),
        by: form.by.trim() || user.nickname || user.name,
        purpose: form.purpose.trim(),
        clean: Boolean(form.clean),
      });
      if (error) throw error;
      setModalOpen(false);
      setForm({ date: getThaiTodayStr(), time: '12:00 - 13:00', by: '', purpose: '', clean: true });
      setNotice({ tone: 'success', text: 'บันทึกการใช้ห้องสำนักงานสภาเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const removeLog = async (id) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('office_usage_log').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบบันทึกไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายสำนักงาน..." />;

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }}>
      <PageHeader
        icon={Building}
        eyebrow="OFFICE DEPARTMENT"
        title="ฝ่ายสำนักงานคณะกรรมการสภานักเรียน"
        subtitle="บันทึกการใช้ห้องสภา การเข้า-ออก และตรวจความเรียบร้อยหลังใช้งาน"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={14} /> บันทึกการใช้ห้อง
            </button>
          ) : null
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <SectionCard title="ประวัติการใช้ห้องสภาและอุปกรณ์สำนักงาน">
        {logs.length === 0 ? (
          <EmptyState icon={Building} title="ยังไม่มีบันทึกการใช้ห้อง" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {logs.map((row) => (
              <div key={row.id} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: 14 }}>{row.purpose}</strong>
                  <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                    {row.date} • {row.time || '-'} • ผู้ใช้: {row.by || '-'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StatusBadge tone={row.clean ? 'emerald' : 'amber'}>
                    {row.clean ? <><CheckCircle2 size={12} /> เก็บเรียบร้อย</> : 'รอตรวจความสะอาด'}
                  </StatusBadge>
                  {canManage && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeLog(row.id)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="บันทึกการใช้ห้องสภา" width={460}>
        <form onSubmit={addLog} style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="วันที่"><input className="input" type="date" value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} /></Field>
            <Field label="ช่วงเวลา"><input className="input" value={form.time} onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))} /></Field>
          </div>
          <Field label="ผู้ขอใช้ห้อง / ฝ่าย"><input className="input" value={form.by} onChange={(e) => setForm((p) => ({ ...p, by: e.target.value }))} placeholder={user?.nickname || user?.name} /></Field>
          <Field label="วัตถุประสงค์การใช้งาน" required><input className="input" value={form.purpose} onChange={(e) => setForm((p) => ({ ...p, purpose: e.target.value }))} required /></Field>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
            <input type="checkbox" checked={form.clean} onChange={(e) => setForm((p) => ({ ...p, clean: e.target.checked }))} />
            เก็บความสะอาดและปิดไฟ/แอร์เรียบร้อยแล้ว
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
