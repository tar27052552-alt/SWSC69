import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Trophy,
  Crown,
  Medal,
  Eye,
  EyeOff,
  Sparkles,
  Tv,
  ChevronRight,
  RotateCcw,
  X,
  Lock,
  CheckCircle2,
  Users,
  Star,
  Award,
  Layers,
} from 'lucide-react';

const CONFETTI_PIECES = Array.from({ length: 36 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 2.85) % 100}%`,
  delay: `${(idx % 9) * 0.22}s`,
  duration: `${2.8 + (idx % 5) * 0.55}s`,
  size: 8 + (idx % 4) * 3,
  color: ['#fbbf24', '#f59e0b', '#fde68a', '#60a5fa', '#ffffff', '#38bdf8'][idx % 6],
  rotation: (idx * 37) % 360,
}));

function formatPoints(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('th-TH');
}

function formatSignedPoints(value) {
  const num = Number(value) || 0;
  if (num > 0) return `+${num.toLocaleString('th-TH')}`;
  return num.toLocaleString('th-TH');
}

function RankBadge({ rank }) {
  if (rank === 1) {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-yellow-300 via-amber-400 to-amber-600 text-[#1b1200] shadow-lg shadow-amber-500/30 ring-2 ring-amber-200/80">
        <Crown className="h-6 w-6 stroke-[2.4]" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 via-slate-300 to-slate-500 text-slate-900 shadow-md ring-2 ring-slate-200/80">
        <Medal className="h-5 w-5 stroke-[2.3]" />
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 via-orange-600 to-amber-800 text-amber-50 shadow-md ring-2 ring-orange-300/60">
        <Award className="h-5 w-5 stroke-[2.3]" />
      </div>
    );
  }
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0f2461] text-base font-extrabold text-amber-300 ring-1 ring-blue-400/30">
      {rank}
    </div>
  );
}

function BigScreenRevealOverlay({ scoreRows, onClose }) {
  const totalGroups = scoreRows.length;
  const [revealedCount, setRevealedCount] = useState(0);
  const [lastRevealedIdx, setLastRevealedIdx] = useState(null);

  const isRevealed = useCallback(
    (idx) => {
      if (idx < 0 || idx >= totalGroups) return false;
      return revealedCount >= totalGroups - idx;
    },
    [revealedCount, totalGroups],
  );

  const nextRankToReveal = totalGroups - revealedCount;
  const allRevealed = revealedCount >= totalGroups;
  const championRevealed = totalGroups > 0 && isRevealed(0);

  const handleRevealNext = useCallback(() => {
    setRevealedCount((prev) => {
      if (prev >= totalGroups) return prev;
      const nextCount = prev + 1;
      const revealedIdx = totalGroups - nextCount;
      setLastRevealedIdx(revealedIdx);
      return nextCount;
    });
  }, [totalGroups]);

  const handleRevealAll = useCallback(() => {
    setRevealedCount(totalGroups);
    setLastRevealedIdx(0);
  }, [totalGroups]);

  const handleReset = useCallback(() => {
    setRevealedCount(0);
    setLastRevealedIdx(null);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        if (document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
          handleRevealNext();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRevealNext, onClose]);

  const podiumSlots = [
    { idx: 1, rank: 2, label: 'รองชนะเลิศอันดับ 1', shortLabel: 'อันดับ 2', heightClass: 'min-h-[250px] md:min-h-[290px]' },
    { idx: 0, rank: 1, label: 'ชนะเลิศ', shortLabel: 'อันดับ 1', heightClass: 'min-h-[295px] md:min-h-[350px]' },
    { idx: 2, rank: 3, label: 'รองชนะเลิศอันดับ 2', shortLabel: 'อันดับ 3', heightClass: 'min-h-[225px] md:min-h-[260px]' },
  ];

  const lowerRows = scoreRows.slice(3);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-gradient-to-b from-[#050d28] via-[#0c1f56] to-[#061133] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="โหมดเฉลยผลขึ้นจอใหญ่"
    >
      <style>{`
        @keyframes swscConfettiFall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 0.95; }
          100% { transform: translateY(105vh) rotate(540deg); opacity: 0; }
        }
        @keyframes swscPodiumPop {
          0% { opacity: 0; transform: translateY(36px) scale(0.92); }
          65% { opacity: 1; transform: translateY(-6px) scale(1.02); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes swscGoldGlow {
          0%, 100% { box-shadow: 0 0 28px rgba(251, 191, 36, 0.35), 0 0 64px rgba(251, 191, 36, 0.14); }
          50% { box-shadow: 0 0 44px rgba(251, 191, 36, 0.65), 0 0 96px rgba(251, 191, 36, 0.28); }
        }
        .swsc-podium-pop {
          animation: swscPodiumPop 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .swsc-gold-glow {
          animation: swscGoldGlow 2.4s ease-in-out infinite;
        }
      `}</style>

      {/* Subtle Royal Diamond Pattern */}
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(251,191,36,0.22) 0%, transparent 45%), radial-gradient(circle at 80% 15%, rgba(59,130,246,0.28) 0%, transparent 45%)',
        }}
      />

      {/* Celebratory Confetti when Champion is revealed */}
      {championRevealed && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
          {CONFETTI_PIECES.map((piece) => (
            <span
              key={piece.id}
              style={{
                position: 'absolute',
                top: '-24px',
                left: piece.left,
                width: `${piece.size}px`,
                height: `${piece.size * 0.55}px`,
                backgroundColor: piece.color,
                borderRadius: '2px',
                transform: `rotate(${piece.rotation}deg)`,
                animation: `swscConfettiFall ${piece.duration} linear ${piece.delay} infinite`,
              }}
            />
          ))}
        </div>
      )}

      {/* Top Control Header */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/25 bg-[#071338]/85 px-4 py-3 backdrop-blur-md sm:px-8 sm:py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#0a163d] shadow-lg shadow-amber-400/30">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-amber-300 uppercase">
              SWSC69 MISSION • BIG-SCREEN REVEAL
            </p>
            <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-2xl">
              ประกาศผลคะแนนรวมทุกกลุ่ม
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRevealNext}
            disabled={allRevealed}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-4 py-2.5 text-sm font-extrabold text-[#0a153a] shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:px-5 sm:text-base"
          >
            <Sparkles className="h-4 w-4" />
            {allRevealed
              ? 'เปิดครบทุกอันดับแล้ว'
              : `เปิดอันดับถัดไป (อันดับที่ ${nextRankToReveal})`}
            {!allRevealed && <ChevronRight className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleRevealAll}
            disabled={allRevealed}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/40 bg-white/10 px-3.5 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Eye className="h-4 w-4" />
            เปิดทั้งหมด
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={revealedCount === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-300/30 bg-white/5 px-3.5 py-2.5 text-sm font-bold text-blue-100 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" />
            รีเซ็ตการเฉลย
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm font-bold text-white transition hover:bg-red-500/80 hover:border-red-400"
          >
            <X className="h-4 w-4" />
            ออก
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="relative z-20 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-4 py-6 sm:px-8 sm:py-8">
        {/* Top 3 Podium */}
        <section aria-label="โพเดียม 3 อันดับแรก" className="grid grid-cols-1 items-end gap-4 md:grid-cols-3 md:gap-6">
          {podiumSlots.map((slot) => {
            const row = scoreRows[slot.idx];
            if (!row) return null;
            const shown = isRevealed(slot.idx);
            const isJustRevealed = lastRevealedIdx === slot.idx;
            const isFirst = slot.rank === 1;
            const isSecond = slot.rank === 2;

            const pillarTheme = isFirst
              ? 'border-amber-300/80 bg-gradient-to-b from-amber-400/25 via-[#162f78]/95 to-[#0b1b4a] swsc-gold-glow'
              : isSecond
                ? 'border-slate-300/60 bg-gradient-to-b from-slate-200/20 via-[#132968]/95 to-[#0a1842]'
                : 'border-orange-400/60 bg-gradient-to-b from-orange-500/20 via-[#132968]/95 to-[#0a1842]';

            const medalBg = isFirst
              ? 'from-yellow-200 via-amber-400 to-amber-600 text-[#1d1200]'
              : isSecond
                ? 'from-slate-100 via-slate-300 to-slate-500 text-slate-900'
                : 'from-amber-500 via-orange-500 to-amber-800 text-white';

            return (
              <div
                key={slot.rank}
                className={`relative flex flex-col justify-between rounded-3xl border-2 p-5 sm:p-6 transition-all duration-500 ${slot.heightClass} ${
                  shown
                    ? `${pillarTheme} ${isJustRevealed ? 'swsc-podium-pop' : ''}`
                    : 'border-blue-400/25 bg-[#0c1d4f]/70 border-dashed'
                } ${isFirst ? 'order-1 md:order-2' : isSecond ? 'order-2 md:order-1' : 'order-3'}`}
              >
                {/* Rank Header */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold tracking-wide uppercase ${
                      shown
                        ? isFirst
                          ? 'bg-amber-400 text-[#1a1000]'
                          : isSecond
                            ? 'bg-slate-200 text-slate-900'
                            : 'bg-orange-400 text-[#231000]'
                        : 'bg-white/10 text-blue-200'
                    }`}
                  >
                    {isFirst ? <Crown className="h-3.5 w-3.5" /> : <Medal className="h-3.5 w-3.5" />}
                    {slot.label}
                  </span>

                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br text-lg font-black shadow-md ${
                      shown ? medalBg : 'from-blue-900 to-blue-950 text-blue-300/60'
                    }`}
                  >
                    #{slot.rank}
                  </span>
                </div>

                {shown ? (
                  <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
                    <div className="text-center">
                      <div className="mx-auto mb-3 flex items-center justify-center gap-2.5">
                        <span
                          className="h-5 w-5 rounded-full ring-4 ring-white/25"
                          style={{ backgroundColor: row.group.color || '#2563eb' }}
                        />
                        <h3 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                          {row.group.name}
                        </h3>
                      </div>

                      <div
                        className={`text-5xl font-black tracking-tight tabular-nums sm:text-6xl ${
                          isFirst ? 'text-amber-300 drop-shadow-[0_2px_16px_rgba(251,191,36,0.5)]' : 'text-white'
                        }`}
                      >
                        {formatPoints(row.totalPoints)}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-blue-200">คะแนนรวมสุทธิ</p>
                    </div>

                    {/* Category Breakdown */}
                    <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/15 bg-black/25 p-3 text-center">
                      <div>
                        <p className="text-[11px] font-medium text-blue-200">ภารกิจเสริม</p>
                        <p className="mt-0.5 text-sm font-extrabold text-white tabular-nums">
                          {formatPoints(row.bonusPoints)}
                        </p>
                        <p className="text-[11px] text-amber-300/90">{row.bonusCount}/30</p>
                      </div>
                      <div className="border-x border-white/10">
                        <p className="text-[11px] font-medium text-blue-200">ตามหาพี่</p>
                        <p className="mt-0.5 text-sm font-extrabold text-white tabular-nums">
                          {formatPoints(row.seniorPoints)}
                        </p>
                        <p className="text-[11px] text-amber-300/90">{row.seniorCount}/3</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-blue-200">ภารกิจพิเศษ</p>
                        <p className="mt-0.5 text-sm font-extrabold text-white tabular-nums">
                          {formatSignedPoints(row.specialPoints)}
                        </p>
                        <p className="text-[11px] text-amber-300/90">{row.specialCount} รายการ</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-400/40 bg-amber-400/10 text-4xl font-black text-amber-300/90">
                      ?
                    </div>
                    <p className="mt-4 text-base font-bold text-blue-200/80">
                      รอเฉลย{slot.shortLabel}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Ranks 4 & 5 */}
        {lowerRows.length > 0 && (
          <section aria-label="อันดับที่ 4 และ 5" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {lowerRows.map((row, offset) => {
              const idx = offset + 3;
              const rank = idx + 1;
              const shown = isRevealed(idx);
              const isJustRevealed = lastRevealedIdx === idx;

              return (
                <div
                  key={row.group.id}
                  className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 transition-all duration-500 ${
                    shown
                      ? `border-blue-300/35 bg-[#102563]/90 shadow-lg ${isJustRevealed ? 'swsc-podium-pop ring-2 ring-amber-400/80' : ''}`
                      : 'border-dashed border-blue-400/25 bg-[#0b1b4a]/60'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#07143a] text-xl font-black text-amber-300 ring-1 ring-amber-400/30">
                      #{rank}
                    </div>
                    {shown ? (
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-full ring-2 ring-white/30"
                            style={{ backgroundColor: row.group.color || '#2563eb' }}
                          />
                          <h4 className="text-xl font-extrabold text-white">{row.group.name}</h4>
                        </div>
                        <p className="mt-1 text-xs font-medium text-blue-200 sm:text-sm">
                          ภารกิจเสริม {row.bonusCount}/30 ({formatPoints(row.bonusPoints)}) • ตามหาพี่{' '}
                          {row.seniorCount}/3 ({formatPoints(row.seniorPoints)}) • พิเศษ{' '}
                          {formatSignedPoints(row.specialPoints)}
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-lg font-bold text-blue-200/75">อันดับที่ {rank}</p>
                        <p className="text-xs text-blue-300/60">กด “เปิดอันดับถัดไป” เพื่อเฉลย</p>
                      </div>
                    )}
                  </div>

                  <div className="text-right">
                    {shown ? (
                      <>
                        <div className="text-3xl font-black text-amber-300 tabular-nums">
                          {formatPoints(row.totalPoints)}
                        </div>
                        <div className="text-xs font-semibold text-blue-200">คะแนน</div>
                      </>
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10 text-xl font-black text-amber-300">
                        ?
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Stage Hint Footer */}
        <p className="text-center text-xs text-blue-200/60">
          เคล็ดลับสำหรับควบคุมบนเวที: กดปุ่ม <span className="font-bold text-amber-300">Space</span> หรือ{' '}
          <span className="font-bold text-amber-300">ลูกศรขวา</span> เพื่อเปิดอันดับถัดไป • กด{' '}
          <span className="font-bold text-amber-300">ESC</span> เพื่อออกจากโหมดจอใหญ่
        </p>
      </main>
    </div>
  );
}

export default function LeaderboardView({
  scoreRows = [],
  settings = {},
  isAdmin = false,
  currentGroupId = null,
  onToggleHideScores,
}) {
  const [revealOpen, setRevealOpen] = useState(false);
  const [togglingHide, setTogglingHide] = useState(false);

  const isHiddenForUser = Boolean(settings?.hide_scores) && !isAdmin;

  const leaderScore = useMemo(() => {
    if (!scoreRows.length) return 1;
    return Math.max(...scoreRows.map((row) => Math.max(0, Number(row.totalPoints) || 0)), 1);
  }, [scoreRows]);

  const currentGroupRow = useMemo(() => {
    if (currentGroupId == null) return null;
    return scoreRows.find((row) => Number(row.group?.id) === Number(currentGroupId)) || null;
  }, [scoreRows, currentGroupId]);

  const totalCompletedMissions = useMemo(() => {
    return scoreRows.reduce((sum, r) => sum + (r.bonusCount || 0) + (r.seniorCount || 0), 0);
  }, [scoreRows]);

  const handleQuickToggleHide = async () => {
    if (!onToggleHideScores || togglingHide) return;
    setTogglingHide(true);
    try {
      await onToggleHideScores();
    } finally {
      setTogglingHide(false);
    }
  };

  // Mystery Card when scores are hidden for non-admin house leaders
  if (isHiddenForUser) {
    return (
      <section className="mx-auto max-w-3xl">
        <div className="relative overflow-hidden rounded-3xl border-2 border-amber-400/50 bg-gradient-to-br from-[#08153b] via-[#132b72] to-[#0a1945] p-6 text-center text-white shadow-2xl sm:p-10">
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 15% 20%, rgba(251,191,36,0.35) 0%, transparent 45%), radial-gradient(circle at 85% 80%, rgba(56,189,248,0.28) 0%, transparent 45%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-[#0c1a47] shadow-xl shadow-amber-400/30 ring-4 ring-amber-300/25">
              <EyeOff className="h-10 w-10" />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/15 px-4 py-1 text-xs font-extrabold tracking-wider text-amber-300 uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              SWSC69 MYSTERY SCOREBOARD
            </span>

            <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              ซ่อนคะแนนระหว่างกิจกรรม — รอเฉลยผลพร้อมกัน!
            </h2>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
              สตาฟกลางได้เปิดโหมดซ่อนคะแนนเพื่อเพิ่มความตื่นเต้น ทุกคนยังคงสามารถติ๊กภารกิจและสะสมคะแนนได้ตามปกติ
              แล้วมาลุ้นผลอันดับพร้อมกันบนจอใหญ่ช่วงเฉลยผล!
            </p>

            {currentGroupRow && (
              <div className="mt-6 w-full max-w-md rounded-2xl border border-amber-300/35 bg-white/10 p-4 backdrop-blur-sm">
                <div className="flex items-center justify-center gap-2">
                  <span
                    className="h-3.5 w-3.5 rounded-full ring-2 ring-white/50"
                    style={{ backgroundColor: currentGroupRow.group.color || '#2563eb' }}
                  />
                  <span className="text-sm font-extrabold text-amber-200">
                    สถานะกลุ่มของคุณ: {currentGroupRow.group.name}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 px-2 py-2">
                    <div className="text-blue-200">ภารกิจเสริม</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.bonusCount}/30
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/25 px-2 py-2">
                    <div className="text-blue-200">ตามหาพี่</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.seniorCount}/3
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/25 px-2 py-2">
                    <div className="text-blue-200">ภารกิจพิเศษ</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.specialCount} รายการ
                    </div>
                  </div>
                </div>
                <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-blue-200">
                  <Lock className="h-3.5 w-3.5 text-amber-300" />
                  ระบบบันทึกคะแนนของคุณแบบเรียลไทม์เรียบร้อยแล้ว
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {/* Royal Blue & Gold Header Card */}
      <div className="relative overflow-hidden rounded-3xl border-t-4 border-amber-400 bg-gradient-to-br from-[#091740] via-[#132c73] to-[#0c1d52] p-5 text-white shadow-xl sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#0c1842] shadow-lg shadow-amber-500/30">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  ตารางคะแนนรวมทุกกลุ่ม
                </h2>
                {isAdmin && settings?.hide_scores && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                    <EyeOff className="h-3.5 w-3.5" />
                    กำลังซ่อนจากพี่บ้าน
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-blue-100/85 sm:text-sm">
                อัปเดตคะแนนแบบเรียลไทม์ • รวมภารกิจเสริม (30 ข้อ), ตามหาพี่ (3 คน) และภารกิจพิเศษ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && typeof onToggleHideScores === 'function' && (
              <button
                type="button"
                onClick={handleQuickToggleHide}
                disabled={togglingHide}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition sm:text-sm ${
                  settings?.hide_scores
                    ? 'border-amber-300/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {settings?.hide_scores ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {togglingHide
                  ? 'กำลังบันทึก...'
                  : settings?.hide_scores
                    ? 'ซ่อนคะแนนอยู่ (กดเพื่อเปิด)'
                    : 'แสดงคะแนนอยู่ (กดเพื่อซ่อน)'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setRevealOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-4 py-2.5 text-sm font-extrabold text-[#0b163c] shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98]"
            >
              <Tv className="h-4 w-4" />
              โหมดเฉลยผลขึ้นจอใหญ่
            </button>
          </div>
        </div>

        {/* Mini Stats Row */}
        <div className="relative z-10 mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-2xl border border-white/10 bg-white/10 px-3 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-200">
              <Users className="h-3.5 w-3.5 text-amber-300" />
              จำนวนกลุ่ม
            </div>
            <div className="mt-1 text-lg font-extrabold text-white sm:text-xl">
              {scoreRows.length} กลุ่ม
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 px-3 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-200">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              คะแนนนำสูงสุด
            </div>
            <div className="mt-1 text-lg font-extrabold text-amber-300 tabular-nums sm:text-xl">
              {scoreRows.length ? formatPoints(scoreRows[0].totalPoints) : 0}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 px-3 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-300" />
              ภารกิจสำเร็จรวม
            </div>
            <div className="mt-1 text-lg font-extrabold text-white tabular-nums sm:text-xl">
              {totalCompletedMissions}
            </div>
          </div>
        </div>
      </div>

      {/* Ranked Leaderboard Cards */}
      {scoreRows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-500 shadow-sm">
          ยังไม่มีข้อมูลกลุ่มในระบบ
        </div>
      ) : (
        <div className="space-y-3.5">
          {scoreRows.map((row, index) => {
            const rank = index + 1;
            const isCurrentGroup =
              currentGroupId != null && Number(row.group?.id) === Number(currentGroupId);
            const barPercent =
              row.totalPoints > 0
                ? Math.max(4, Math.min(100, Math.round((row.totalPoints / leaderScore) * 100)))
                : 0;
            const groupColor = row.group?.color || '#2563eb';

            return (
              <article
                key={row.group?.id ?? index}
                className={`relative overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition hover:shadow-md sm:p-5 ${
                  rank === 1
                    ? 'border-amber-400/90 ring-2 ring-amber-300/40'
                    : isCurrentGroup
                      ? 'border-blue-500/80 ring-2 ring-blue-200'
                      : 'border-slate-200/90'
                }`}
              >
                {/* Left Accent Stripe */}
                <div
                  className="absolute inset-y-0 left-0 w-1.5"
                  style={{ backgroundColor: groupColor }}
                  aria-hidden="true"
                />

                <div className="pl-2">
                  {/* Top Row: Rank + Group Name + Total Points */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <RankBadge rank={rank} />

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-full ring-2 ring-slate-200"
                            style={{ backgroundColor: groupColor }}
                          />
                          <h3 className="text-base font-extrabold text-[#0c1b47] sm:text-lg">
                            {row.group?.name || `กลุ่ม ${rank}`}
                          </h3>
                          {rank === 1 && row.totalPoints > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                              <Sparkles className="h-3 w-3" />
                              ผู้นำคะแนน
                            </span>
                          )}
                          {isCurrentGroup && (
                            <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-800">
                              กลุ่มของคุณ
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-slate-500">
                          อันดับที่ {rank} จาก {scoreRows.length} กลุ่ม
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <div
                        className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                          rank === 1 ? 'text-amber-600' : 'text-[#0d2159]'
                        }`}
                      >
                        {formatPoints(row.totalPoints)}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">คะแนนรวม</div>
                    </div>
                  </div>

                  {/* Horizontal Score Bar Relative to Leader */}
                  <div className="mt-3.5">
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/70">
                      <div
                        className="h-full rounded-full transition-all duration-700 ease-out"
                        style={{
                          width: `${barPercent}%`,
                          background:
                            rank === 1
                              ? `linear-gradient(90deg, ${groupColor}, #f59e0b)`
                              : groupColor,
                        }}
                      />
                    </div>
                  </div>

                  {/* Category Breakdown */}
                  <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Layers className="h-3.5 w-3.5 text-blue-700" />
                        ภารกิจเสริม
                      </span>
                      <span className="text-xs font-extrabold text-[#0c1b47] tabular-nums">
                        {row.bonusCount}/30{' '}
                        <span className="font-bold text-blue-700">
                          (+{formatPoints(row.bonusPoints)})
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Users className="h-3.5 w-3.5 text-amber-600" />
                        ตามหาพี่
                      </span>
                      <span className="text-xs font-extrabold text-[#0c1b47] tabular-nums">
                        {row.seniorCount}/3{' '}
                        <span className="font-bold text-amber-700">
                          (+{formatPoints(row.seniorPoints)})
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Star className="h-3.5 w-3.5 text-indigo-600" />
                        ภารกิจพิเศษ
                      </span>
                      <span className="text-xs font-extrabold text-[#0c1b47] tabular-nums">
                        {row.specialCount} รายการ{' '}
                        <span
                          className={`font-bold ${
                            (row.specialPoints || 0) < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          ({formatSignedPoints(row.specialPoints)})
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Screen Big-Screen Reveal Mode Overlay */}
      {revealOpen && (
        <BigScreenRevealOverlay
          scoreRows={scoreRows}
          onClose={() => setRevealOpen(false)}
        />
      )}
    </section>
  );
}
