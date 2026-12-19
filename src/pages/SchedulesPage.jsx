import { useEffect, useState, useCallback } from 'react';
import { ClipboardList, Edit2, ArrowLeftRight, Trash2, Plus, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { canManageDepartment } from '../lib/councilPermissions';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import {
  DUTY_LABELS,
  getThaiTodayStr,
  getThaiWeekRange,
  getThaiDayFromDateStr,
  resolveEffectiveSubstitute,
} from '../lib/dutyHelper';
import {
  PageHeader,
  SectionCard,
  TabBar,
  StatusBadge,
  Modal,
  Field,
  InlineAlert,
  LoadingSpinner,
  EmptyState,
} from '../components/ui/CouncilUI';

const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์'];
const GATE_KEYS = [
  { key: 'gate1', label: 'ประตูไหมไทย', swapType: 'greeting_gate1' },
  { key: 'gate2', label: 'ประตูอำเภอ', swapType: 'greeting_gate2' },
  { key: 'gate3', label: 'ประตูหน้า รร.', swapType: 'greeting_gate3' },
];

const SCHEDULE_TABS = [
  { id: 'greeting', label: 'เวรยืนไหว้ (3 ประตู)' },
  { id: 'clean_room', label: 'เวรห้องสภา' },
  { id: 'flags', label: 'เวรเชิญธงชาติ / ธงสี' },
  { id: 'swaps', label: 'รายการสลับเวรเฉพาะวัน' },
];

export default function SchedulesPage() {
  const { user } = useAuth();
  const canManage = canManageDepartment(user, 2);

  const [tab, setTab] = useState('greeting');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [schedules, setSchedules] = useState([]);
  const [swaps, setSwaps] = useState([]);
  const [nicknames, setNicknames] = useState([]);

  // Edit weekly schedule modal (Discipline/Admin/President only)
  const [editModal, setEditModal] = useState(null); // { day, type, data }
  // Add duty swap modal (Discipline/Admin/President only)
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [swapForm, setSwapForm] = useState({
    date: getThaiTodayStr(),
    duty_type: 'greeting_gate1',
    original_nickname: '',
    substitute_nickname: '',
  });

  const todayStr = getThaiTodayStr();
  const { start: weekStart, end: weekEnd } = getThaiWeekRange();

  const loadData = useCallback(async () => {
    try {
      const [schedRes, swapRes, usersRes] = await Promise.all([
        supabase.from('schedules').select('*'),
        supabase.from('duty_swaps').select('*').order('date', { ascending: false }).limit(80),
        supabase.from('users').select('nickname, role').order('nickname', { ascending: true }),
      ]);
      setSchedules(schedRes.data || []);
      setSwaps(swapRes.data || []);
      const activeNicks = Array.from(
        new Set(
          (usersRes.data || [])
            .filter((u) => u.role !== 'admin' && u.nickname)
            .map((u) => u.nickname.trim()),
        ),
      ).sort();
      setNicknames(activeNicks);
    } catch {
      // handled by empty states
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

  const getScheduleRow = (day, type) => schedules.find((s) => s.day === day && s.type === type);

  const renderMemberChips = (members = [], day, dutyType) => {
    const clean = (members || []).filter((m) => m && m !== '–');
    if (!clean.length) return <span style={{ color: '#a1a1aa', fontSize: 13 }}>–</span>;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {clean.map((name, idx) => {
          const matched = swaps.filter(
            (s) =>
              s.original_nickname?.trim() === name.trim() &&
              s.duty_type === dutyType &&
              s.date >= weekStart &&
              s.date <= weekEnd &&
              getThaiDayFromDateStr(s.date) === day,
          );
          const nearest = matched.sort((a, b) => a.date.localeCompare(b.date))[0];
          const finalSub = nearest
            ? resolveEffectiveSubstitute(
                name,
                swaps.filter((s) => s.date === nearest.date && s.duty_type === dutyType),
              )
            : '';
          const isSwapped = Boolean(nearest && finalSub && finalSub !== name);
          const isMe = user?.nickname && (name === user.nickname || finalSub === user.nickname);

          return (
            <span
              key={`${name}-${idx}`}
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: isMe ? 700 : 600,
                background: isSwapped ? '#fef3c7' : isMe ? '#ede9fe' : '#f4f4f5',
                color: isSwapped ? '#92400e' : isMe ? '#5b21b6' : '#27272a',
                border: isMe ? '1px solid #c4b5fd' : '1px solid transparent',
              }}
            >
              {isSwapped ? `${name} → ${finalSub}` : name}
            </span>
          );
        })}
      </div>
    );
  };

  const openEditDay = (day, type) => {
    const existing = getScheduleRow(day, type);
    if (type === 'greeting') {
      const d = existing?.data || {};
      setEditModal({
        day,
        type,
        id: existing?.id || null,
        data: {
          gate1: [...(d.gate1 || [])],
          gate2: [...(d.gate2 || [])],
          gate3: [...(d.gate3 || [])],
        },
      });
    } else {
      const d = existing?.data || {};
      setEditModal({
        day,
        type,
        id: existing?.id || null,
        data: { members: [...(d.members || [])] },
      });
    }
  };

  const toggleMemberInEdit = (field, nick) => {
    setEditModal((prev) => {
      if (!prev) return prev;
      const list = prev.data[field] || [];
      const next = list.includes(nick) ? list.filter((n) => n !== nick) : [...list, nick];
      return { ...prev, data: { ...prev.data, [field]: next } };
    });
  };

  const saveEditSchedule = async () => {
    if (!editModal || !canManage) return;
    setBusy(true);
    setNotice(null);
    try {
      if (editModal.id) {
        const { error } = await supabase
          .from('schedules')
          .update({ data: editModal.data })
          .eq('id', editModal.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('schedules').insert({
          day: editModal.day,
          type: editModal.type,
          data: editModal.data,
        });
        if (error) throw error;
      }
      setEditModal(null);
      setNotice({ tone: 'success', text: `บันทึกตารางเวรวัน${editModal.day}เรียบร้อยแล้ว` });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกตารางเวรไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSwap = async (e) => {
    e.preventDefault();
    if (!canManage) return;
    if (!swapForm.date || !swapForm.original_nickname || !swapForm.substitute_nickname) return;
    const origNick = swapForm.original_nickname.trim();
    const subNick = swapForm.substitute_nickname.trim();
    if (origNick === subNick) {
      setNotice({ tone: 'error', text: 'ผู้มีเวรเดิมและผู้ที่มาแทนต้องไม่ใช่คนเดียวกัน' });
      return;
    }
    // Validate that the selected original_nickname is actually scheduled for this date & duty_type
    const targetDay = getThaiDayFromDateStr(swapForm.date);
    let scheduledForSlot;
    if (swapForm.duty_type.startsWith('greeting_')) {
      const gateKey = swapForm.duty_type.replace('greeting_', '');
      const row = getScheduleRow(targetDay, 'greeting');
      scheduledForSlot = (row?.data?.[gateKey] || []).map((n) => String(n || '').trim());
    } else {
      const row = getScheduleRow(targetDay, swapForm.duty_type);
      scheduledForSlot = (row?.data?.members || []).map((n) => String(n || '').trim());
    }
    const existingSwapsForSlot = swaps.filter((s) => s.date === swapForm.date && s.duty_type === swapForm.duty_type);
    const effectiveScheduled = scheduledForSlot.map((n) => resolveEffectiveSubstitute(n, existingSwapsForSlot));
    if (scheduledForSlot.length > 0 && !scheduledForSlot.includes(origNick) && !effectiveScheduled.includes(origNick)) {
      setNotice({
        tone: 'error',
        text: `ไม่พบชื่อ "${origNick}" ในเวร ${DUTY_LABELS[swapForm.duty_type] || swapForm.duty_type} วัน${targetDay} (รายชื่อเวรนี้คือ: ${effectiveScheduled.filter((n) => n && n !== '–').join(', ') || 'ไม่มี'}) — กรุณาเลือกประตู/ประเภทเวรให้ตรง`,
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.from('duty_swaps').insert({
        date: swapForm.date,
        duty_type: swapForm.duty_type,
        original_nickname: origNick,
        substitute_nickname: subNick,
        created_by: user.nickname || user.name,
      });
      if (error) throw error;
      setSwapModalOpen(false);
      setSwapForm({ date: todayStr, duty_type: 'greeting_gate1', original_nickname: '', substitute_nickname: '' });
      setNotice({ tone: 'success', text: 'บันทึกรายการสลับ/แทนเวรเรียบร้อยแล้ว' });
      sendDiscordEmbedViaGAS(
        `🔄 สลับ/แทนเวรประจำวัน (${swapForm.date})`,
        `**${DUTY_LABELS[swapForm.duty_type] || swapForm.duty_type}**: ${swapForm.original_nickname} → **${swapForm.substitute_nickname}** (ดำเนินการโดย ${user.nickname || user.name})`,
        15844367,
        [],
        null,
        'duty',
      );
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'บันทึกการสลับเวรไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSwap = async (swapId) => {
    if (!canManage) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('duty_swaps').delete().eq('id', swapId);
      if (error) throw error;
      setNotice({ tone: 'success', text: 'ลบรายการสลับเวรเรียบร้อยแล้ว' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'ลบรายการสลับเวรไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="กำลังโหลดตารางเวรทั้งหมด..." />;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <PageHeader
        icon={ClipboardList}
        eyebrow="WEEKLY DUTY SCHEDULES"
        title="ตารางเวรทั้งหมด"
        subtitle="ตรวจสอบตารางเวรประจำสัปดาห์ (การแก้ไขตารางและสลับเวรดำเนินการโดยฝ่ายปกครอง)"
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setSwapModalOpen(true)}>
              <ArrowLeftRight size={15} /> สลับ / แทนเวรเฉพาะวัน
            </button>
          ) : null
        }
      />

      {notice && (
        <InlineAlert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <TabBar tabs={SCHEDULE_TABS} active={tab} onChange={setTab} />

      <div style={{ marginTop: 16 }}>
        {tab === 'greeting' && (
          <SectionCard title="ตารางเวรยืนไหว้ต้อนรับ (จันทร์ – ศุกร์)" subtitle="แสดงรายชื่อแต่ละประตู พร้อมสถานะการแทนเวรในสัปดาห์นี้">
            <div className="swsc-table-wrap">
              <table className="swsc-table">
                <thead>
                  <tr>
                    <th style={{ width: 105 }}>วัน</th>
                    {GATE_KEYS.map((g) => <th key={g.key}>{g.label}</th>)}
                    {canManage && <th style={{ width: 96, textAlign: 'right' }}>จัดการ</th>}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((day) => {
                    const row = getScheduleRow(day, 'greeting');
                    const d = row?.data || {};
                    return (
                      <tr key={day}>
                        <td><StatusBadge tone="purple">{day}</StatusBadge></td>
                        {GATE_KEYS.map((g) => (
                          <td key={g.key}>{renderMemberChips(d[g.key], day, g.swapType)}</td>
                        ))}
                        {canManage && (
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditDay(day, 'greeting')}>
                              <Edit2 size={13} /> แก้
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {tab === 'clean_room' && (
          <SectionCard title="ตารางเวรทำความสะอาดห้องสภา (จันทร์ – ศุกร์)">
            <div className="swsc-table-wrap">
              <table className="swsc-table">
                <thead>
                  <tr>
                    <th style={{ width: 110 }}>วัน</th>
                    <th>สมาชิกที่รับผิดชอบ</th>
                    {canManage && <th style={{ width: 96, textAlign: 'right' }}>จัดการ</th>}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((day) => {
                    const row = getScheduleRow(day, 'clean_room');
                    return (
                      <tr key={day}>
                        <td><StatusBadge tone="gold">{day}</StatusBadge></td>
                        <td>{renderMemberChips(row?.data?.members, day, 'clean_room')}</td>
                        {canManage && (
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditDay(day, 'clean_room')}>
                              <Edit2 size={13} /> แก้
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {tab === 'flags' && (
          <SectionCard title="ตารางเวรเชิญธงชาติ และ เวรเชิญธงสี">
            <div className="swsc-table-wrap">
              <table className="swsc-table">
                <thead>
                  <tr>
                    <th style={{ width: 105 }}>วัน</th>
                    <th>เวรเชิญธงชาติ</th>
                    <th>เวรเชิญธงสี</th>
                    {canManage && <th style={{ width: 150, textAlign: 'right' }}>จัดการ</th>}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((day) => {
                    const nat = getScheduleRow(day, 'national_flag');
                    const col = getScheduleRow(day, 'color_flag');
                    return (
                      <tr key={day}>
                        <td><StatusBadge tone="purple">{day}</StatusBadge></td>
                        <td>{renderMemberChips(nat?.data?.members, day, 'national_flag')}</td>
                        <td>{renderMemberChips(col?.data?.members, day, 'color_flag')}</td>
                        {canManage && (
                          <td style={{ textAlign: 'right', display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditDay(day, 'national_flag')}>ธงชาติ</button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditDay(day, 'color_flag')}>ธงสี</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {tab === 'swaps' && (
          <SectionCard
            title="ประวัติและรายการสลับ / แทนเวรเฉพาะวัน"
            subtitle="จำกัดสิทธิ์การเพิ่ม/ลบเฉพาะฝ่ายปกครอง ประธานสภา และผู้ดูแลระบบ"
            actions={
              canManage ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setSwapModalOpen(true)}>
                  <Plus size={14} /> เพิ่มรายการสลับเวร
                </button>
              ) : null
            }
          >
            {!canManage && (
              <div style={{ fontSize: 12.5, color: '#71717a', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={14} /> สมาชิกทั่วไปดูรายการได้อย่างเดียว หากต้องการสลับเวรกรุณาแจ้งฝ่ายปกครอง
              </div>
            )}
            {swaps.length === 0 ? (
              <EmptyState icon={ArrowLeftRight} title="ยังไม่มีรายการสลับเวร" description="รายการสลับหรือแทนเวรที่ฝ่ายปกครองบันทึกจะแสดงที่นี่" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {swaps.map((sw) => (
                  <div key={sw.id} style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid #ede9fe', background: '#faf8fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e0a2e' }}>
                        {sw.date} • {DUTY_LABELS[sw.duty_type] || sw.duty_type}
                      </div>
                      <div style={{ fontSize: 13, color: '#52525b', marginTop: 2 }}>
                        {sw.original_nickname} → <strong style={{ color: '#6b21a8' }}>{sw.substitute_nickname}</strong>
                        {sw.created_by ? <span style={{ color: '#a1a1aa' }}> (โดย {sw.created_by})</span> : null}
                      </div>
                    </div>
                    {canManage && (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleDeleteSwap(sw.id)} disabled={busy}>
                        <Trash2 size={13} /> ลบ
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        )}
      </div>

      {/* Edit Schedule Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={editModal ? `แก้ไขตารางเวรวัน${editModal.day}` : ''}
        subtitle="แตะเลือกชื่อสมาชิกที่รับผิดชอบในวันดังกล่าว"
        width={620}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setEditModal(null)} disabled={busy}>ยกเลิก</button>
            <button type="button" className="btn btn-primary" onClick={saveEditSchedule} disabled={busy}>
              {busy ? 'กำลังบันทึก...' : 'บันทึกตารางเวร'}
            </button>
          </>
        }
      >
        {editModal?.type === 'greeting' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {GATE_KEYS.map((g) => (
              <div key={g.key}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#2d1046', marginBottom: 8 }}>{g.label}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {nicknames.map((nick) => {
                    const active = (editModal.data[g.key] || []).includes(nick);
                    return (
                      <button
                        key={nick}
                        type="button"
                        onClick={() => toggleMemberInEdit(g.key, nick)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          fontSize: 12.5,
                          cursor: 'pointer',
                          border: active ? '1.5px solid #6b21a8' : '1px solid #e4e4e7',
                          background: active ? '#f3e8ff' : '#fff',
                          color: active ? '#4a1270' : '#52525b',
                          fontWeight: active ? 700 : 500,
                        }}
                      >
                        {nick}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : editModal ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {nicknames.map((nick) => {
              const active = (editModal.data.members || []).includes(nick);
              return (
                <button
                  key={nick}
                  type="button"
                  onClick={() => toggleMemberInEdit('members', nick)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 13,
                    cursor: 'pointer',
                    border: active ? '1.5px solid #6b21a8' : '1px solid #e4e4e7',
                    background: active ? '#f3e8ff' : '#fff',
                    color: active ? '#4a1270' : '#52525b',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {nick}
                </button>
              );
            })}
          </div>
        ) : null}
      </Modal>

      {/* Add Swap Modal (Discipline/Admin/President only) */}
      <Modal
        open={swapModalOpen}
        onClose={() => setSwapModalOpen(false)}
        title="สลับ / แทนเวรเฉพาะวัน"
        subtitle="เฉพาะฝ่ายปกครอง ประธานสภา และผู้ดูแลระบบ"
        width={480}
      >
        <form onSubmit={handleCreateSwap} style={{ display: 'grid', gap: 12 }}>
          <Field label="วันที่" required>
            <input className="input" type="date" value={swapForm.date} onChange={(e) => setSwapForm((p) => ({ ...p, date: e.target.value }))} required />
          </Field>
          <Field label="ประเภทเวร" required>
            <select className="input" value={swapForm.duty_type} onChange={(e) => setSwapForm((p) => ({ ...p, duty_type: e.target.value }))}>
              {Object.entries(DUTY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </Field>
          <Field label="ผู้มีเวรเดิม" required>
            <select className="input" value={swapForm.original_nickname} onChange={(e) => setSwapForm((p) => ({ ...p, original_nickname: e.target.value }))} required>
              <option value="">-- เลือกสมาชิก --</option>
              {nicknames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="ผู้ที่มาทำเวรแทน" required>
            <select className="input" value={swapForm.substitute_nickname} onChange={(e) => setSwapForm((p) => ({ ...p, substitute_nickname: e.target.value }))} required>
              <option value="">-- เลือกสมาชิก --</option>
              {nicknames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn btn-outline" onClick={() => setSwapModalOpen(false)} disabled={busy}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'กำลังบันทึก...' : 'บันทึกการแทนเวร'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
