import { useEffect, useState, useCallback } from 'react';
import { HandHeart, Coffee, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, SectionCard, TabBar, StatusBadge, Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'guests', label: 'รายชื่อแขก / วิทยากร', icon: HandHeart },
  { id: 'breaks', label: 'จัดเบรก / อาหารว่าง', icon: Coffee },
];

const parseBreakItems = (text) =>
  String(text || '')
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const formatBreakItems = (items) => {
  if (Array.isArray(items)) {
    const parts = items
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const name = item.name ?? item.title ?? item.label ?? '';
          if (name) {
            return item.qty != null && item.qty !== '' ? `${name} (${item.qty})` : String(name);
          }
          return Object.values(item).filter((v) => v != null && v !== '').join(' ');
        }
        return item != null ? String(item) : '';
      })
      .filter(Boolean);
    return parts.length ? parts.join(', ') : '-';
  }
  if (typeof items === 'string') return items.trim() || '-';
  if (items && typeof items === 'object') {
    const parts = Object.values(items).filter((v) => v != null && v !== '').map(String);
    return parts.length ? parts.join(', ') : '-';
  }
  return '-';
};

export default function ReceptionPage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 10);
  const [tab, setTab] = useState('guests');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [guests, setGuests] = useState([]);
  const [breaks, setBreaks] = useState([]);

  const [guestModal, setGuestModal] = useState(false);
  const [guestForm, setGuestForm] = useState({ name: '', role: '', org: '', event: '', date: getThaiTodayStr(), gift: false, meal: false });
  const [breakModal, setBreakModal] = useState(false);
  const [breakForm, setBreakForm] = useState({ event: '', date: getThaiTodayStr(), items: '', budget: '0' });

  const loadData = useCallback(async () => {
    try {
      const [gRes, bRes] = await Promise.all([
        supabase.from('reception_guests').select('*').order('date', { ascending: false }).limit(80),
        supabase.from('reception_breaks').select('*').order('date', { ascending: false }).limit(80),
      ]);
      setGuests(gRes.data || []);
      setBreaks(bRes.data || []);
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

  const addGuest = async (e) => {
    e.preventDefault();
    if (!canManage || !guestForm.name.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('reception_guests').insert({
        name: guestForm.name.trim(),
        role: guestForm.role.trim(),
        org: guestForm.org.trim(),
        event: guestForm.event.trim(),
        date: guestForm.date,
        gift: Boolean(guestForm.gift),
        meal: Boolean(guestForm.meal),
      });
      if (error) throw error;
      setGuestModal(false);
      setGuestForm({ name: '', role: '', org: '', event: '', date: getThaiTodayStr(), gift: false, meal: false });
      setNotice({ tone: 'success', text: 'บันทึกรายชื่อแขก/วิทยากรเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const addBreak = async (e) => {
    e.preventDefault();
    if (!canManage || !breakForm.event.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('reception_breaks').insert({
        event: breakForm.event.trim(),
        date: breakForm.date,
        items: parseBreakItems(breakForm.items),
        budget: Number(breakForm.budget || 0),
        status: 'pending',
      });
      if (error) throw error;
      setBreakModal(false);
      setBreakForm({ event: '', date: getThaiTodayStr(), items: '', budget: '0' });
      setNotice({ tone: 'success', text: 'บันทึกรายการจัดเบรกเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const updateBreakStatus = async (id, status) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('reception_breaks').update({ status }).eq('id', id);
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

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายปฏิคม..." />;

  return (
    <div style={{ maxWidth: 1020, margin: '0 auto' }}>
      <PageHeader
        icon={HandHeart}
        eyebrow="RECEPTION DEPARTMENT"
        title="ฝ่ายปฏิคม"
        subtitle="บันทึกการต้อนรับแขก วิทยากร ของที่ระลึก และการจัดเบรก/อาหารว่าง"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => (tab === 'guests' ? setGuestModal(true) : setBreakModal(true))}>
              <Plus size={14} /> {tab === 'guests' ? 'เพิ่มรายชื่อแขก' : 'เพิ่มรายการจัดเบรก'}
            </button>
          ) : null
        }
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}
      <TabBar tabs={TABS} active={tab} onChange={setTab} />

      <div style={{ marginTop: 16 }}>
        {tab === 'guests' && (
          <SectionCard title="รายชื่อแขก / วิทยากรที่ต้อนรับ">
            {guests.length === 0 ? (
              <EmptyState icon={HandHeart} title="ยังไม่มีรายชื่อแขก" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {guests.map((g) => (
                  <div key={g.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14.5 }}>{g.name}</strong>
                        {g.role ? <StatusBadge tone="purple">{g.role}</StatusBadge> : null}
                        {g.gift ? <StatusBadge tone="emerald">รับของที่ระลึก</StatusBadge> : null}
                        {g.meal ? <StatusBadge tone="amber">รับอาหาร</StatusBadge> : null}
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        {g.org || '-'} • งาน: {g.event || '-'} • วันที่ {g.date || '-'}
                      </div>
                    </div>
                    {canManage && (
                      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('reception_guests', g.id)}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'breaks' && (
          <SectionCard title="รายการจัดเบรก / อาหารว่าง">
            {breaks.length === 0 ? (
              <EmptyState icon={Coffee} title="ยังไม่มีรายการจัดเบรก" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {breaks.map((b) => (
                  <div key={b.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14.5 }}>{b.event}</strong>
                        <StatusBadge tone={b.status === 'done' ? 'emerald' : 'amber'}>{b.status === 'done' ? 'จัดเสร็จแล้ว' : 'รอจัดเตรียม'}</StatusBadge>
                      </div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 3 }}>
                        วันที่ {b.date || '-'} • รายการ: {formatBreakItems(b.items)} • งบ: {Number(b.budget || 0).toLocaleString()} ฿
                      </div>
                    </div>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          aria-label={`สถานะการจัดเบรก ${b.event || ''}`}
                          disabled={busy}
                          value={b.status === 'done' ? 'done' : 'pending'}
                          onChange={(e) => updateBreakStatus(b.id, e.target.value)}
                          style={{
                            width: 'auto',
                            minWidth: 132,
                            padding: '5px 32px 5px 10px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            backgroundColor: b.status === 'done' ? '#f0fdf4' : '#fffbeb',
                            borderColor: b.status === 'done' ? '#86efac' : '#fcd34d',
                            color: b.status === 'done' ? '#15803d' : '#b45309',
                          }}
                        >
                          <option value="pending">รอจัดเตรียม</option>
                          <option value="done">จัดเสร็จแล้ว</option>
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => removeRow('reception_breaks', b.id)}>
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

      <Modal open={guestModal} onClose={() => setGuestModal(false)} title="เพิ่มรายชื่อแขก / วิทยากร" width={500}>
        <form onSubmit={addGuest} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่อ-สกุล แขก / วิทยากร" required><input className="input" value={guestForm.name} onChange={(e) => setGuestForm((p) => ({ ...p, name: e.target.value }))} required /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="ตำแหน่ง"><input className="input" value={guestForm.role} onChange={(e) => setGuestForm((p) => ({ ...p, role: e.target.value }))} /></Field>
            <Field label="หน่วยงาน"><input className="input" value={guestForm.org} onChange={(e) => setGuestForm((p) => ({ ...p, org: e.target.value }))} /></Field>
            <Field label="ชื่องาน"><input className="input" value={guestForm.event} onChange={(e) => setGuestForm((p) => ({ ...p, event: e.target.value }))} /></Field>
            <Field label="วันที่"><input className="input" type="date" value={guestForm.date} onChange={(e) => setGuestForm((p) => ({ ...p, date: e.target.value }))} /></Field>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', padding: '4px 0' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(guestForm.gift)} onChange={(e) => setGuestForm((p) => ({ ...p, gift: e.target.checked }))} />
              รับของที่ระลึก
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(guestForm.meal)} onChange={(e) => setGuestForm((p) => ({ ...p, meal: e.target.checked }))} />
              รับอาหาร / เครื่องดื่ม
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setGuestModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>

      <Modal open={breakModal} onClose={() => setBreakModal(false)} title="เพิ่มรายการจัดเบรก" width={460}>
        <form onSubmit={addBreak} style={{ display: 'grid', gap: 10 }}>
          <Field label="ชื่องาน / กิจกรรม" required><input className="input" value={breakForm.event} onChange={(e) => setBreakForm((p) => ({ ...p, event: e.target.value }))} required /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label="วันที่"><input className="input" type="date" value={breakForm.date} onChange={(e) => setBreakForm((p) => ({ ...p, date: e.target.value }))} /></Field>
            <Field label="งบประมาณ (บาท)"><input className="input" type="number" min="0" value={breakForm.budget} onChange={(e) => setBreakForm((p) => ({ ...p, budget: e.target.value }))} /></Field>
          </div>
          <Field label="รายการอาหารว่าง / เครื่องดื่ม"><textarea className="input" rows={2} value={breakForm.items} onChange={(e) => setBreakForm((p) => ({ ...p, items: e.target.value }))} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setBreakModal(false)}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>บันทึก</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
