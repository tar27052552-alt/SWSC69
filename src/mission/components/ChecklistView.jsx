import { useState, useMemo } from 'react';
import {
  Check,
  Search,
  Sparkles,
  UserSearch,
  Info,
  ChevronDown,
  ChevronUp,
  Save,
  Lock,
  X,
  CheckCircle2,
} from 'lucide-react';
import { BONUS_MISSIONS, SENIOR_MISSIONS, SENIOR_NOTES } from '../missionsData';

function SeniorMissionRow({
  mission,
  completion,
  disabled,
  onToggle,
  onSaveNote,
}) {
  const isDone = Boolean(completion?.completed);
  const remoteNote = completion?.note ?? '';
  const [draft, setDraft] = useState(null);
  const [justSaved, setJustSaved] = useState(false);

  const currentValue = draft !== null ? draft : remoteNote;
  const isDirty = draft !== null && draft !== remoteNote;

  const commitNote = async () => {
    if (disabled) {
      setDraft(null);
      return;
    }
    if (!isDirty) {
      setDraft(null);
      return;
    }
    const trimmed = currentValue.trim();
    setDraft(null);
    await onSaveNote(mission.id, trimmed);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1600);
  };

  return (
    <div
      className={`rounded-2xl border-2 p-4 transition-all ${
        isDone
          ? 'bg-emerald-50/70 border-emerald-300 shadow-xs'
          : 'bg-white border-slate-200 hover:border-amber-300'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggle(mission.id, !isDone, currentValue.trim())}
          className={`flex-1 flex items-center gap-3.5 text-left ${
            disabled ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
          }`}
        >
          <span
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all border-2 ${
              isDone
                ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                : 'bg-slate-50 border-slate-300 text-slate-400'
            }`}
          >
            {isDone ? (
              <Check className="w-6 h-6" strokeWidth={3} />
            ) : (
              <span className="font-bold text-sm">{mission.number}</span>
            )}
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`font-bold text-base ${
                  isDone ? 'text-emerald-900' : 'text-[#0f1e45]'
                }`}
              >
                {mission.title}
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  isDone
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                +{mission.points.toLocaleString()} คะแนน
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isDone ? 'ผ่านภารกิจและได้ลายเซ็นพี่แล้ว' : 'แตะเพื่อติ๊กเมื่อทำภารกิจกับพี่สำเร็จ'}
            </p>
          </div>
        </button>

        {disabled && <Lock className="w-4 h-4 text-slate-400 shrink-0" />}
      </div>

      {/* Inline Senior Name / Note Input */}
      <div className="mt-3 pt-3 border-t border-slate-200/70 flex items-center gap-2">
        <input
          type="text"
          value={currentValue}
          disabled={disabled}
          onBlur={commitNote}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          placeholder="บันทึกชื่อพี่ / หมายเหตุ (เช่น พี่บาส ม.6/1)"
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#1e3a8a] focus:ring-2 focus:ring-[#1e3a8a]/15 outline-none text-sm text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
        />
        <button
          type="button"
          disabled={disabled || !isDirty}
          onClick={commitNote}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all ${
            justSaved
              ? 'bg-emerald-500 text-white'
              : isDirty && !disabled
              ? 'bg-[#0f1e45] text-amber-300 hover:bg-[#172c66] cursor-pointer shadow-xs'
              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
          }`}
        >
          {justSaved ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>บันทึกแล้ว</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>บันทึก</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export default function ChecklistView({
  group,
  completions = [],
  scoreRow,
  isLocked = false,
  isAdmin = false,
  onToggleMission,
  onUpdateNote,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'pending' | 'done'
  const [showSeniorRules, setShowSeniorRules] = useState(true);

  const editDisabled = isLocked && !isAdmin;

  const completionMap = useMemo(() => {
    const map = new Map();
    for (const c of completions) {
      if (c.group_id === group?.id) {
        map.set(c.mission_id, c);
      }
    }
    return map;
  }, [completions, group?.id]);

  const bonusDoneCount = scoreRow?.bonusCount ?? 0;
  const seniorDoneCount = scoreRow?.seniorCount ?? 0;
  const maxBonusPoints = useMemo(
    () => BONUS_MISSIONS.reduce((sum, m) => sum + m.points, 0),
    []
  );
  const maxSeniorPoints = useMemo(
    () => SENIOR_MISSIONS.reduce((sum, m) => sum + m.points, 0),
    []
  );
  const totalMissions = BONUS_MISSIONS.length + SENIOR_MISSIONS.length;
  const totalDoneMissions = bonusDoneCount + seniorDoneCount;
  const progressPct = Math.round((totalDoneMissions / totalMissions) * 100);

  const filteredBonus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return BONUS_MISSIONS.filter((m) => {
      const done = Boolean(completionMap.get(m.id)?.completed);
      if (filter === 'done' && !done) return false;
      if (filter === 'pending' && done) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        String(m.number).includes(q) ||
        String(m.points).includes(q)
      );
    });
  }, [search, filter, completionMap]);

  if (!group) return null;

  const bonusPoints = scoreRow?.bonusPoints ?? 0;
  const seniorPoints = scoreRow?.seniorPoints ?? 0;
  const specialPoints = scoreRow?.specialPoints ?? 0;
  const totalPoints = scoreRow?.totalPoints ?? 0;

  return (
    <div className="space-y-6">
      {/* Sticky Mini Score Summary */}
      <div className="sticky top-[62px] z-20 -mx-1 px-1 pt-1">
        <div className="royal-surface rounded-2xl p-4 text-white shadow-lg border border-amber-400/40 overflow-hidden">
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-4 h-4 rounded-full ring-2 ring-white/50 shrink-0"
                  style={{ backgroundColor: group.color || '#2563eb' }}
                />
                <h2 className="font-extrabold text-base sm:text-lg truncate">
                  {group.name}
                </h2>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[11px] text-amber-200/90 font-medium leading-none">
                  คะแนนรวมทั้งหมด
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-300 leading-tight tabular-nums">
                  {totalPoints.toLocaleString()}
                  <span className="text-xs font-semibold text-amber-200/80 ml-1">
                    คะแนน
                  </span>
                </div>
              </div>
            </div>

            {/* Breakdown Row */}
            <div className="grid grid-cols-3 gap-2 mt-3">
              <div className="rounded-xl bg-white/10 border border-white/10 px-2.5 py-1.5 text-center backdrop-blur-xs">
                <div className="text-[10px] sm:text-[11px] text-blue-100/80 truncate">
                  ภารกิจเสริม ({bonusDoneCount}/{BONUS_MISSIONS.length})
                </div>
                <div className="text-sm sm:text-base font-bold text-white tabular-nums">
                  {bonusPoints.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 px-2.5 py-1.5 text-center backdrop-blur-xs">
                <div className="text-[10px] sm:text-[11px] text-blue-100/80 truncate">
                  ตามหาพี่ ({seniorDoneCount}/{SENIOR_MISSIONS.length})
                </div>
                <div className="text-sm sm:text-base font-bold text-white tabular-nums">
                  {seniorPoints.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 px-2.5 py-1.5 text-center backdrop-blur-xs">
                <div className="text-[10px] sm:text-[11px] text-blue-100/80 truncate">
                  ภารกิจพิเศษ
                </div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums ${
                    specialPoints < 0 ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  {specialPoints > 0 ? `+${specialPoints.toLocaleString()}` : specialPoints.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] text-blue-100/80 mb-1">
                <span>ความคืบหน้าภารกิจหลัก</span>
                <span className="font-bold text-amber-300">
                  {totalDoneMissions}/{totalMissions} ข้อ ({progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full royal-gold-gradient transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: 30 Bonus Missions */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-4 bg-gradient-to-r from-[#0f1e45] to-[#1e3a8a] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                ภารกิจเสริม (30 ข้อ)
              </h3>
              <p className="text-[11px] text-blue-100/80">
                แตะที่แต่ละข้อเพื่อติ๊กทำแล้ว • รวมสูงสุด {maxBonusPoints.toLocaleString()} คะแนน
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-400 text-[#0f1e45] text-xs font-extrabold shrink-0">
            {bonusDoneCount}/30
          </span>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-3.5 sm:p-4 bg-slate-50/80 border-b border-slate-200/80 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อภารกิจ, เลขข้อ หรือคะแนน..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#1e3a8a] focus:ring-2 focus:ring-[#1e3a8a]/15 outline-none text-sm text-slate-800 placeholder:text-slate-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {[
              { id: 'all', label: `ทั้งหมด (${BONUS_MISSIONS.length})` },
              {
                id: 'pending',
                label: `ยังไม่ทำ (${BONUS_MISSIONS.length - bonusDoneCount})`,
              },
              { id: 'done', label: `ทำแล้ว (${bonusDoneCount})` },
            ].map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? 'bg-[#0f1e45] text-amber-300 shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mission List */}
        <div className="divide-y divide-slate-100">
          {filteredBonus.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400">
              <p className="text-sm font-medium">ไม่พบภารกิจที่ตรงกับตัวกรอง</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilter('all');
                }}
                className="mt-2 text-xs font-bold text-[#1e3a8a] underline cursor-pointer"
              >
                แสดงภารกิจทั้งหมด
              </button>
            </div>
          ) : (
            filteredBonus.map((mission) => {
              const record = completionMap.get(mission.id);
              const isDone = Boolean(record?.completed);
              return (
                <button
                  key={mission.id}
                  type="button"
                  disabled={editDisabled}
                  onClick={() =>
                    onToggleMission(mission.id, !isDone, record?.note ?? '')
                  }
                  className={`w-full px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5 text-left transition-colors ${
                    isDone
                      ? 'bg-emerald-50/60 hover:bg-emerald-50'
                      : 'bg-white hover:bg-slate-50/90'
                  } ${editDisabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer active:bg-blue-50/70'}`}
                >
                  {/* Number Badge */}
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                      isDone
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-[#e8eefc] text-[#1e3a8a]'
                    }`}
                  >
                    {String(mission.number).padStart(2, '0')}
                  </span>

                  {/* Title & Points */}
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm sm:text-[15px] font-medium leading-snug ${
                        isDone
                          ? 'text-emerald-900/80 line-through decoration-emerald-400/70'
                          : 'text-slate-800'
                      }`}
                    >
                      {mission.title}
                    </p>
                    <div className="mt-1">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                          isDone
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                        }`}
                      >
                        +{mission.points} คะแนน
                      </span>
                    </div>
                  </div>

                  {/* Big Touch Checkbox */}
                  <span
                    className={`w-11 h-11 rounded-2xl border-2 flex items-center justify-center shrink-0 transition-all ${
                      isDone
                        ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/30 scale-100'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-6 h-6" strokeWidth={3} />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* SECTION 2: Find Missing Seniors (3 items x 500 pts) */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-4 bg-gradient-to-r from-[#0f1e45] to-[#1e3a8a] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
              <UserSearch className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                ตามหาพี่ที่หายไป (3 คน • คนละ 500 คะแนน)
              </h3>
              <p className="text-[11px] text-blue-100/80">
                รวมสูงสุด {maxSeniorPoints.toLocaleString()} คะแนน • บันทึกชื่อพี่ได้ในแต่ละช่อง
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-400 text-[#0f1e45] text-xs font-extrabold shrink-0">
            {seniorDoneCount}/3
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Collapsible 4 Rules Info Box */}
          <div className="rounded-2xl bg-amber-50/80 border border-amber-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSeniorRules((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-amber-100/50 transition-colors"
            >
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <Info className="w-4 h-4 text-amber-600 shrink-0" />
                <span>กติกาการตามหาพี่ที่หายไป ({SENIOR_NOTES.length} ข้อ)</span>
              </div>
              {showSeniorRules ? (
                <ChevronUp className="w-4 h-4 text-amber-700 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-amber-700 shrink-0" />
              )}
            </button>
            {showSeniorRules && (
              <ol className="px-4 pb-3.5 pt-0.5 space-y-1.5 text-xs sm:text-sm text-amber-950/90 list-decimal list-inside">
                {SENIOR_NOTES.map((rule, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {rule}
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* 3 Senior Cards */}
          <div className="space-y-3">
            {SENIOR_MISSIONS.map((mission) => (
              <SeniorMissionRow
                key={mission.id}
                mission={mission}
                completion={completionMap.get(mission.id)}
                disabled={editDisabled}
                onToggle={onToggleMission}
                onSaveNote={onUpdateNote}
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
