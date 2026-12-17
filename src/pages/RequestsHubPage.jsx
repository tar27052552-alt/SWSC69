import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, Megaphone, Send, Warehouse, CheckCircle2, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { PageHeader, SectionCard, TabBar, StatusBadge, EmptyState, InlineAlert, Field, LoadingSpinner } from '../components/ui/CouncilUI';

const TABS = [
  { id: 'pr', label: 'ส่งข่าว PR', icon: Megaphone },
  { id: 'av', label: 'สั่งงานสื่อ AV', icon: Camera },
  { id: 'facilities', label: 'จองสถานที่ / อุปกรณ์', icon: Warehouse },
];

const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];

export default function RequestsHubPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = TABS.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : 'pr';
  const [tab, setTab] = useState(initialTab);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const [myPrNews, setMyPrNews] = useState([]);
  const [myAvTasks, setMyAvTasks] = useState([]);
  const [myFacReqs, setMyFacReqs] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);

  const [prForm, setPrForm] = useState({ headline: '', category: 'กิจกรรม', for_date: '', detail: '' });
  const [avForm, setAvForm] = useState({ title: '', type: 'กราฟิก/โปสเตอร์', platform: 'Instagram / Facebook', priority: 'normal', due_date: '', note: '' });
  const [facForm, setFacForm] = useState({ title: '', event_date: '', time: '', chairs: '0', tables: '0', other: '' });

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      const [prRes, avRes, facRes, eqRes] = await Promise.all([
        supabase.from('pr_news').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('av_tasks').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('facilities_requests').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('facilities_equipment').select('*').order('name', { ascending: true }),
      ]);
      const myName = user.name || '';
      const myNick = user.nickname || '';
      const isMine = (val) => val && (String(val) === String(user.id) || String(val).includes(myName) || (myNick && String(val).includes(myNick)));
      setMyPrNews((prRes.data || []).filter((r) => r.submitter === user.nickname || String(r.submitter) === String(user.id)));
      setMyAvTasks((avRes.data || []).filter((r) => isMine(r.note) || isMine(r.assignee)));
      setMyFacReqs((facRes.data || []).filter((r) => isMine(r.requester)));
      setEquipmentList(eqRes.data || []);
    } catch {
      // empty state fallback
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const submitPr = async (e) => {
    e.preventDefault();
    if (!prForm.headline.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const targetDate = prForm.for_date || new Date().toISOString().slice(0, 10);
      const dayName = TH_DAYS[new Date(`${targetDate}T00:00:00`).getDay()] || '';
      const { error } = await supabase.from('pr_news').insert({
        headline: prForm.headline.trim(),
        category: prForm.category,
        for_date: targetDate,
        for_day: dayName,
        detail: prForm.detail.trim(),
        submitter: user.nickname || String(user.id),
        status: 'pending',
        submitted_at: new Date().toISOString(),
      });
      if (error) throw error;
      setPrForm({ headline: '', category: 'กิจกรรม', for_date: '', detail: '' });
      setNotice({ tone: 'success', text: 'ส่งข่าวให้ฝ่ายประชาสัมพันธ์เรียบร้อยแล้ว' });
      await loadAll();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งข่าวไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const submitAv = async (e) => {
    e.preventDefault();
    if (!avForm.title.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const requesterTag = `[ผู้ขอ: ${user.nickname || user.name}]`;
      const fullNote = avForm.note.trim() ? `${requesterTag}\n${avForm.note.trim()}` : requesterTag;
      const { error } = await supabase.from('av_tasks').insert({
        title: avForm.title.trim(),
        type: avForm.type,
        platform: avForm.platform || 'ทั่วไป',
        priority: avForm.priority,
        assignee: '',
        due_date: avForm.due_date || '',
        note: fullNote,
        status: 'backlog',
      });
      if (error) throw error;
      setAvForm({ title: '', type: 'กราฟิก/โปสเตอร์', platform: 'Instagram / Facebook', priority: 'normal', due_date: '', note: '' });
      setNotice({ tone: 'success', text: 'ส่งคำสั่งงานสื่อให้ฝ่ายโสตทัศนศึกษาเรียบร้อยแล้ว' });
      await loadAll();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งคำสั่งงานสื่อไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const submitFacilities = async (e) => {
    e.preventDefault();
    if (!facForm.title.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.from('facilities_requests').insert({
        title: facForm.title.trim(),
        requester: user.nickname || user.name || '',
        event_date: facForm.event_date || new Date().toISOString().slice(0, 10),
        time: facForm.time.trim() || '-',
        chairs: Number(facForm.chairs || 0),
        tables: Number(facForm.tables || 0),
        other: facForm.other.trim(),
        status: 'pending',
      });
      if (error) throw error;
      setFacForm({ title: '', event_date: '', time: '', chairs: '0', tables: '0', other: '' });
      setNotice({ tone: 'success', text: 'ส่งคำขอจัดเตรียมสถานที่/อุปกรณ์ให้ฝ่ายอาคารสถานที่เรียบร้อยแล้ว' });
      await loadAll();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งคำขอไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const renderStatus = (status) => {
    if (['approved', 'done', 'completed', 'published', 'returned'].includes(status)) {
      return <StatusBadge tone="emerald"><CheckCircle2 size={12} /> อนุมัติ / เสร็จสิ้น</StatusBadge>;
    }
    if (['rejected', 'cancelled'].includes(status)) {
      return <StatusBadge tone="rose">ไม่อนุมัติ / ยกเลิก</StatusBadge>;
    }
    return <StatusBadge tone="amber"><Clock size={12} /> รอดำเนินการ</StatusBadge>;
  };

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }}>
      <PageHeader
        icon={Send}
        eyebrow="MEMBER REQUEST HUB"
        title="ศูนย์ส่งคำขอข้ามฝ่าย"
        subtitle="ส่งข่าวประชาสัมพันธ์ สั่งงานสื่อ AV หรือจองสถานที่/ยืมอุปกรณ์อาคารสถานที่ได้ครบในที่เดียว"
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <TabBar tabs={TABS} active={tab} onChange={handleTabChange} />

      <div style={{ marginTop: 16 }}>
        {tab === 'pr' && (
          <SectionCard title="ส่งข่าวให้ฝ่ายประชาสัมพันธ์ (PR)" subtitle="สำหรับแจ้งข่าวกิจกรรม ประกาศ หรือเนื้อหาที่ต้องการประชาสัมพันธ์">
            <form onSubmit={submitPr} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="swsc-form-grid">
                <Field label="หัวข้อข่าว / กิจกรรม" required className="swsc-form-full">
                  <input className="input" value={prForm.headline} onChange={(e) => setPrForm((p) => ({ ...p, headline: e.target.value }))} placeholder="เช่น ประชาสัมพันธ์กิจกรรมวันไหว้ครู" required />
                </Field>
                <Field label="หมวดหมู่ข่าว">
                  <select className="input" value={prForm.category} onChange={(e) => setPrForm((p) => ({ ...p, category: e.target.value }))}>
                    <option value="กิจกรรม">กิจกรรม</option>
                    <option value="ประกาศทั่วไป">ประกาศทั่วไป</option>
                    <option value="วิชาการ">วิชาการ</option>
                    <option value="กีฬา/นันทนาการ">กีฬา/นันทนาการ</option>
                  </select>
                </Field>
                <Field label="วันที่เผยแพร่ / กิจกรรม">
                  <input className="input" type="date" value={prForm.for_date} onChange={(e) => setPrForm((p) => ({ ...p, for_date: e.target.value }))} />
                </Field>
                <Field label="รายละเอียด / ข้อมูลที่ต้องการสื่อสาร" className="swsc-form-full">
                  <textarea className="input" rows={4} value={prForm.detail} onChange={(e) => setPrForm((p) => ({ ...p, detail: e.target.value }))} placeholder="ระบุวัน เวลา สถานที่ ผู้เข้าร่วม และลิงก์รูปภาพ (ถ้ามี)" />
                </Field>
              </div>
              <div className="swsc-form-footer">
                <span style={{ fontSize: 12, color: '#64748b' }}>คำขอจะถูกส่งเข้าคิวงานฝ่ายประชาสัมพันธ์ทันที</span>
                <div className="swsc-form-footer-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setPrForm({ headline: '', category: 'กิจกรรม', detail: '', for_date: '' })}
                  >
                    ล้างฟอร์ม
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <Send size={15} /> {busy ? 'กำลังส่ง...' : 'ส่งข่าวให้ฝ่าย PR'}
                  </button>
                </div>
              </div>
            </form>
          </SectionCard>
        )}

        {tab === 'av' && (
          <SectionCard title="สั่งงานสื่อให้ฝ่ายโสตทัศนศึกษา (AV)" subtitle="ขอออกแบบโปสเตอร์ ถ่ายภาพ ตัดต่อวิดีโอ หรือคุมเครื่องเสียง">
            <form onSubmit={submitAv} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="swsc-form-grid-3">
                <Field label="ชื่องาน" required className="swsc-form-full">
                  <input className="input" value={avForm.title} onChange={(e) => setAvForm((p) => ({ ...p, title: e.target.value }))} placeholder="เช่น โปสเตอร์รับสมัครจิตอาสา" required />
                </Field>
                <Field label="ประเภทงาน">
                  <select className="input" value={avForm.type} onChange={(e) => setAvForm((p) => ({ ...p, type: e.target.value }))}>
                    <option value="กราฟิก/โปสเตอร์">ออกแบบกราฟิก / โปสเตอร์</option>
                    <option value="ถ่ายภาพ">ถ่ายภาพกิจกรรม</option>
                    <option value="วิดีโอ/ตัดต่อ">ถ่าย / ตัดต่อวิดีโอ</option>
                    <option value="เครื่องเสียง">คุมระบบเสียง / เวที</option>
                  </select>
                </Field>
                <Field label="ความเร่งด่วน">
                  <select className="input" value={avForm.priority} onChange={(e) => setAvForm((p) => ({ ...p, priority: e.target.value }))}>
                    <option value="normal">ปกติ</option>
                    <option value="high">ด่วน</option>
                    <option value="urgent">ด่วนมาก</option>
                  </select>
                </Field>
                <Field label="กำหนดส่ง (Deadline)">
                  <input className="input" type="date" value={avForm.due_date} onChange={(e) => setAvForm((p) => ({ ...p, due_date: e.target.value }))} />
                </Field>
                <Field label="บรีฟ / รายละเอียดงาน" className="swsc-form-full">
                  <textarea className="input" rows={4} value={avForm.note} onChange={(e) => setAvForm((p) => ({ ...p, note: e.target.value }))} placeholder="ระบุขนาดไฟล์ ข้อความที่ต้องใส่ หรือโทนสีที่ต้องการ" />
                </Field>
              </div>
              <div className="swsc-form-footer">
                <span style={{ fontSize: 12, color: '#64748b' }}>คำสั่งงานจะแสดงในกระดานงานของฝ่ายโสตทัศนศึกษา</span>
                <div className="swsc-form-footer-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setAvForm({ title: '', type: 'กราฟิก/โปสเตอร์', platform: 'Instagram / Facebook', priority: 'normal', due_date: '', note: '' })}
                  >
                    ล้างฟอร์ม
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <Send size={15} /> {busy ? 'กำลังส่ง...' : 'ส่งคำสั่งงานให้ฝ่าย AV'}
                  </button>
                </div>
              </div>
            </form>
          </SectionCard>
        )}

        {tab === 'facilities' && (
          <SectionCard title="จองสถานที่ / ยืมอุปกรณ์ (ฝ่ายอาคารสถานที่)" subtitle="แจ้งขอยืมโต๊ะ เก้าอี้ เต็นท์ หรือจัดเตรียมสถานที่">
            <form onSubmit={submitFacilities} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="swsc-form-grid">
                <Field label="ชื่องาน / สถานที่" required className="swsc-form-full">
                  <input className="input" value={facForm.title} onChange={(e) => setFacForm((p) => ({ ...p, title: e.target.value }))} placeholder="เช่น จัดโต๊ะลงทะเบียนหน้าเสาธง" required />
                </Field>
                <Field label="วันที่ใช้งาน">
                  <input className="input" type="date" value={facForm.event_date} onChange={(e) => setFacForm((p) => ({ ...p, event_date: e.target.value }))} />
                </Field>
                <Field label="ช่วงเวลา">
                  <input className="input" value={facForm.time} onChange={(e) => setFacForm((p) => ({ ...p, time: e.target.value }))} placeholder="เช่น 07:30 - 12:00" />
                </Field>
                <Field label="จำนวนเก้าอี้">
                  <input className="input" type="number" min="0" value={facForm.chairs} onChange={(e) => setFacForm((p) => ({ ...p, chairs: e.target.value }))} />
                </Field>
                <Field label="จำนวนโต๊ะ">
                  <input className="input" type="number" min="0" value={facForm.tables} onChange={(e) => setFacForm((p) => ({ ...p, tables: e.target.value }))} />
                </Field>
                <Field
                  label="อุปกรณ์เพิ่มเติม"
                  className="swsc-form-full"
                  hint={equipmentList.length ? `อุปกรณ์ในคลัง: ${equipmentList.map((e) => `${e.name} (${e.available}/${e.total})`).join(', ')}` : undefined}
                >
                  <input className="input" value={facForm.other} onChange={(e) => setFacForm((p) => ({ ...p, other: e.target.value }))} placeholder="เช่น ปลั๊กพ่วง 2 ตัว, ป้ายตั้งโต๊ะ" />
                </Field>
              </div>
              <div className="swsc-form-footer">
                <span style={{ fontSize: 12, color: '#64748b' }}>กรุณาส่งคำขอล่วงหน้าอย่างน้อย 1 วันเพื่อให้ฝ่ายอาคารฯ เตรียมอุปกรณ์</span>
                <div className="swsc-form-footer-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setFacForm({ title: '', event_date: '', time: '', chairs: 0, tables: 0, other: '' })}
                  >
                    ล้างฟอร์ม
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <Send size={15} /> {busy ? 'กำลังส่ง...' : 'ส่งคำขอฝ่ายอาคารฯ'}
                  </button>
                </div>
              </div>
            </form>
          </SectionCard>
        )}
      </div>

      <div style={{ marginTop: 18 }}>
        <SectionCard title="รายการคำขอล่าสุดของฉัน">
          {loading ? (
            <LoadingSpinner />
          ) : (() => {
            const list = tab === 'pr' ? myPrNews : tab === 'av' ? myAvTasks : myFacReqs;
            if (!list.length) {
              return <EmptyState icon={Send} title="ยังไม่มีคำขอในหมวดนี้" description="กรอกแบบฟอร์มด้านบนเพื่อส่งคำขอให้ฝ่ายที่รับผิดชอบได้เลย" />;
            }
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {list.map((item) => (
                  <div key={item.id} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#1e0a2e' }}>{item.headline || item.title || '-'}</div>
                      <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                        {item.due_date ? `กำหนดส่ง ${item.due_date} • ` : ''}
                        {item.event_date ? `วันที่ใช้ ${item.event_date} • ` : ''}
                        {item.for_date ? `วันที่เผยแพร่ ${item.for_date} • ` : ''}
                        {item.created_at ? new Date(item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : ''}
                      </div>
                    </div>
                    {renderStatus(item.status)}
                  </div>
                ))}
              </div>
            );
          })()}
        </SectionCard>
      </div>
    </div>
  );
}
