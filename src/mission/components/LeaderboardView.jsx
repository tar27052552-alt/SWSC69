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
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-yellow-300 via-amber-400 to-amber-600 text-[#1b1200] shadow-lg shadow-amber-500/30 ring-2 ring-amber-200/80 sm:h-11 sm:w-11">
        <Crown className="h-5 w-5 stroke-[2.4] sm:h-6 sm:w-6" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 via-slate-300 to-slate-500 text-slate-900 shadow-md ring-2 ring-slate-200/80 sm:h-11 sm:w-11">
        <Medal className="h-5 w-5 stroke-[2.3]" />
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 via-orange-600 to-amber-800 text-amber-50 shadow-md ring-2 ring-orange-300/60 sm:h-11 sm:w-11">
        <Award className="h-5 w-5 stroke-[2.3]" />
      </div>
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0f2461] text-sm font-extrabold text-amber-300 ring-1 ring-blue-400/30 sm:h-11 sm:w-11 sm:text-base">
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
    {
      idx: 1,
      rank: 2,
      label: 'รองชนะเลิศอันดับ 1',
      shortLabel: 'อันดับ 2',
      heightClass: 'min-h-[210px] md:min-h-[290px]',
    },
    {
      idx: 0,
      rank: 1,
      label: 'ชนะเลิศ',
      shortLabel: 'อันดับ 1',
      heightClass: 'min-h-[245px] md:min-h-[350px]',
    },
    {
      idx: 2,
      rank: 3,
      label: 'รองชนะเลิศอันดับ 2',
      shortLabel: 'อันดับ 3',
      heightClass: 'min-h-[200px] md:min-h-[260px]',
    },
  ];

  const lowerRows = scoreRows.slice(3);

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-gradient-to-b from-[#050d28] via-[#0c1f56] to-[#061133] text-white"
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
      <header
        className="sticky top-0 z-30 flex items-center justify-between gap-2.5 border-b border-amber-400/25 bg-[#071338]/92 px-3.5 py-3 backdrop-blur-md sm:px-8 sm:py-4"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#0a163d] shadow-lg shadow-amber-400/30 sm:h-11 sm:w-11">
            <Trophy className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[10px] font-bold tracking-[0.16em] text-amber-300 uppercase sm:text-xs">
              SWSC69 MISSION • BIG-SCREEN
            </p>
            <h2 className="truncate text-base font-extrabold tracking-tight text-white sm:text-2xl">
              ประกาศผลคะแนนรวมทุกกลุ่ม
            </h2>
          </div>
        </div>

        {/* Desktop Controls */}
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <button
            type="button"
            onClick={handleRevealNext}
            disabled={allRevealed}
            className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-5 py-2.5 text-base font-extrabold text-[#0a153a] shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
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
            className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-amber-300/40 bg-white/10 px-3.5 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Eye className="h-4 w-4" />
            เปิดทั้งหมด
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={revealedCount === 0}
            className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-blue-300/30 bg-white/5 px-3.5 py-2.5 text-sm font-bold text-blue-100 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" />
            รีเซ็ตการเฉลย
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm font-bold text-white transition hover:border-red-400 hover:bg-red-500/80"
          >
            <X className="h-4 w-4" />
            ออก
          </button>
        </div>

        {/* Mobile Close Button in Header */}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[42px] shrink-0 cursor-pointer touch-manipulation items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white transition active:scale-95 md:hidden"
        >
          <X className="h-4 w-4" />
          ออก
        </button>
      </header>

      {/* Main Stage */}
      <main className="relative z-20 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-4 px-3.5 py-4 sm:gap-6 sm:px-8 sm:py-8">
        {/* Top 3 Podium */}
        <section
          aria-label="โพเดียม 3 อันดับแรก"
          className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-3 md:gap-6"
        >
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
                className={`relative flex flex-col justify-between rounded-3xl border-2 p-4 transition-all duration-500 sm:p-6 ${slot.heightClass} ${
                  shown
                    ? `${pillarTheme} ${isJustRevealed ? 'swsc-podium-pop' : ''}`
                    : 'border-dashed border-blue-400/25 bg-[#0c1d4f]/70'
                } ${isFirst ? 'order-1 md:order-2' : isSecond ? 'order-2 md:order-1' : 'order-3'}`}
              >
                {/* Rank Header */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide uppercase ${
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
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-base font-black shadow-md sm:h-10 sm:w-10 sm:text-lg ${
                      shown ? medalBg : 'from-blue-900 to-blue-950 text-blue-300/60'
                    }`}
                  >
                    #{slot.rank}
                  </span>
                </div>

                {shown ? (
                  <div className="mt-3 flex flex-1 flex-col justify-between gap-3.5 sm:mt-4 sm:gap-4">
                    <div className="text-center">
                      <div className="mx-auto mb-2 flex items-center justify-center gap-2 sm:mb-3 sm:gap-2.5">
                        <span
                          className="h-4 w-4 shrink-0 rounded-full ring-4 ring-white/25 sm:h-5 sm:w-5"
                          style={{ backgroundColor: row.group.color || '#2563eb' }}
                        />
                        <h3 className="break-words text-xl font-black tracking-tight text-white sm:text-3xl">
                          {row.group.name}
                        </h3>
                      </div>

                      <div
                        className={`text-4xl font-black tracking-tight tabular-nums sm:text-6xl ${
                          isFirst
                            ? 'text-amber-300 drop-shadow-[0_2px_16px_rgba(251,191,36,0.5)]'
                            : 'text-white'
                        }`}
                      >
                        {formatPoints(row.totalPoints)}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-blue-200 sm:text-sm">
                        คะแนนรวมสุทธิ
                      </p>
                    </div>

                    {/* Category Breakdown */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/15 bg-black/25 p-2.5 text-center sm:gap-2 sm:p-3">
                      <div className="min-w-0">
                        <p className="truncate text-[10px] font-medium text-blue-200 sm:text-[11px]">
                          ภารกิจเสริม
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold text-white tabular-nums sm:text-sm">
                          {formatPoints(row.bonusPoints)}
                        </p>
                        <p className="text-[10px] text-amber-300/90 sm:text-[11px]">
                          {row.bonusCount}/30
                        </p>
                      </div>
                      <div className="min-w-0 border-x border-white/10 px-1">
                        <p className="truncate text-[10px] font-medium text-blue-200 sm:text-[11px]">
                          ตามหาพี่
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold text-white tabular-nums sm:text-sm">
                          {formatPoints(row.seniorPoints)}
                        </p>
                        <p className="text-[10px] text-amber-300/90 sm:text-[11px]">
                          {row.seniorCount}/3
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[10px] font-medium text-blue-200 sm:text-[11px]">
                          ภารกิจพิเศษ
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold text-white tabular-nums sm:text-sm">
                          {formatSignedPoints(row.specialPoints)}
                        </p>
                        <p className="text-[10px] text-amber-300/90 sm:text-[11px]">
                          {row.specialCount} รายการ
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="my-auto flex flex-col items-center justify-center py-6 text-center sm:py-8">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-400/40 bg-amber-400/10 text-3xl font-black text-amber-300/90 sm:h-20 sm:w-20 sm:text-4xl">
                      ?
                    </div>
                    <p className="mt-3 text-sm font-bold text-blue-200/80 sm:mt-4 sm:text-base">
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
          <section aria-label="อันดับที่ 4 และ 5" className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
            {lowerRows.map((row, offset) => {
              const idx = offset + 3;
              const rank = idx + 1;
              const shown = isRevealed(idx);
              const isJustRevealed = lastRevealedIdx === idx;

              return (
                <div
                  key={row.group.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition-all duration-500 sm:gap-4 sm:px-5 sm:py-4 ${
                    shown
                      ? `border-blue-300/35 bg-[#102563]/90 shadow-lg ${isJustRevealed ? 'swsc-podium-pop ring-2 ring-amber-400/80' : ''}`
                      : 'border-dashed border-blue-400/25 bg-[#0b1b4a]/60'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#07143a] text-base font-black text-amber-300 ring-1 ring-amber-400/30 sm:h-12 sm:w-12 sm:text-xl">
                      #{rank}
                    </div>
                    {shown ? (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/30 sm:h-3.5 sm:w-3.5"
                            style={{ backgroundColor: row.group.color || '#2563eb' }}
                          />
                          <h4 className="truncate text-base font-extrabold text-white sm:text-xl">
                            {row.group.name}
                          </h4>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug font-medium text-blue-200 sm:text-sm">
                          เสริม {row.bonusCount}/30 ({formatPoints(row.bonusPoints)}) • พี่{' '}
                          {row.seniorCount}/3 ({formatPoints(row.seniorPoints)}) • พิเศษ{' '}
                          {formatSignedPoints(row.specialPoints)}
                        </p>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <p className="text-base font-bold text-blue-200/75 sm:text-lg">
                          อันดับที่ {rank}
                        </p>
                        <p className="text-xs text-blue-300/60">กด “เปิดอันดับถัดไป” เพื่อเฉลย</p>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 text-right">
                    {shown ? (
                      <>
                        <div className="text-2xl font-black text-amber-300 tabular-nums sm:text-3xl">
                          {formatPoints(row.totalPoints)}
                        </div>
                        <div className="text-[11px] font-semibold text-blue-200 sm:text-xs">
                          คะแนน
                        </div>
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

        {/* Stage Hint Footer (Desktop) */}
        <p className="hidden text-center text-xs text-blue-200/60 md:block">
          เคล็ดลับสำหรับควบคุมบนเวที: กดปุ่ม <span className="font-bold text-amber-300">Space</span> หรือ{' '}
          <span className="font-bold text-amber-300">ลูกศรขวา</span> เพื่อเปิดอันดับถัดไป • กด{' '}
          <span className="font-bold text-amber-300">ESC</span> เพื่อออกจากโหมดจอใหญ่
        </p>
      </main>

      {/* Thumb-friendly Sticky Bottom Controls for Mobile/Tablet */}
      <footer
        className="sticky bottom-0 z-30 border-t border-amber-400/25 bg-[#071338]/95 px-3.5 pt-3 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto flex max-w-lg flex-col gap-2">
          <button
            type="button"
            onClick={handleRevealNext}
            disabled={allRevealed}
            className="inline-flex min-h-[48px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-4 py-3 text-base font-extrabold text-[#0a153a] shadow-lg shadow-amber-500/30 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sparkles className="h-5 w-5 shrink-0" />
            {allRevealed
              ? 'เปิดครบทุกอันดับแล้ว'
              : `เปิดอันดับถัดไป (อันดับที่ ${nextRankToReveal})`}
            {!allRevealed && <ChevronRight className="h-5 w-5 shrink-0" />}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleRevealAll}
              disabled={allRevealed}
              className="inline-flex min-h-[42px] cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-white/10 px-3 py-2 text-xs font-bold text-amber-200 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Eye className="h-4 w-4" />
              เปิดทั้งหมด
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={revealedCount === 0}
              className="inline-flex min-h-[42px] cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-blue-300/30 bg-white/5 px-3 py-2 text-xs font-bold text-blue-100 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              รีเซ็ตการเฉลย
            </button>
          </div>
        </div>
      </footer>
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
      <section className="mx-auto max-w-3xl overflow-x-hidden">
        <div className="relative overflow-hidden rounded-3xl border-2 border-amber-400/50 bg-gradient-to-br from-[#08153b] via-[#132b72] to-[#0a1945] p-5 text-center text-white shadow-2xl sm:p-10">
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 15% 20%, rgba(251,191,36,0.35) 0%, transparent 45%), radial-gradient(circle at 85% 80%, rgba(56,189,248,0.28) 0%, transparent 45%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-[#0c1a47] shadow-xl shadow-amber-400/30 ring-4 ring-amber-300/25 sm:mb-5 sm:h-20 sm:w-20">
              <EyeOff className="h-8 w-8 sm:h-10 sm:w-10" />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/15 px-3.5 py-1 text-[11px] font-extrabold tracking-wider text-amber-300 uppercase sm:px-4 sm:text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              SWSC69 MYSTERY SCOREBOARD
            </span>

            <h2 className="mt-3.5 text-xl leading-snug font-extrabold tracking-tight text-white sm:mt-4 sm:text-3xl">
              ซ่อนคะแนนระหว่างกิจกรรม — รอเฉลยผลพร้อมกัน!
            </h2>

            <p className="mt-2.5 max-w-xl text-xs leading-relaxed text-blue-100/90 sm:mt-3 sm:text-base">
              สตาฟกลางได้เปิดโหมดซ่อนคะแนนเพื่อเพิ่มความตื่นเต้น ทุกคนยังคงสามารถติ๊กภารกิจและสะสมคะแนนได้ตามปกติ
              แล้วมาลุ้นผลอันดับพร้อมกันบนจอใหญ่ช่วงเฉลยผล!
            </p>

            {currentGroupRow && (
              <div className="mt-5 w-full max-w-md rounded-2xl border border-amber-300/35 bg-white/10 p-3.5 backdrop-blur-sm sm:mt-6 sm:p-4">
                <div className="flex items-center justify-center gap-2">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white/50"
                    style={{ backgroundColor: currentGroupRow.group.color || '#2563eb' }}
                  />
                  <span className="truncate text-sm font-extrabold text-amber-200">
                    สถานะกลุ่มของคุณ: {currentGroupRow.group.name}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
                  <div className="min-w-0 rounded-xl bg-black/25 px-1.5 py-2 sm:px-2">
                    <div className="truncate text-blue-200">ภารกิจเสริม</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.bonusCount}/30
                    </div>
                  </div>
                  <div className="min-w-0 rounded-xl bg-black/25 px-1.5 py-2 sm:px-2">
                    <div className="truncate text-blue-200">ตามหาพี่</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.seniorCount}/3
                    </div>
                  </div>
                  <div className="min-w-0 rounded-xl bg-black/25 px-1.5 py-2 sm:px-2">
                    <div className="truncate text-blue-200">ภารกิจพิเศษ</div>
                    <div className="mt-0.5 text-sm font-extrabold text-white">
                      {currentGroupRow.specialCount} รายการ
                    </div>
                  </div>
                </div>
                <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-blue-200 sm:text-xs">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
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
    <section className="space-y-4 overflow-x-hidden sm:space-y-5">
      {/* Royal Blue & Gold Header Card */}
      <div className="relative overflow-hidden rounded-3xl border-t-4 border-amber-400 bg-gradient-to-br from-[#091740] via-[#132c73] to-[#0c1d52] p-4 text-white shadow-xl sm:p-6">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#0c1842] shadow-lg shadow-amber-500/30 sm:h-12 sm:w-12">
              <Trophy className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-2xl">
                  ตารางคะแนนรวมทุกกลุ่ม
                </h2>
                {isAdmin && settings?.hide_scores && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 sm:text-xs">
                    <EyeOff className="h-3.5 w-3.5 shrink-0" />
                    กำลังซ่อนจากพี่บ้าน
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-blue-100/85 sm:text-sm">
                อัปเดตคะแนนแบบเรียลไทม์ • รวมภารกิจเสริม (30 ข้อ), ตามหาพี่ (3 คน) และภารกิจพิเศษ
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            {isAdmin && typeof onToggleHideScores === 'function' && (
              <button
                type="button"
                onClick={handleQuickToggleHide}
                disabled={togglingHide}
                className={`inline-flex min-h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition active:scale-[0.99] sm:w-auto sm:text-sm ${
                  settings?.hide_scores
                    ? 'border-amber-300/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {settings?.hide_scores ? (
                  <EyeOff className="h-4 w-4 shrink-0" />
                ) : (
                  <Eye className="h-4 w-4 shrink-0" />
                )}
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
              className="inline-flex min-h-[44px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-4 py-2.5 text-sm font-extrabold text-[#0b163c] shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98] sm:w-auto"
            >
              <Tv className="h-4 w-4 shrink-0" />
              โหมดเฉลยผลขึ้นจอใหญ่
            </button>
          </div>
        </div>

        {/* Mini Stats Row */}
        <div className="relative z-10 mt-4 grid grid-cols-3 gap-2 sm:mt-5 sm:gap-3">
          <div className="min-w-0 rounded-2xl border border-white/10 bg-white/10 px-2.5 py-2 backdrop-blur-sm sm:px-3 sm:py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-200 sm:gap-1.5 sm:text-[11px]">
              <Users className="h-3 w-3 shrink-0 text-amber-300 sm:h-3.5 sm:w-3.5" />
              <span className="truncate">จำนวนกลุ่ม</span>
            </div>
            <div className="mt-1 truncate text-base font-extrabold text-white sm:text-xl">
              {scoreRows.length} กลุ่ม
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-white/10 px-2.5 py-2 backdrop-blur-sm sm:px-3 sm:py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-200 sm:gap-1.5 sm:text-[11px]">
              <Crown className="h-3 w-3 shrink-0 text-amber-300 sm:h-3.5 sm:w-3.5" />
              <span className="truncate">คะแนนสูงสุด</span>
            </div>
            <div className="mt-1 truncate text-base font-extrabold text-amber-300 tabular-nums sm:text-xl">
              {scoreRows.length ? formatPoints(scoreRows[0].totalPoints) : 0}
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-white/10 bg-white/10 px-2.5 py-2 backdrop-blur-sm sm:px-3 sm:py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-200 sm:gap-1.5 sm:text-[11px]">
              <CheckCircle2 className="h-3 w-3 shrink-0 text-amber-300 sm:h-3.5 sm:w-3.5" />
              <span className="truncate">ภารกิจรวม</span>
            </div>
            <div className="mt-1 truncate text-base font-extrabold text-white tabular-nums sm:text-xl">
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
        <div className="space-y-3 sm:space-y-3.5">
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
                className={`relative overflow-hidden rounded-2xl border bg-white p-3.5 shadow-sm transition hover:shadow-md sm:p-5 ${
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
                  <div className="flex items-start justify-between gap-2.5 sm:items-center sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                      <RankBadge rank={rank} />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-slate-200 sm:h-3.5 sm:w-3.5"
                            style={{ backgroundColor: groupColor }}
                          />
                          <h3 className="truncate text-base font-extrabold text-[#0c1b47] sm:text-lg">
                            {row.group?.name || `กลุ่ม ${rank}`}
                          </h3>
                          {rank === 1 && row.totalPoints > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 sm:px-2.5 sm:text-[11px]">
                              <Sparkles className="h-3 w-3" />
                              ผู้นำคะแนน
                            </span>
                          )}
                          {isCurrentGroup && (
                            <span className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800 sm:px-2.5 sm:text-[11px]">
                              กลุ่มของคุณ
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500 sm:text-xs">
                          อันดับที่ {rank} จาก {scoreRows.length} กลุ่ม
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                          rank === 1 ? 'text-amber-600' : 'text-[#0d2159]'
                        }`}
                      >
                        {formatPoints(row.totalPoints)}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 sm:text-[11px]">
                        คะแนนรวม
                      </div>
                    </div>
                  </div>

                  {/* Horizontal Score Bar Relative to Leader */}
                  <div className="mt-3 sm:mt-3.5">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/70 sm:h-3">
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
                  <div className="mt-3 grid grid-cols-1 gap-1.5 sm:mt-3.5 sm:grid-cols-3 sm:gap-2">
                    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Layers className="h-3.5 w-3.5 text-blue-700" />
                        ภารกิจเสริม
                      </span>
                      <span className="truncate text-xs font-extrabold text-[#0c1b47] tabular-nums">
                        {row.bonusCount}/30{' '}
                        <span className="font-bold text-blue-700">
                          (+{formatPoints(row.bonusPoints)})
                        </span>
                      </span>
                    </div>

                    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Users className="h-3.5 w-3.5 text-amber-600" />
                        ตามหาพี่
                      </span>
                      <span className="truncate text-xs font-extrabold text-[#0c1b47] tabular-nums">
                        {row.seniorCount}/3{' '}
                        <span className="font-bold text-amber-700">
                          (+{formatPoints(row.seniorPoints)})
                        </span>
                      </span>
                    </div>

                    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2">
                      <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Star className="h-3.5 w-3.5 text-indigo-600" />
                        ภารกิจพิเศษ
                      </span>
                      <span className="truncate text-xs font-extrabold text-[#0c1b47] tabular-nums">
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
