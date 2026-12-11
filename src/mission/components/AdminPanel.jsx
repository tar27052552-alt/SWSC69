import { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Users,
  Save,
  KeyRound,
  AlertTriangle,
  Trash2,
  ClipboardEdit,
  Check,
  X,
  SlidersHorizontal,
  Palette,
} from 'lucide-react';

const COLOR_SWATCHES = [
  { hex: '#2563eb', label: 'น้ำเงิน' },
  { hex: '#dc2626', label: 'แดง' },
  { hex: '#16a34a', label: 'เขียว' },
  { hex: '#9333ea', label: 'ม่วง' },
  { hex: '#ea580c', label: 'ส้ม' },
  { hex: '#0891b2', label: 'ฟ้าอมเขียว' },
  { hex: '#db2777', label: 'ชมพู' },
  { hex: '#ca8a04', label: 'ทอง' },
  { hex: '#4f46e5', label: 'คราม' },
  { hex: '#0f766e', label: 'เขียวมรกต' },
];

function formatPoints(value) {
  return (Number(value) || 0).toLocaleString('th-TH');
}

export default function AdminPanel({
  groups = [],
  settings = {},
  scoreRows = [],
  onUpdateGroup,
  onUpdateSettings,
  onResetAllScores,
  onSelectGroupToEdit,
}) {
  // Quick toggle loading state
  const [savingToggle, setSavingToggle] = useState(null);
  const [toggleError, setToggleError] = useState('');

  // Local editable drafts per group
  const [drafts, setDrafts] = useState({});
  const [dirtyGroups, setDirtyGroups] = useState({});
  const [savingGroupId, setSavingGroupId] = useState(null);
  const [groupFeedback, setGroupFeedback] = useState({});

  // Admin PIN change state
  const [newAdminPin, setNewAdminPin] = useState('');
  const [confirmAdminPin, setConfirmAdminPin] = useState('');
  const [showAdminPin, setShowAdminPin] = useState(false);
  const [savingAdminPin, setSavingAdminPin] = useState(false);
  const [adminPinFeedback, setAdminPinFeedback] = useState(null);

  // 2-step Reset All Scores modal state
  const [resetModalStep, setResetModalStep] = useState(0); // 0 = closed, 1 = warning, 2 = type RESET
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetFeedback, setResetFeedback] = useState(null);

  // Map groupId -> scoreRow for quick lookup
  const scoreByGroupId = useMemo(() => {
    const map = new Map();
    for (const row of scoreRows) {
      if (row?.group?.id != null) {
        map.set(Number(row.group.id), row);
      }
    }
    return map;
  }, [scoreRows]);

  // Sync incoming groups into drafts without clobbering currently edited (dirty) rows
  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const g of groups) {
        if (!dirtyGroups[g.id]) {
          next[g.id] = {
            name: g.name ?? '',
            color: g.color ?? '#2563eb',
            pin: g.pin ?? '',
          };
        }
      }
      return next;
    });
  }, [groups, dirtyGroups]);

  const handleToggleSetting = async (field) => {
    if (!onUpdateSettings || savingToggle) return;
    setSavingToggle(field);
    setToggleError('');
    try {
      await onUpdateSettings({
        admin_pin: settings?.admin_pin ?? '9999',
        hide_scores:
          field === 'hide_scores' ? !settings?.hide_scores : Boolean(settings?.hide_scores),
        is_locked: field === 'is_locked' ? !settings?.is_locked : Boolean(settings?.is_locked),
      });
    } catch (err) {
      setToggleError(err?.message || 'ไม่สามารถบันทึกการตั้งค่าได้');
    } finally {
      setSavingToggle(null);
    }
  };

  const handleDraftChange = (groupId, field, value) => {
    setDirtyGroups((prev) => ({ ...prev, [groupId]: true }));
    setDrafts((prev) => ({
      ...prev,
      [groupId]: {
        ...(prev[groupId] || {}),
        [field]: field === 'pin' ? value.replace(/\D/g, '').slice(0, 4) : value,
      },
    }));
    setGroupFeedback((prev) => ({ ...prev, [groupId]: null }));
  };

  const handleSaveGroup = async (group) => {
    if (!onUpdateGroup || savingGroupId != null) return;
    const draft = drafts[group.id] || {
      name: group.name ?? '',
      color: group.color ?? '#2563eb',
      pin: group.pin ?? '',
    };

    const trimmedName = draft.name.trim();
    const cleanPin = String(draft.pin || '').trim();

    if (!trimmedName) {
      setGroupFeedback((prev) => ({
        ...prev,
        [group.id]: { type: 'error', text: 'กรุณากรอกชื่อกลุ่ม' },
      }));
      return;
    }

    if (!/^\d{4}$/.test(cleanPin)) {
      setGroupFeedback((prev) => ({
        ...prev,
        [group.id]: { type: 'error', text: 'รหัส PIN ต้องเป็นตัวเลข 4 หลัก' },
      }));
      return;
    }

    setSavingGroupId(group.id);
    setGroupFeedback((prev) => ({ ...prev, [group.id]: null }));
    try {
      await onUpdateGroup(group.id, {
        name: trimmedName,
        color: draft.color || '#2563eb',
        pin: cleanPin,
      });
      setDirtyGroups((prev) => {
        const copy = { ...prev };
        delete copy[group.id];
        return copy;
      });
      setGroupFeedback((prev) => ({
        ...prev,
        [group.id]: { type: 'success', text: 'บันทึกข้อมูลกลุ่มเรียบร้อยแล้ว' },
      }));
    } catch (err) {
      setGroupFeedback((prev) => ({
        ...prev,
        [group.id]: { type: 'error', text: err?.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่' },
      }));
    } finally {
      setSavingGroupId(null);
    }
  };

  const handleSaveAdminPin = async (e) => {
    e.preventDefault();
    if (!onUpdateSettings || savingAdminPin) return;

    const cleanPin = newAdminPin.trim();
    const cleanConfirm = confirmAdminPin.trim();

    if (!/^\d{4}$/.test(cleanPin)) {
      setAdminPinFeedback({ type: 'error', text: 'รหัส PIN Admin ต้องเป็นตัวเลข 4 หลัก' });
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setAdminPinFeedback({ type: 'error', text: 'รหัส PIN ยืนยันไม่ตรงกัน' });
      return;
    }

    setSavingAdminPin(true);
    setAdminPinFeedback(null);
    try {
      await onUpdateSettings({
        admin_pin: cleanPin,
        hide_scores: Boolean(settings?.hide_scores),
        is_locked: Boolean(settings?.is_locked),
      });
      setNewAdminPin('');
      setConfirmAdminPin('');
      setAdminPinFeedback({ type: 'success', text: 'เปลี่ยนรหัส PIN สตาฟกลางเรียบร้อยแล้ว' });
    } catch (err) {
      setAdminPinFeedback({
        type: 'error',
        text: err?.message || 'ไม่สามารถเปลี่ยนรหัส PIN ได้',
      });
    } finally {
      setSavingAdminPin(false);
    }
  };

  const closeResetModal = () => {
    if (resetting) return;
    setResetModalStep(0);
    setResetConfirmText('');
  };

  const handleConfirmResetAll = async () => {
    if (!onResetAllScores || resetting) return;
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;

    setResetting(true);
    setResetFeedback(null);
    try {
      await onResetAllScores();
      setResetModalStep(0);
      setResetConfirmText('');
      setResetFeedback({
        type: 'success',
        text: 'รีเซ็ตคะแนนทั้งหมดของทุกกลุ่มเรียบร้อยแล้ว',
      });
    } catch (err) {
      setResetFeedback({
        type: 'error',
        text: err?.message || 'เกิดข้อผิดพลาดระหว่างรีเซ็ตคะแนน',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5 overflow-x-hidden sm:space-y-6">
      {/* Admin Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border-t-4 border-amber-400 bg-gradient-to-br from-[#091740] via-[#132c73] to-[#0c1d52] p-4 text-white shadow-xl sm:p-6">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-400/10 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#0c1842] shadow-lg shadow-amber-500/25 sm:h-12 sm:w-12">
              <Shield className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.16em] text-amber-300 uppercase sm:text-[11px]">
                SWSC69 STAFF CONTROL CENTER
              </p>
              <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-2xl">
                แผงควบคุมสตาฟกลาง (Admin)
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-blue-100/85 sm:text-sm">
                ควบคุมการซ่อนคะแนน ล็อกการแก้ไข จัดการชื่อ/สี/PIN ทั้ง 5 กลุ่ม และรีเซ็ตระบบ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                settings?.hide_scores
                  ? 'border border-amber-300/50 bg-amber-400/20 text-amber-200'
                  : 'border border-emerald-300/40 bg-emerald-400/20 text-emerald-100'
              }`}
            >
              {settings?.hide_scores ? (
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Eye className="h-3.5 w-3.5 shrink-0" />
              )}
              {settings?.hide_scores ? 'ซ่อนคะแนนอยู่' : 'แสดงคะแนนอยู่'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                settings?.is_locked
                  ? 'border border-rose-300/50 bg-rose-500/25 text-rose-100'
                  : 'border border-sky-300/40 bg-sky-400/20 text-sky-100'
              }`}
            >
              {settings?.is_locked ? (
                <Lock className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Unlock className="h-3.5 w-3.5 shrink-0" />
              )}
              {settings?.is_locked ? 'ล็อกการแก้ไขแล้ว' : 'เปิดให้พี่บ้านกรอกคะแนน'}
            </span>
          </div>
        </div>
      </section>

      {/* 1. Quick Toggles Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-gradient-to-r from-[#f4f7ff] to-[#fffdf5] px-4 py-3.5 sm:px-5 sm:py-4">
          <SlidersHorizontal className="h-5 w-5 shrink-0 text-[#132c73]" />
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#0c1b47] sm:text-base">
              ควบคุมสถานะกิจกรรมด่วน
            </h3>
            <p className="text-xs text-slate-500">
              มีผลทันทีแบบเรียลไทม์กับทุกเครื่องที่เปิดใช้งานอยู่
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 p-4 sm:p-5">
          {toggleError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {toggleError}
            </div>
          )}

          {/* Hide Scores Toggle */}
          <div className="flex items-center justify-between gap-3 pb-4 sm:gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                  settings?.hide_scores
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-blue-50 text-[#132c73]'
                }`}
              >
                {settings?.hide_scores ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[#0c1b47]">
                  โหมดซ่อนคะแนนระหว่างเล่น
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  ซ่อนตารางอันดับจากหน้าจอพี่บ้าน (แสดงหน้าจอรอเฉลยผลแทน) แต่สตาฟกลางยังเห็นคะแนนและเปิดโหมดจอใหญ่ได้ตามปกติ
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings?.hide_scores)}
              aria-label="สลับโหมดซ่อนคะแนนระหว่างเล่น"
              disabled={savingToggle === 'hide_scores'}
              onClick={() => handleToggleSetting('hide_scores')}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer touch-manipulation items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400 focus:ring-offset-2 disabled:opacity-50 ${
                settings?.hide_scores ? 'bg-amber-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform ${
                  settings?.hide_scores ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Lock Scoring Toggle */}
          <div className="flex items-center justify-between gap-3 pt-4 sm:gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                  settings?.is_locked
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-blue-50 text-[#132c73]'
                }`}
              >
                {settings?.is_locked ? (
                  <Lock className="h-5 w-5" />
                ) : (
                  <Unlock className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[#0c1b47]">
                  ล็อกการแก้ไขคะแนน
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  เปิดเมื่อหมดเวลากิจกรรม เพื่อป้องกันพี่บ้านติ๊กภารกิจหรือแก้ไขคะแนนเพิ่มเติม (Admin ยังสามารถเข้าไปตรวจ/แก้ไขได้)
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings?.is_locked)}
              aria-label="สลับการล็อกการแก้ไขคะแนน"
              disabled={savingToggle === 'is_locked'}
              onClick={() => handleToggleSetting('is_locked')}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer touch-manipulation items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-rose-400 focus:ring-offset-2 disabled:opacity-50 ${
                settings?.is_locked ? 'bg-rose-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform ${
                  settings?.is_locked ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Group Management Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-[#f4f7ff] to-[#fffdf5] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Users className="h-5 w-5 shrink-0 text-[#132c73]" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#0c1b47] sm:text-base">
                จัดการข้อมูลทั้ง {groups.length} กลุ่ม
              </h3>
              <p className="text-xs text-slate-500">
                แก้ไขชื่อกลุ่ม สีประจำกลุ่ม รหัส PIN 4 หลัก หรือเข้าไปตรวจ/แก้คะแนนแต่ละกลุ่มได้โดยตรง
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-100 p-3.5 sm:p-5">
          {groups.map((group) => {
            const draft = drafts[group.id] || {
              name: group.name ?? '',
              color: group.color ?? '#2563eb',
              pin: group.pin ?? '',
            };
            const rowStats = scoreByGroupId.get(Number(group.id));
            const isSaving = savingGroupId === group.id;
            const feedback = groupFeedback[group.id];

            return (
              <div key={group.id} className="py-3.5 first:pt-1 last:pb-1 sm:py-4">
                <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-3.5 sm:p-4">
                  {/* Top Header of Group Card */}
                  <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-5 w-5 shrink-0 rounded-full shadow-sm ring-2 ring-white"
                        style={{ backgroundColor: draft.color || '#2563eb' }}
                      />
                      <span className="truncate text-sm font-extrabold text-[#0c1b47]">
                        #{group.id} • {group.name}
                      </span>
                      {rowStats && (
                        <span className="shrink-0 rounded-full bg-[#0f2461]/10 px-2.5 py-0.5 text-xs font-extrabold text-[#0f2461] tabular-nums">
                          {formatPoints(rowStats.totalPoints)} คะแนน
                        </span>
                      )}
                    </div>

                    {typeof onSelectGroupToEdit === 'function' && (
                      <button
                        type="button"
                        onClick={() => onSelectGroupToEdit(group.id)}
                        className="inline-flex min-h-[42px] w-full cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#132c73]/25 bg-white px-3 py-2 text-xs font-bold text-[#132c73] shadow-xs transition hover:border-[#132c73] hover:bg-[#132c73] hover:text-white active:scale-[0.99] sm:min-h-[36px] sm:w-auto sm:py-1.5"
                      >
                        <ClipboardEdit className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                        เข้าไปตรวจ/แก้คะแนนกลุ่มนี้
                      </button>
                    )}
                  </div>

                  {/* Inputs Row */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    {/* Group Name */}
                    <div className="md:col-span-5">
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        ชื่อกลุ่ม
                      </label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => handleDraftChange(group.id, 'name', e.target.value)}
                        placeholder="เช่น กลุ่ม 1"
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-semibold text-slate-900 outline-none transition focus:border-[#132c73] focus:ring-2 focus:ring-blue-200 sm:text-sm"
                      />
                    </div>

                    {/* 4-Digit PIN */}
                    <div className="md:col-span-3">
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        รหัส PIN (4 หลัก)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        maxLength={4}
                        value={draft.pin}
                        onChange={(e) => handleDraftChange(group.id, 'pin', e.target.value)}
                        placeholder="1111"
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-base font-bold tracking-[0.25em] text-slate-900 outline-none transition focus:border-[#132c73] focus:ring-2 focus:ring-blue-200 sm:text-sm"
                      />
                    </div>

                    {/* Save Button */}
                    <div className="flex items-end md:col-span-4">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveGroup(group)}
                        className="inline-flex min-h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0e225c] to-[#1a3a94] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Save className="h-4 w-4 text-amber-300" />
                        {isSaving ? 'กำลังบันทึก...' : 'บันทึกกลุ่มนี้'}
                      </button>
                    </div>
                  </div>

                  {/* Color Swatch Picker */}
                  <div className="mt-3.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600">
                      <Palette className="h-3.5 w-3.5 text-slate-500" />
                      สีประจำกลุ่ม:
                    </span>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
                      {COLOR_SWATCHES.map((swatch) => {
                        const selected =
                          String(draft.color || '').toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={swatch.label}
                            aria-label={`เลือกสี${swatch.label}`}
                            onClick={() => handleDraftChange(group.id, 'color', swatch.hex)}
                            className={`flex h-8 w-8 cursor-pointer touch-manipulation items-center justify-center rounded-full transition hover:scale-110 active:scale-95 sm:h-7 sm:w-7 ${
                              selected
                                ? 'ring-2 ring-[#0c1b47] ring-offset-2'
                                : 'ring-1 ring-black/10'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          >
                            {selected && <Check className="h-3.5 w-3.5 stroke-[3] text-white" />}
                          </button>
                        );
                      })}
                      <label
                        title="เลือกสีกำหนดเอง"
                        className="inline-flex min-h-[34px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <input
                          type="color"
                          value={draft.color || '#2563eb'}
                          onChange={(e) => handleDraftChange(group.id, 'color', e.target.value)}
                          className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                        />
                        กำหนดเอง
                      </label>
                    </div>
                  </div>

                  {/* Per-group feedback */}
                  {feedback && (
                    <p
                      className={`mt-2.5 text-xs font-bold ${
                        feedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {feedback.text}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Admin PIN Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-gradient-to-r from-[#f4f7ff] to-[#fffdf5] px-4 py-3.5 sm:px-5 sm:py-4">
          <KeyRound className="h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#0c1b47] sm:text-base">
              เปลี่ยนรหัส PIN สตาฟกลาง (Admin)
            </h3>
            <p className="text-xs text-slate-500">
              ใช้สำหรับเข้าสู่ระบบหน้า Admin เพื่อจัดการคะแนนและตั้งค่าระบบ
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveAdminPin} className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                รหัส PIN Admin ใหม่ (4 หลัก)
              </label>
              <input
                type={showAdminPin ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="new-password"
                maxLength={4}
                value={newAdminPin}
                onChange={(e) => {
                  setNewAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setAdminPinFeedback(null);
                }}
                placeholder="เช่น 9999"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base font-bold tracking-[0.25em] text-slate-900 outline-none transition focus:border-[#132c73] focus:ring-2 focus:ring-blue-200 sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                ยืนยันรหัส PIN Admin ใหม่
              </label>
              <input
                type={showAdminPin ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="new-password"
                maxLength={4}
                value={confirmAdminPin}
                onChange={(e) => {
                  setConfirmAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setAdminPinFeedback(null);
                }}
                placeholder="กรอกซ้ำอีกครั้ง"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base font-bold tracking-[0.25em] text-slate-900 outline-none transition focus:border-[#132c73] focus:ring-2 focus:ring-blue-200 sm:text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-2 text-xs font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={showAdminPin}
                onChange={(e) => setShowAdminPin(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#132c73] focus:ring-blue-500"
              />
              แสดงตัวเลขรหัส PIN
            </label>

            <button
              type="submit"
              disabled={savingAdminPin}
              className="inline-flex min-h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-5 py-2.5 text-sm font-extrabold text-[#0b163c] shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <KeyRound className="h-4 w-4 shrink-0" />
              {savingAdminPin ? 'กำลังบันทึก...' : 'บันทึกรหัส PIN Admin'}
            </button>
          </div>

          {adminPinFeedback && (
            <p
              className={`text-xs font-bold ${
                adminPinFeedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {adminPinFeedback.text}
            </p>
          )}
        </form>
      </section>

      {/* 4. Danger Zone Card */}
      <section className="overflow-hidden rounded-2xl border-2 border-red-200 bg-red-50/40 shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-red-200/80 bg-red-50 px-4 py-3.5 sm:px-5 sm:py-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-red-900 sm:text-base">
              พื้นที่อันตราย (Danger Zone)
            </h3>
            <p className="text-xs text-red-700/90">
              การดำเนินการนี้ไม่สามารถย้อนกลับได้ กรุณาตรวจสอบให้แน่ใจก่อนกดยืนยัน
            </p>
          </div>
        </div>

        <div className="flex flex-col items-stretch justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="min-w-0">
            <h4 className="text-sm font-extrabold text-red-950">
              รีเซ็ตคะแนนทั้งหมดของทุกกลุ่ม
            </h4>
            <p className="mt-0.5 text-xs leading-relaxed text-red-800/85">
              ล้างรายการติ๊กภารกิจเสริม, ตามหาพี่ และคะแนนภารกิจพิเศษของทั้ง 5 กลุ่มกลับเป็น 0 (ชื่อกลุ่ม สี และรหัส PIN จะยังคงเดิม)
            </p>
            {resetFeedback && (
              <p
                className={`mt-2 text-xs font-bold ${
                  resetFeedback.type === 'success' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {resetFeedback.text}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setResetConfirmText('');
              setResetModalStep(1);
            }}
            className="inline-flex min-h-[46px] w-full shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-md shadow-red-500/25 transition hover:brightness-110 active:scale-[0.98] sm:w-auto"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            รีเซ็ตคะแนนทั้งหมดของทุกกลุ่ม
          </button>
        </div>
      </section>

      {/* 2-Step Reset Confirmation Modal (Bottom-sheet friendly on mobile) */}
      {resetModalStep > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#060f2b]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการรีเซ็ตคะแนนทั้งหมด"
        >
          <div
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-red-200 bg-white shadow-2xl sm:rounded-3xl"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <div className="flex items-center justify-between border-b border-red-100 bg-red-50 px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="truncate text-base font-extrabold text-red-950">
                    ยืนยันการรีเซ็ตคะแนนทั้งหมด
                  </h4>
                  <p className="text-[11px] font-bold text-red-600">
                    ขั้นตอนที่ {resetModalStep} จาก 2
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeResetModal}
                disabled={resetting}
                className="flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl text-slate-500 hover:bg-red-100 hover:text-red-700"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resetModalStep === 1 ? (
              <div className="space-y-4 p-5">
                <p className="text-sm leading-relaxed text-slate-700">
                  คุณกำลังจะลบข้อมูลคะแนนทั้งหมดของทุกกลุ่ม ได้แก่:
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs font-semibold text-red-800">
                  <li>การติ๊กภารกิจเสริมทั้งหมด (30 ข้อ) ของทุกกลุ่ม</li>
                  <li>การติ๊กและบันทึกชื่อ “ตามหาพี่ที่หายไป” ของทุกกลุ่ม</li>
                  <li>รายการคะแนนภารกิจพิเศษทั้งหมดของทุกกลุ่ม</li>
                </ul>
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  ข้อมูลชื่อกลุ่ม สีประจำกลุ่ม และรหัส PIN จะไม่ถูกลบ
                </p>

                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeResetModal}
                    className="min-h-[44px] w-full cursor-pointer touch-manipulation rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 sm:w-auto"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetModalStep(2)}
                    className="min-h-[44px] w-full cursor-pointer touch-manipulation rounded-xl bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-700 sm:w-auto"
                  >
                    เข้าใจแล้ว ดำเนินการต่อ
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 p-5">
                <p className="text-sm leading-relaxed text-slate-700">
                  เพื่อยืนยันขั้นสุดท้าย กรุณาพิมพ์คำว่า{' '}
                  <span className="rounded bg-red-100 px-1.5 py-0.5 font-mono font-extrabold text-red-700">
                    RESET
                  </span>{' '}
                  ในช่องด้านล่าง
                </p>

                <input
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="พิมพ์คำว่า RESET"
                  autoFocus
                  className="min-h-[46px] w-full rounded-xl border-2 border-red-200 bg-white px-3.5 py-2.5 font-mono text-base font-bold tracking-widest text-red-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-200 sm:text-sm"
                />

                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setResetModalStep(1)}
                    disabled={resetting}
                    className="min-h-[44px] w-full cursor-pointer touch-manipulation rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
                  >
                    ย้อนกลับ
                  </button>
                  <button
                    type="button"
                    disabled={resetting || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                    onClick={handleConfirmResetAll}
                    className="inline-flex min-h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" />
                    {resetting ? 'กำลังรีเซ็ต...' : 'ยืนยันรีเซ็ตคะแนนทั้งหมด'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
