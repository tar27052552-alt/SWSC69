import { useEffect, useState, useCallback } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import {
  PageHeader, SectionCard, StatusBadge, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

export default function SuggestionsPage() {
  const { user, isAdmin, isPresident } = useAuth();
  const canReadAll = Boolean(isAdmin || isPresident);

  const [loading, setLoading] = useState(canReadAll);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ type: 'เสนอแนะกิจกรรม', message: '', anonymous: false });

  const loadSuggestions = useCallback(async () => {
    if (!canReadAll) return;
    try {
      const { data } = await supabase.from('suggestions').select('*').order('created_at', { ascending: false }).limit(100);
      setList(data || []);
    } finally {
      setLoading(false);
    }
  }, [canReadAll]);

  useEffect(() => {
    if (!canReadAll) return undefined;
    const t = setTimeout(() => {
      loadSuggestions();
    }, 0);
    return () => clearTimeout(t);
  }, [canReadAll, loadSuggestions]);

  const submitSuggestion = async (e) => {
    e.preventDefault();
    if (!form.message.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.from('suggestions').insert({
        name: form.anonymous ? 'ไม่ประสงค์ออกนาม' : `${user?.name || ''}${user?.nickname ? ` (${user.nickname})` : ''}`,
        type: form.type,
        message: form.message.trim(),
      });
      if (error) throw error;
      setForm({ type: 'เสนอแนะกิจกรรม', message: '', anonymous: false });
      setNotice({ tone: 'success', text: 'ส่งข้อเสนอแนะเรียบร้อยแล้ว ขอบคุณสำหรับความคิดเห็นครับ' });
      if (canReadAll) await loadSuggestions();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งข้อเสนอแนะไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const deleteSuggestion = async (id) => {
    if (!canReadAll) return;
    setBusy(true);
    try {
      await supabase.from('suggestions').delete().eq('id', id);
      await loadSuggestions();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <PageHeader
        icon={MessageSquare}
        eyebrow="SUGGESTION BOX"
        title="กล่องข้อเสนอแนะ"
        subtitle="ส่งความคิดเห็น ข้อเสนอแนะ หรือแจ้งปัญหาภายในสภานักเรียนถึงประธานและผู้ดูแลระบบ"
      />

      {notice && <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</InlineAlert>}

      <SectionCard title="ส่งข้อเสนอแนะใหม่" subtitle="เลือกหมวดหมู่และพิมพ์รายละเอียดที่ต้องการแจ้งถึงทีมบริหารสภานักเรียน">
        <form onSubmit={submitSuggestion} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field label="หมวดหมู่">
            <select className="input" value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}>
              <option value="เสนอแนะกิจกรรม">เสนอแนะกิจกรรม</option>
              <option value="ปรับปรุงการทำงานสภา">ปรับปรุงการทำงานสภา</option>
              <option value="แจ้งปัญหาระบบเว็บ">แจ้งปัญหาระบบเว็บ</option>
              <option value="อื่นๆ">อื่นๆ</option>
            </select>
          </Field>
          <Field label="ข้อความ / รายละเอียด" required>
            <textarea className="input" rows={4} value={form.message} onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))} placeholder="พิมพ์ข้อเสนอแนะของคุณที่นี่..." required />
          </Field>
          <label className="swsc-checkbox-card">
            <input type="checkbox" checked={form.anonymous} onChange={(e) => setForm((p) => ({ ...p, anonymous: e.target.checked }))} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e0a2e' }}>ส่งแบบไม่ประสงค์ออกนาม</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>ซ่อนชื่อและชื่อเล่นผู้ส่งออกจากรายการข้อเสนอแนะ</div>
            </div>
          </label>
          <div className="swsc-form-footer">
            <span style={{ fontSize: 12, color: '#64748b' }}>ข้อความจะถูกส่งถึงประธานสภาและผู้ดูแลระบบโดยตรง</span>
            <div className="swsc-form-footer-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                onClick={() => setForm({ type: 'เสนอแนะกิจกรรม', message: '', anonymous: false })}
              >
                ล้างฟอร์ม
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Send size={14} /> {busy ? 'กำลังส่ง...' : 'ส่งข้อเสนอแนะ'}
              </button>
            </div>
          </div>
        </form>
      </SectionCard>

      {canReadAll && (
        <div style={{ marginTop: 18 }}>
          <SectionCard title="ข้อเสนอแนะทั้งหมด (สำหรับประธานสภา & ผู้ดูแลระบบ)">
            {loading ? (
              <LoadingSpinner />
            ) : list.length === 0 ? (
              <EmptyState icon={MessageSquare} title="ยังไม่มีข้อเสนอแนะ" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {list.map((item) => (
                  <div key={item.id} style={{ padding: 14, borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <StatusBadge tone="purple">{item.type || 'ทั่วไป'}</StatusBadge>
                        <strong style={{ fontSize: 13 }}>{item.name || 'ไม่ระบุชื่อ'}</strong>
                        <span style={{ fontSize: 11.5, color: '#71717a' }}>
                          {item.created_at ? new Date(item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>
                      <p style={{ fontSize: 13.5, color: '#27272a', margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{item.message}</p>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => deleteSuggestion(item.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
