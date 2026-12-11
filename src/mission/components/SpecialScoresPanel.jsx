import { useState, useMemo } from 'react';
import {
  Star,
  Plus,
  Minus,
  Pencil,
  Trash2,
  Check,
  X,
  Lock,
} from 'lucide-react';

export default function SpecialScoresPanel({
  group,
  specialScores = [],
  isLocked = false,
  isAdmin = false,
  onAddSpecial,
  onUpdateSpecial,
  onDeleteSpecial,
}) {
  const editDisabled = isLocked && !isAdmin;

  // Add form state
  const [title, setTitle] = useState('');
  const [sign, setSign] = useState(1); // 1 for +, -1 for -
  const [pointsInput, setPointsInput] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSign, setEditSign] = useState(1);
  const [editPoints, setEditPoints] = useState('');
  const [editNote, setEditNote] = useState('');

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const groupSpecials = useMemo(
    () => specialScores.filter((s) => s.group_id === group?.id),
    [specialScores, group?.id]
  );

  const netSpecialPoints = useMemo(
    () => groupSpecials.reduce((sum, s) => sum + (Number(s.points) || 0), 0),
    [groupSpecials]
  );

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (editDisabled || submitting) return;

    const cleanTitle = title.trim();
    const rawNum = parseInt(pointsInput, 10);

    if (!cleanTitle) {
      setFormError('กรุณาระบุชื่อภารกิจพิเศษหรือรายการคะแนน');
      return;
    }
    if (Number.isNaN(rawNum) || rawNum === 0) {
      setFormError('กรุณาระบุจำนวนคะแนนเป็นตัวเลขที่มากกว่า 0');
      return;
    }

    const signedPoints = sign * Math.abs(rawNum);
    setFormError('');
    setSubmitting(true);
    try {
      await onAddSpecial({
        title: cleanTitle,
        points: signedPoints,
        note: note.trim(),
      });
      setTitle('');
      setPointsInput('');
      setNote('');
      setSign(1);
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (item) => {
    if (editDisabled) return;
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditTitle(item.title || '');
    setEditSign(Number(item.points) < 0 ? -1 : 1);
    setEditPoints(String(Math.abs(Number(item.points) || 0)));
    setEditNote(item.note || '');
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const saveEdit = async (id) => {
    if (editDisabled) return;
    const cleanTitle = editTitle.trim();
    const rawNum = parseInt(editPoints, 10);
    if (!cleanTitle || Number.isNaN(rawNum) || rawNum === 0) return;

    await onUpdateSpecial(id, {
      title: cleanTitle,
      points: editSign * Math.abs(rawNum),
      note: editNote.trim(),
    });
    setEditingId(null);
  };

  if (!group) return null;

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 bg-gradient-to-r from-[#0f1e45] to-[#1e3a8a] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
            <Star className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-base leading-tight">
              ภารกิจพิเศษ / คะแนนพิเศษ
            </h3>
            <p className="text-[11px] text-blue-100/80">
              เพิ่มคะแนนพิเศษ (+) หรือหักคะแนน (-) ได้ตามสถานการณ์
            </p>
          </div>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-extrabold shrink-0 tabular-nums ${
            netSpecialPoints < 0
              ? 'bg-rose-500 text-white'
              : 'bg-amber-400 text-[#0f1e45]'
          }`}
        >
          {netSpecialPoints > 0
            ? `+${netSpecialPoints.toLocaleString()}`
            : netSpecialPoints.toLocaleString()}{' '}
          คะแนน
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* Add Form */}
        {editDisabled ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>ระบบถูกล็อกโดยสตาฟกลาง ไม่สามารถเพิ่มหรือแก้ไขคะแนนพิเศษได้</span>
          </div>
        ) : (
          <form
            onSubmit={handleAddSubmit}
            className="rounded-2xl bg-slate-50/90 border border-slate-200 p-4 space-y-3"
          >
            <div className="text-xs font-bold text-[#0f1e45] uppercase tracking-wider">
              เพิ่มรายการคะแนนพิเศษ
            </div>

            <div>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFormError('');
                }}
                placeholder="ชื่อภารกิจ / เหตุผล (จำเป็น เช่น ชนะเกมพิเศษ)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#1e3a8a] focus:ring-2 focus:ring-[#1e3a8a]/15 outline-none text-base sm:text-sm text-slate-800 placeholder:text-slate-400"
              />
            </div>

            <div className="flex items-stretch gap-2">
              {/* Quick +/- Toggle */}
              <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSign(1)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                    sign === 1
                      ? 'bg-emerald-500 text-white shadow-xs'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
                  <span>บวก</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSign(-1)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                    sign === -1
                      ? 'bg-rose-500 text-white shadow-xs'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
                  <span>ลบ</span>
                </button>
              </div>

              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                min="1"
                value={pointsInput}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('-')) {
                    setSign(-1);
                    setPointsInput(val.slice(1));
                  } else {
                    setPointsInput(val);
                  }
                  setFormError('');
                }}
                placeholder="คะแนน"
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#1e3a8a] focus:ring-2 focus:ring-[#1e3a8a]/15 outline-none text-base sm:text-sm font-bold text-slate-800 placeholder:text-slate-400 placeholder:font-normal"
              />
            </div>

            <div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="หมายเหตุเพิ่มเติม (ไม่บังคับ)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#1e3a8a] focus:ring-2 focus:ring-[#1e3a8a]/15 outline-none text-base sm:text-sm text-slate-800 placeholder:text-slate-400"
              />
            </div>

            {formError && (
              <p className="text-xs font-semibold text-rose-600">{formError}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#0f1e45] hover:bg-[#172c66] active:scale-[0.99] text-amber-300 font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              <span>{submitting ? 'กำลังบันทึก...' : 'เพิ่มคะแนนพิเศษ'}</span>
            </button>
          </form>
        )}

        {/* List of Special Scores */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>รายการทั้งหมด ({groupSpecials.length})</span>
          </div>

          {groupSpecials.length === 0 ? (
            <div className="py-8 text-center rounded-2xl border border-dashed border-slate-200 text-slate-400 text-sm">
              ยังไม่มีรายการคะแนนพิเศษสำหรับกลุ่มนี้
            </div>
          ) : (
            groupSpecials.map((item) => {
              const isEditing = editingId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const pts = Number(item.points) || 0;

              if (isEditing) {
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border-2 border-[#1e3a8a] bg-blue-50/40 p-3.5 space-y-2.5"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="ชื่อรายการ"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-base sm:text-sm font-medium outline-none focus:border-[#1e3a8a]"
                    />
                    <div className="flex items-stretch gap-2">
                      <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditSign(1)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-bold cursor-pointer ${
                            editSign === 1
                              ? 'bg-emerald-500 text-white'
                              : 'text-slate-500'
                          }`}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditSign(-1)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-bold cursor-pointer ${
                            editSign === -1
                              ? 'bg-rose-500 text-white'
                              : 'text-slate-500'
                          }`}
                        >
                          -
                        </button>
                      </div>
                      <input
                        type="number"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        min="1"
                        value={editPoints}
                        onChange={(e) =>
                          setEditPoints(e.target.value.replace(/^-/, ''))
                        }
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-slate-200 text-base sm:text-sm font-bold outline-none focus:border-[#1e3a8a]"
                      />
                    </div>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="หมายเหตุ (ไม่บังคับ)"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-base sm:text-sm outline-none focus:border-[#1e3a8a]"
                    />
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(item.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0f1e45] text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        บันทึก
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                          pts >= 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {pts >= 0 ? `+${pts.toLocaleString()}` : pts.toLocaleString()}
                      </span>
                      <span className="font-bold text-sm sm:text-base text-[#0f1e45] break-words">
                        {item.title}
                      </span>
                    </div>
                    {item.note && (
                      <p className="text-xs text-slate-500 mt-1 break-words">
                        {item.note}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  {!editDisabled && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteSpecial(item.id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                          >
                            ลบเลย
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label="แก้ไข"
                            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-blue-50 active:bg-blue-100 text-slate-600 hover:text-[#1e3a8a] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label="ลบ"
                            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-rose-50 active:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
