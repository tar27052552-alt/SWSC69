import { useEffect, useState, useCallback, useMemo } from 'react';
import { Banknote, CheckCircle2, XCircle, Eye, Plus, Users, Clock, Wallet, Bell, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import { getThaiTodayStr } from '../lib/dutyHelper';
import {
  PageHeader, StatGrid, StatCard, SectionCard, TabBar, StatusBadge,
  Modal, Field, InlineAlert, LoadingSpinner, EmptyState,
} from '../components/ui/CouncilUI';

const TABS = [
  { id: 'balances', label: 'ยอดค้างชำระรายบุคคล', icon: Wallet },
  { id: 'slips', label: 'ตรวจสลิปค่าปรับ', icon: Banknote },
  { id: 'fees', label: 'เก็บค่าบำรุงสภา', icon: Users },
];

const isPendingSlip = (f) => !f.paid && (f.payment_status === 'slip_uploaded' || f.payment_status === 'pending_review');

export default function FinancePage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 1);

  const [tab, setTab] = useState('balances');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [fines, setFines] = useState([]);
  const [fees, setFees] = useState([]);
  const [members, setMembers] = useState([]);
  const [slipFilter, setSlipFilter] = useState('pending_review');
  const [balanceFilter, setBalanceFilter] = useState('unpaid');
  const [balanceSearch, setBalanceSearch] = useState('');
  const [detailMemberId, setDetailMemberId] = useState(null);
  const [previewSlip, setPreviewSlip] = useState(null);
  const [selectedFeeId, setSelectedFeeId] = useState('');

  // Create new fee round modal
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [feeForm, setFeeForm] = useState({ title: '', amount: '50', date: getThaiTodayStr() });

  const loadData = useCallback(async () => {
    try {
      const [finesRes, feesRes, usersRes] = await Promise.all([
        supabase.from('discipline_fines').select('*').order('created_at', { ascending: false }).limit(1000),
        supabase.from('finance_fees').select('*').order('created_at', { ascending: false }),
        supabase.from('users').select('id, name, nickname, role').order('nickname', { ascending: true }),
      ]);
      setFines(finesRes.data || []);
      const feeList = feesRes.data || [];
      setFees(feeList);
      setSelectedFeeId((prev) => prev || feeList[0]?.id || '');
      setMembers((usersRes.data || []).filter((u) => u.role !== 'admin'));
    } catch {
      // handled by empty state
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

  const handleReviewFineSlip = async (fine, approve) => {
    if (!canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      const patch = approve
        ? { paid: true, payment_status: 'paid' }
        : { paid: false, payment_status: 'rejected', payment_slip: null };
      const { error } = await supabase.from('discipline_fines').update(patch).eq('id', fine.id);
      if (error) throw error;
      const { error: notifError } = await supabase.from('notifications').insert({
        user_id: String(fine.user_id),
        type: 'fine',
        message: approve
          ? `ฝ่ายการเงินอนุมัติสลิปค่าปรับ ${fine.amount} บาท (${fine.violation}) เรียบร้อยแล้ว`
          : `สลิปค่าปรับ ${fine.amount} บาท (${fine.violation}) ถูกตีกลับ กรุณาตรวจสอบและแนบสลิปใหม่`,
        read: false,
      });
      const baseText = approve
        ? `อนุมัติชำระเงินของ ${fine.nickname || fine.user_name} แล้ว`
        : `ตีกลับสลิปของ ${fine.nickname || fine.user_name} แล้ว`;
      if (notifError) {
        setNotice({ tone: 'warning', text: `${baseText} (ส่งแจ้งเตือนไม่สำเร็จ: ${notifError.message})` });
      } else {
        setNotice({ tone: 'success', text: baseText });
      }
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'อัปเดตสถานะสลิปไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFee = async (e) => {
    e.preventDefault();
    if (!canManage || !feeForm.title.trim() || !Number(feeForm.amount)) return;
    setBusy(true);
    setNotice(null);
    try {
      const { data, error } = await supabase
        .from('finance_fees')
        .insert({
          title: feeForm.title.trim(),
          amount: Number(feeForm.amount),
          date: feeForm.date || getThaiTodayStr(),
          payments: {},
        })
        .select()
        .single();
      if (error) throw error;
      setFeeModalOpen(false);
      setFeeForm({ title: '', amount: '50', date: getThaiTodayStr() });
      if (data?.id) setSelectedFeeId(data.id);
      setNotice({ tone: 'success', text: 'สร้างรอบเก็บค่าบำรุงสภาเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'สร้างรอบค่าบำรุงไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFeePaid = async (feeId, memberId, paid) => {
    if (!canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.rpc('record_council_fee_payments', {
        p_fee_id: feeId,
        p_user_ids: [memberId],
        p_paid: paid,
      });
      if (error) throw error;
      setNotice({ tone: 'success', text: paid ? 'บันทึกรับเงินค่าบำรุงแล้ว' : 'ยกเลิกสถานะการจ่ายค่าบำรุงแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกสถานะค่าบำรุงไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleSendReminder = async (row) => {
    if (!canManage || !row || row.totalDue <= 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const parts = [];
      if (row.unpaidFinesTotal > 0) parts.push(`ค่าปรับ ${row.unpaidFinesTotal.toLocaleString()} บาท (${row.unpaidFines.length} รายการ)`);
      if (row.unpaidFeesTotal > 0) parts.push(`ค่าบำรุงสภา ${row.unpaidFeesTotal.toLocaleString()} บาท (${row.unpaidFees.length} รอบ)`);
      const { error } = await supabase.from('notifications').insert({
        user_id: String(row.member.id),
        type: 'fine',
        message: `แจ้งเตือนจากฝ่ายการเงิน: คุณมียอดค้างชำระรวม ${row.totalDue.toLocaleString()} บาท (${parts.join(' และ ')}) กรุณาตรวจสอบและชำระเงินที่หน้า "ค่าปรับ & ค่าบำรุง"`,
        read: false,
      });
      if (error) throw error;
      setNotice({ tone: 'success', text: `ส่งแจ้งเตือนทวงยอดให้ ${row.member.nickname || row.member.name} เรียบร้อยแล้ว` });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ส่งแจ้งเตือนไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const memberBalances = useMemo(() => {
    return members
      .map((member) => {
        const uid = String(member.id);
        const unpaidFines = fines.filter((f) => !f.paid && String(f.user_id) === uid);
        const unpaidFinesTotal = unpaidFines.reduce((sum, f) => sum + Number(f.amount || 0), 0);

        const unpaidFees = fees
          .map((fee) => {
            const payments = fee.payments && typeof fee.payments === 'object' ? fee.payments : {};
            const entry = payments[uid];
            const isPaid = entry === true || entry?.paid === true;
            if (isPaid) return null;
            const slipUrl = typeof entry === 'object' ? entry?.payment_slip || entry?.slip || null : null;
            return { ...fee, slipUrl };
          })
          .filter(Boolean);
        const unpaidFeesTotal = unpaidFees.reduce((sum, f) => sum + Number(f.amount || 0), 0);

        const pendingSlipCount =
          unpaidFines.filter(isPendingSlip).length +
          unpaidFees.filter((f) => Boolean(f.slipUrl)).length;

        return {
          member,
          unpaidFines,
          unpaidFinesTotal,
          unpaidFees,
          unpaidFeesTotal,
          totalDue: unpaidFinesTotal + unpaidFeesTotal,
          pendingSlipCount,
        };
      })
      .sort((a, b) => (b.totalDue - a.totalDue) || String(a.member.nickname || a.member.name || '').localeCompare(String(b.member.nickname || b.member.name || ''), 'th'));
  }, [members, fines, fees]);

  if (loading) return <LoadingSpinner label="กำลังโหลดข้อมูลฝ่ายการเงิน..." />;

  const pendingSlips = fines.filter(isPendingSlip);
  const totalCollected = fines.filter((f) => f.paid).reduce((s, f) => s + Number(f.amount || 0), 0);
  const totalUnpaidFines = memberBalances.reduce((s, r) => s + r.unpaidFinesTotal, 0);
  const totalUnpaidFees = memberBalances.reduce((s, r) => s + r.unpaidFeesTotal, 0);
  const totalUnpaidAll = totalUnpaidFines + totalUnpaidFees;
  const debtorCount = memberBalances.filter((r) => r.totalDue > 0).length;

  const filteredBalances = memberBalances.filter((row) => {
    if (balanceFilter === 'unpaid' && row.totalDue <= 0) return false;
    if (balanceFilter === 'clear' && row.totalDue > 0) return false;
    const q = balanceSearch.trim().toLowerCase();
    if (q) {
      const hay = `${row.member.nickname || ''} ${row.member.name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const detailRow = detailMemberId ? memberBalances.find((r) => String(r.member.id) === String(detailMemberId)) || null : null;

  const filteredFines = fines.filter((f) => {
    if (slipFilter === 'pending_review') return isPendingSlip(f);
    if (slipFilter === 'unpaid') return !f.paid;
    if (slipFilter === 'paid') return f.paid;
    return true;
  });

  const activeFee = fees.find((f) => f.id === selectedFeeId) || fees[0] || null;
  const feePayments = activeFee?.payments && typeof activeFee.payments === 'object' ? activeFee.payments : {};

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        icon={Banknote}
        eyebrow="FINANCE DEPARTMENT"
        title="ฝ่ายการเงินและพัสดุ"
        subtitle="ติดตามยอดค้างชำระรายบุคคล ตรวจสอบสลิปค่าปรับ และบริหารจัดการรอบเก็บเงินค่าบำรุงสภา"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setFeeModalOpen(true)}>
              <Plus size={15} /> สร้างรอบเก็บค่าบำรุง
            </button>
          ) : null
        }
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <StatGrid columns={4}>
        <StatCard icon={Wallet} label="สมาชิกที่มียอดค้าง" value={`${debtorCount} คน`} sub={`จากทั้งหมด ${members.length} คน`} tone={debtorCount ? 'amber' : 'green'} onClick={() => setTab('balances')} />
        <StatCard icon={Banknote} label="ยอดค้างชำระรวม" value={`${totalUnpaidAll.toLocaleString()} ฿`} sub={`ค่าปรับ ${totalUnpaidFines.toLocaleString()} + ค่าบำรุง ${totalUnpaidFees.toLocaleString()}`} tone="red" onClick={() => setTab('balances')} />
        <StatCard icon={Clock} label="สลิปค่าปรับรอตรวจ" value={pendingSlips.length} sub="กดตรวจและอนุมัติได้ทันที" tone={pendingSlips.length ? 'amber' : 'purple'} onClick={() => setTab('slips')} />
        <StatCard icon={CheckCircle2} label="ยอดค่าปรับที่รับแล้ว" value={`${totalCollected.toLocaleString()} ฿`} tone="green" />
      </StatGrid>

      <div style={{ marginTop: 16 }}>
        <TabBar
          tabs={TABS.map((t) => {
            if (t.id === 'balances') return { ...t, badge: debtorCount };
            if (t.id === 'slips') return { ...t, badge: pendingSlips.length };
            return t;
          })}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div style={{ marginTop: 16 }}>
        {/* TAB 1: Per-Member Outstanding Balances */}
        {tab === 'balances' && (
          <SectionCard
            title="สรุปยอดค้างชำระรายบุคคล"
            subtitle="รวมยอดค่าปรับและค่าบำรุงสภาที่ยังไม่ชำระของสมาชิกแต่ละคน กดดูรายละเอียดเพื่อรับเงินหรือส่งแจ้งเตือนได้ทันที"
            actions={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#8b7da0', pointerEvents: 'none' }} />
                  <input
                    className="input"
                    style={{ width: 190, paddingLeft: 32 }}
                    placeholder="ค้นหาชื่อ / ชื่อเล่น..."
                    value={balanceSearch}
                    onChange={(e) => setBalanceSearch(e.target.value)}
                  />
                </div>
                <select className="input" style={{ width: 185 }} value={balanceFilter} onChange={(e) => setBalanceFilter(e.target.value)}>
                  <option value="unpaid">เฉพาะผู้มียอดค้าง ({debtorCount})</option>
                  <option value="all">สมาชิกทั้งหมด ({members.length})</option>
                  <option value="clear">ชำระครบแล้ว ({members.length - debtorCount})</option>
                </select>
              </div>
            }
          >
            {filteredBalances.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="ไม่พบรายการตามเงื่อนไข" description={balanceFilter === 'unpaid' ? 'สมาชิกทุกคนชำระยอดครบถ้วนแล้ว' : 'ลองเปลี่ยนคำค้นหาหรือตัวกรอง'} />
            ) : (
              <div className="swsc-table-wrap">
                <table className="swsc-table">
                  <thead>
                    <tr>
                      <th>สมาชิก</th>
                      <th>ค่าปรับค้างชำระ</th>
                      <th>ค่าบำรุงค้างชำระ</th>
                      <th>รวมยอดค้าง</th>
                      <th>สถานะ</th>
                      <th style={{ textAlign: 'right' }}>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBalances.map((row) => (
                      <tr key={row.member.id}>
                        <td>
                          <strong style={{ color: '#1e0a2e' }}>{row.member.nickname || row.member.name}</strong>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>{row.member.name}</div>
                        </td>
                        <td>
                          {row.unpaidFinesTotal > 0 ? (
                            <>
                              <strong style={{ color: '#be123c' }}>{row.unpaidFinesTotal.toLocaleString()} ฿</strong>
                              <span style={{ fontSize: 11.5, color: '#64748b', marginLeft: 5 }}>({row.unpaidFines.length} รายการ)</span>
                            </>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>0 ฿</span>
                          )}
                        </td>
                        <td>
                          {row.unpaidFeesTotal > 0 ? (
                            <>
                              <strong style={{ color: '#b45309' }}>{row.unpaidFeesTotal.toLocaleString()} ฿</strong>
                              <span style={{ fontSize: 11.5, color: '#64748b', marginLeft: 5 }}>({row.unpaidFees.length} รอบ)</span>
                            </>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>0 ฿</span>
                          )}
                        </td>
                        <td>
                          <strong style={{ fontSize: 14.5, color: row.totalDue > 0 ? '#1e0a2e' : '#15803d' }}>
                            {row.totalDue.toLocaleString()} ฿
                          </strong>
                        </td>
                        <td>
                          {row.totalDue === 0 ? (
                            <StatusBadge tone="emerald">ชำระครบแล้ว</StatusBadge>
                          ) : row.pendingSlipCount > 0 ? (
                            <StatusBadge tone="amber">รอตรวจสลิป ({row.pendingSlipCount})</StatusBadge>
                          ) : (
                            <StatusBadge tone="rose">ค้างชำระ</StatusBadge>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setDetailMemberId(row.member.id)}
                            >
                              <Eye size={13} /> รายละเอียด
                            </button>
                            {canManage && row.totalDue > 0 && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={busy}
                                onClick={() => handleSendReminder(row)}
                              >
                                <Bell size={13} /> แจ้งเตือน
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}
        {/* TAB 1: Fine Slip Verification */}
        {tab === 'slips' && (
          <SectionCard
            title="รายการชำระค่าปรับ & ตรวจสลิป"
            actions={
              <select className="input" style={{ width: 170 }} value={slipFilter} onChange={(e) => setSlipFilter(e.target.value)}>
                <option value="pending_review">รอตรวจสลิป ({pendingSlips.length})</option>
                <option value="unpaid">ค้างชำระทั้งหมด</option>
                <option value="paid">ชำระแล้ว</option>
                <option value="all">ทั้งหมด</option>
              </select>
            }
          >
            {filteredFines.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="ไม่มีรายการในหมวดนี้" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>สมาชิก</th>
                      <th>ข้อหา</th>
                      <th>ยอดเงิน</th>
                      <th>สลิป</th>
                      <th>สถานะ</th>
                      {canManage && <th style={{ textAlign: 'right' }}>ตรวจสอบ</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFines.map((f) => (
                      <tr key={f.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{f.date}</td>
                        <td><strong>{f.nickname || f.user_name}</strong></td>
                        <td>
                          <div>{f.violation}</div>
                          {f.note && <div style={{ fontSize: 11.5, color: '#71717a' }}>{f.note}</div>}
                        </td>
                        <td><strong>{Number(f.amount || 0).toLocaleString()} ฿</strong></td>
                        <td>
                          {f.payment_slip ? (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewSlip(transformGoogleDriveUrl(f.payment_slip))}>
                              <Eye size={13} /> ดูสลิป
                            </button>
                          ) : '–'}
                        </td>
                        <td>
                          {f.paid ? (
                            <StatusBadge tone="emerald">ชำระแล้ว</StatusBadge>
                          ) : isPendingSlip(f) ? (
                            <StatusBadge tone="amber">รอตรวจสลิป</StatusBadge>
                          ) : (
                            <StatusBadge tone="rose">ยังไม่จ่าย</StatusBadge>
                          )}
                        </td>
                        {canManage && (
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {!f.paid && (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleReviewFineSlip(f, true)}>
                                  <CheckCircle2 size={13} /> อนุมัติ
                                </button>
                                {f.payment_slip && (
                                  <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => handleReviewFineSlip(f, false)}>
                                    <XCircle size={13} /> ตีกลับ
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {/* TAB 2: Council Membership Fees */}
        {tab === 'fees' && (
          <SectionCard
            title="ระบบเก็บเงินค่าบำรุงสภา"
            subtitle="เลือกรอบค่าบำรุงเพื่อตรวจสลิปหรือติ๊กรับเงินสด/โอนรายคน"
            actions={
              fees.length > 0 ? (
                <select className="input" style={{ width: 240 }} value={activeFee?.id || ''} onChange={(e) => setSelectedFeeId(e.target.value)}>
                  {fees.map((f) => (
                    <option key={f.id} value={f.id}>{f.title} ({Number(f.amount || 0).toLocaleString()} ฿)</option>
                  ))}
                </select>
              ) : null
            }
          >
            {!activeFee ? (
              <EmptyState icon={Users} title="ยังไม่มีรอบเก็บค่าบำรุงสภา" description="กดปุ่ม 'สร้างรอบเก็บค่าบำรุง' ด้านบนเพื่อเริ่มต้น" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th>สมาชิก</th>
                      <th>ยอดเรียกเก็บ</th>
                      <th>สลิปที่แนบ</th>
                      <th>สถานะ</th>
                      {canManage && <th style={{ textAlign: 'right' }}>บันทึกรับเงิน</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const entry = feePayments[String(m.id)];
                      const isPaid = entry === true || entry?.paid === true;
                      const slipUrl = typeof entry === 'object' ? entry?.payment_slip || entry?.slip : null;
                      return (
                        <tr key={m.id}>
                          <td>
                            <strong>{m.nickname || m.name}</strong>
                            <div style={{ fontSize: 11.5, color: '#71717a' }}>{m.name}</div>
                          </td>
                          <td>{Number(activeFee.amount || 0).toLocaleString()} ฿</td>
                          <td>
                            {slipUrl ? (
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewSlip(transformGoogleDriveUrl(slipUrl))}>
                                <Eye size={13} /> ดูสลิป
                              </button>
                            ) : '–'}
                          </td>
                          <td>
                            {isPaid ? (
                              <StatusBadge tone="emerald">ชำระแล้ว</StatusBadge>
                            ) : slipUrl ? (
                              <StatusBadge tone="amber">รอตรวจสลิป</StatusBadge>
                            ) : (
                              <StatusBadge tone="rose">ค้างชำระ</StatusBadge>
                            )}
                          </td>
                          {canManage && (
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className={`btn btn-sm ${isPaid ? 'btn-outline' : 'btn-primary'}`}
                                disabled={busy}
                                onClick={() => handleToggleFeePaid(activeFee.id, m.id, !isPaid)}
                              >
                                {isPaid ? 'ยกเลิกสถานะจ่าย' : '✓ รับเงินแล้ว'}
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}
      </div>

      {/* Create Fee Modal */}
      <Modal open={feeModalOpen} onClose={() => setFeeModalOpen(false)} title="สร้างรอบเก็บค่าบำรุงสภาใหม่" width={440}>
        <form onSubmit={handleCreateFee} style={{ display: 'grid', gap: 12 }}>
          <Field label="ชื่อรอบค่าบำรุง" required>
            <input className="input" value={feeForm.title} onChange={(e) => setFeeForm((p) => ({ ...p, title: e.target.value }))} placeholder="เช่น ค่าบำรุงสภา ภาคเรียนที่ 2/2569" required />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="จำนวนเงินต่อคน (บาท)" required>
              <input className="input" type="number" min="1" value={feeForm.amount} onChange={(e) => setFeeForm((p) => ({ ...p, amount: e.target.value }))} required />
            </Field>
            <Field label="วันที่ประกาศ">
              <input className="input" type="date" value={feeForm.date} onChange={(e) => setFeeForm((p) => ({ ...p, date: e.target.value }))} />
            </Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setFeeModalOpen(false)} disabled={busy}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังสร้าง...' : 'สร้างรอบค่าบำรุง'}</button>
          </div>
        </form>
      </Modal>

      {/* Per-Member Outstanding Balance Detail Modal */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailMemberId(null)}
        title={detailRow ? `ยอดค้างชำระ — ${detailRow.member.nickname || detailRow.member.name}` : ''}
        subtitle={detailRow ? detailRow.member.name : ''}
        width={640}
        footer={
          <>
            {canManage && detailRow && detailRow.totalDue > 0 && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => handleSendReminder(detailRow)}>
                <Bell size={14} /> แจ้งเตือนทวงยอด ({detailRow.totalDue.toLocaleString()} ฿)
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={() => setDetailMemberId(null)}>ปิด</button>
          </>
        }
      >
        {detailRow && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#fff1f2', border: '1px solid #fecdd3' }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: '#9f1239' }}>ค่าปรับค้างชำระ</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#be123c' }}>{detailRow.unpaidFinesTotal.toLocaleString()} ฿</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#fffbeb', border: '1px solid #fde68a' }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: '#92400e' }}>ค่าบำรุงค้างชำระ</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#b45309' }}>{detailRow.unpaidFeesTotal.toLocaleString()} ฿</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#faf5ff', border: '1px solid #e9d5ff' }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: '#581c87' }}>รวมยอดค้างทั้งหมด</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#4a1270' }}>{detailRow.totalDue.toLocaleString()} ฿</div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#1e0a2e', marginBottom: 8 }}>
                รายการค่าปรับที่ยังไม่ชำระ ({detailRow.unpaidFines.length})
              </div>
              {detailRow.unpaidFines.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 10, background: '#f8fafc', color: '#64748b', fontSize: 13 }}>ไม่มีค่าปรับค้างชำระ</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {detailRow.unpaidFines.map((f) => (
                    <div key={f.id} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid #ede9fe', background: '#fcfbff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>{f.violation}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          {f.date}{f.note ? ` • ${f.note}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#be123c' }}>{Number(f.amount || 0).toLocaleString()} ฿</strong>
                        {f.payment_slip && (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewSlip(transformGoogleDriveUrl(f.payment_slip))}>
                            <Eye size={13} /> สลิป
                          </button>
                        )}
                        {canManage && (
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleReviewFineSlip(f, true)}>
                            <CheckCircle2 size={13} /> ปิดยอด
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#1e0a2e', marginBottom: 8 }}>
                รอบค่าบำรุงสภาที่ยังไม่ชำระ ({detailRow.unpaidFees.length})
              </div>
              {detailRow.unpaidFees.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 10, background: '#f8fafc', color: '#64748b', fontSize: 13 }}>ไม่มีค่าบำรุงค้างชำระ</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {detailRow.unpaidFees.map((fee) => (
                    <div key={fee.id} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid #ede9fe', background: '#fcfbff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>{fee.title}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{fee.date || 'รอบเก็บค่าบำรุง'}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: '#b45309' }}>{Number(fee.amount || 0).toLocaleString()} ฿</strong>
                        {fee.slipUrl && (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewSlip(transformGoogleDriveUrl(fee.slipUrl))}>
                            <Eye size={13} /> สลิป
                          </button>
                        )}
                        {canManage && (
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleToggleFeePaid(fee.id, detailRow.member.id, true)}>
                            <CheckCircle2 size={13} /> รับเงินแล้ว
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Slip Image Preview Modal */}
      <Modal open={Boolean(previewSlip)} onClose={() => setPreviewSlip(null)} title="หลักฐานการโอนเงิน (สลิป)" width={500}>
        {previewSlip && <img src={previewSlip} alt="สลิปโอนเงิน" style={{ width: '100%', borderRadius: 12 }} />}
      </Modal>
    </div>
  );
}
