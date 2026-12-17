import { useEffect, useState, useCallback } from 'react';
import { Banknote, QrCode, Upload, CheckCircle2, Clock, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { uploadFileToDrive } from '../lib/googleDriveUpload';
import promptpayQrUrl from '../assets/promptpay_qr.png';
import {
  PageHeader, StatGrid, StatCard, SectionCard, TabBar, StatusBadge,
  Modal, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const PROMPTPAY_ID = '0954181766';
const PROMPTPAY_NAME = 'น.ส. จันทมณี จันทร์แก้วปง';

const TABS = [
  { id: 'fines', label: 'ค่าปรับของฉัน', icon: Banknote },
  { id: 'fees', label: 'ค่าบำรุงสภาของฉัน', icon: Users },
];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

function isFinePending(fine) {
  return fine?.payment_status === 'slip_uploaded' || fine?.payment_status === 'pending_review';
}

export default function MyFinesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('fines');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [fines, setFines] = useState([]);
  const [fees, setFees] = useState([]);
  const [selectedFineIds, setSelectedFineIds] = useState([]);
  const [payModal, setPayModal] = useState(null); // { mode: 'fine'|'batch'|'fee', ids, title, amount }
  const [slipFile, setSlipFile] = useState(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [finesRes, feesRes] = await Promise.all([
        supabase.from('discipline_fines').select('*').eq('user_id', String(user.id)).order('created_at', { ascending: false }),
        supabase.rpc('get_my_finance_fees').then((r) => r).catch(() => ({ data: [] })),
      ]);
      setFines(finesRes.data || []);
      setFees(Array.isArray(feesRes.data) ? feesRes.data : []);
    } catch {
      // handled by empty state
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const getMyFeeState = (fee) => {
    const entry = fee?.payments?.[String(user?.id)];
    const paid = entry === true || entry?.paid === true;
    const slip = typeof entry === 'object' && entry !== null ? (entry.payment_slip || entry.slip || null) : null;
    return { paid, slip };
  };

  const unpaidFines = fines.filter((f) => !f.paid);
  const payableFines = unpaidFines.filter((f) => !isFinePending(f));
  const unpaidFees = fees.filter((f) => !getMyFeeState(f).paid);

  const toggleSelectFine = (id) => {
    setSelectedFineIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openPaySingleFine = (fine) => {
    setSlipFile(null);
    setPayModal({ mode: 'fine', ids: [fine.id], title: `${fine.violation} (${fine.date})`, amount: Number(fine.amount || 0) });
  };

  const openPayBatchFines = () => {
    const picked = payableFines.filter((f) => selectedFineIds.includes(f.id));
    if (!picked.length) return;
    const total = picked.reduce((s, f) => s + Number(f.amount || 0), 0);
    setSlipFile(null);
    setPayModal({ mode: 'batch', ids: picked.map((f) => f.id), title: `เหมาจ่ายค่าปรับ ${picked.length} รายการ`, amount: total });
  };

  const openPayFee = (fee) => {
    setSlipFile(null);
    setPayModal({ mode: 'fee', ids: [fee.id], title: fee.title, amount: Number(fee.amount || 0) });
  };

  const submitPaymentSlip = async () => {
    if (!payModal || !slipFile) {
      setNotice({ tone: 'error', text: 'กรุณาเลือกรูปสลิปการโอนเงินก่อนส่ง' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const base64DataUrl = await readFileAsDataUrl(slipFile);
      const uploaded = await uploadFileToDrive(base64DataUrl, `slip_${payModal.mode}_${Date.now()}_${user.nickname || 'member'}.jpg`, 'slips');
      const slipUrl = uploaded?.url || uploaded;

      if (payModal.mode === 'fine') {
        const { error } = await supabase.rpc('submit_my_fine_payment', {
          p_fine_id: payModal.ids[0],
          p_payment_slip: slipUrl,
        });
        if (error) throw error;
      } else if (payModal.mode === 'batch') {
        const { error } = await supabase.rpc('submit_my_fine_payments', {
          p_fine_ids: payModal.ids,
          p_payment_slip: slipUrl,
        });
        if (error) throw error;
      } else if (payModal.mode === 'fee') {
        const { error } = await supabase.rpc('submit_my_fee_payment', {
          p_fee_id: payModal.ids[0],
          p_payment_slip: slipUrl,
        });
        if (error) throw error;
      }

      setPayModal(null);
      setSlipFile(null);
      setSelectedFineIds([]);
      setNotice({ tone: 'success', text: 'ส่งสลิปชำระเงินเรียบร้อยแล้ว รอฝ่ายการเงินตรวจสอบและอนุมัติ' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดยอดค้างชำระของคุณ..." />;

  const totalFineOwed = unpaidFines.reduce((s, f) => s + Number(f.amount || 0), 0);
  const totalFeeOwed = unpaidFees.reduce((s, f) => s + Number(f.amount || 0), 0);
  const batchTotal = payableFines.filter((f) => selectedFineIds.includes(f.id)).reduce((s, f) => s + Number(f.amount || 0), 0);

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }}>
      <PageHeader
        icon={Banknote}
        eyebrow="MY PAYMENTS & FINES"
        title="ค่าปรับ & ค่าบำรุงของฉัน"
        subtitle="ตรวจสอบยอดค้างชำระ สแกน QR PromptPay และแนบสลิปทีละรายการหรือเหมาจ่ายได้ทันที"
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <StatGrid columns={3}>
        <StatCard icon={Banknote} label="ค่าปรับค้างชำระ" value={`${totalFineOwed.toLocaleString()} ฿`} sub={`${unpaidFines.length} รายการ`} tone={totalFineOwed > 0 ? 'rose' : 'emerald'} />
        <StatCard icon={Users} label="ค่าบำรุงสภาค้างชำระ" value={`${totalFeeOwed.toLocaleString()} ฿`} sub={`${unpaidFees.length} รอบ`} tone={totalFeeOwed > 0 ? 'gold' : 'emerald'} />
        <StatCard icon={CheckCircle2} label="รวมยอดค้างทั้งหมด" value={`${(totalFineOwed + totalFeeOwed).toLocaleString()} ฿`} tone={totalFineOwed + totalFeeOwed > 0 ? 'purple' : 'emerald'} />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <TabBar
          tabs={TABS.map((t) => ({ ...t, badge: t.id === 'fines' ? unpaidFines.length : unpaidFees.length }))}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div style={{ marginTop: 16 }}>
        {tab === 'fines' && (
          <SectionCard
            title="รายการค่าปรับทั้งหมดของฉัน"
            subtitle="ติ๊กเลือกหลายรายการเพื่อกด 'เหมาจ่ายในสลิปเดียว' ได้"
            actions={
              selectedFineIds.length > 0 ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={openPayBatchFines}>
                  <QrCode size={14} /> เหมาจ่าย {selectedFineIds.length} รายการ ({batchTotal.toLocaleString()} ฿)
                </button>
              ) : null
            }
          >
            {fines.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="ยอดเยี่ยม! คุณไม่มีประวัติค่าปรับ" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {fines.map((f) => {
                  const pending = isFinePending(f);
                  const canPay = !f.paid && !pending;
                  const checked = selectedFineIds.includes(f.id);
                  return (
                    <div
                      key={f.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: `1px solid ${checked ? '#7c3aed' : '#ede9fe'}`,
                        background: checked ? '#faf5ff' : '#fff',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {canPay && (
                          <input type="checkbox" checked={checked} onChange={() => toggleSelectFine(f.id)} style={{ width: 17, height: 17, accentColor: '#6b21a8' }} />
                        )}
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#1e0a2e' }}>{f.violation} — {Number(f.amount || 0).toLocaleString()} ฿</div>
                          <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                            วันที่ {f.date}{f.note ? ` • ${f.note}` : ''}
                          </div>
                        </div>
                      </div>
                      <div>
                        {f.paid ? (
                          <StatusBadge tone="emerald"><CheckCircle2 size={12} /> ชำระแล้ว</StatusBadge>
                        ) : pending ? (
                          <StatusBadge tone="amber"><Clock size={12} /> รอฝ่ายการเงินตรวจสลิป</StatusBadge>
                        ) : (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openPaySingleFine(f)}>
                            <QrCode size={13} /> ชำระเงิน
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'fees' && (
          <SectionCard title="รายการค่าบำรุงสภาของฉัน">
            {fees.length === 0 ? (
              <EmptyState icon={Users} title="ยังไม่มีรายการเรียกเก็บค่าบำรุงสภา" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {fees.map((fee) => {
                  const { paid, slip } = getMyFeeState(fee);
                  return (
                    <div key={fee.id} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid #ede9fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{fee.title}</div>
                        <div style={{ fontSize: 12.5, color: '#71717a' }}>ยอดชำระ {Number(fee.amount || 0).toLocaleString()} บาท</div>
                      </div>
                      {paid ? (
                        <StatusBadge tone="emerald"><CheckCircle2 size={12} /> ชำระแล้ว</StatusBadge>
                      ) : slip ? (
                        <StatusBadge tone="amber"><Clock size={12} /> รอฝ่ายการเงินตรวจสลิป</StatusBadge>
                      ) : (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openPayFee(fee)}>
                          <QrCode size={13} /> ชำระค่าบำรุง
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}
      </div>

      {/* PromptPay QR & Slip Upload Modal */}
      <Modal
        open={Boolean(payModal)}
        onClose={() => !busy && setPayModal(null)}
        title="ชำระเงินผ่าน PromptPay"
        subtitle={payModal?.title}
        width={460}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setPayModal(null)} disabled={busy}>ยกเลิก</button>
            <button type="button" className="btn btn-primary" onClick={submitPaymentSlip} disabled={busy || !slipFile}>
              <Upload size={14} /> {busy ? 'กำลังอัปโหลดสลิป...' : 'ยืนยันส่งสลิป'}
            </button>
          </>
        }
      >
        {payModal && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#4a1270' }}>
              ยอดโอน {payModal.amount.toLocaleString()} บาท
            </div>
            <img
              src={`https://promptpay.io/${PROMPTPAY_ID}/${payModal.amount}`}
              onError={(e) => { e.currentTarget.src = promptpayQrUrl; }}
              alt="PromptPay QR"
              style={{ width: 220, height: 220, objectFit: 'contain', borderRadius: 12, border: '1px solid #e9dff2', background: '#fff', padding: 8 }}
            />
            <div style={{ fontSize: 13, color: '#52525b' }}>
              พร้อมเพย์: <strong>{PROMPTPAY_ID}</strong> ({PROMPTPAY_NAME})
            </div>
            <div style={{ width: '100%', textAlign: 'left', marginTop: 6 }}>
              <label style={{ display: 'block', fontWeight: 600, fontSize: 13, marginBottom: 6 }}>แนบสลิปการโอนเงิน *</label>
              <input
                type="file"
                accept="image/*"
                className="input"
                onChange={(e) => setSlipFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
