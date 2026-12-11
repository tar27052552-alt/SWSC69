import { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  Delete,
  X,
  Trophy,
  ChevronRight,
  Sparkles,
} from 'lucide-react';

export default function PinLogin({ groups = [], settings = {}, onLogin }) {
  const [selectedTarget, setSelectedTarget] = useState(null); // { type: 'group', group } | { type: 'admin' }
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);

  const openTarget = (target) => {
    setSelectedTarget(target);
    setPin('');
    setError('');
    setShake(false);
  };

  const closeModal = useCallback(() => {
    setSelectedTarget(null);
    setPin('');
    setError('');
    setShake(false);
  }, []);

  const verifyPin = useCallback(
    (code) => {
      if (!selectedTarget) return;
      const expectedPin =
        selectedTarget.type === 'admin'
          ? String(settings?.admin_pin ?? '9999')
          : String(selectedTarget.group?.pin ?? '');

      if (code === expectedPin) {
        if (selectedTarget.type === 'admin') {
          onLogin({ role: 'admin', groupId: null });
        } else {
          onLogin({ role: 'group', groupId: selectedTarget.group.id });
        }
        setSelectedTarget(null);
        setPin('');
        setError('');
      } else {
        setError('รหัส PIN ไม่ถูกต้อง ลองใหม่อีกครั้ง');
        setShake(true);
        setTimeout(() => {
          setPin('');
          setShake(false);
        }, 420);
      }
    },
    [selectedTarget, settings, onLogin]
  );

  const handleDigit = useCallback(
    (digit) => {
      if (!selectedTarget || shake) return;
      setError('');
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          setTimeout(() => verifyPin(next), 90);
        }
        return next;
      });
    },
    [selectedTarget, shake, verifyPin]
  );

  const handleBackspace = useCallback(() => {
    if (!selectedTarget || shake) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [selectedTarget, shake]);

  const handleClear = useCallback(() => {
    if (!selectedTarget || shake) return;
    setError('');
    setPin('');
  }, [selectedTarget, shake]);

  useEffect(() => {
    if (!selectedTarget) return;
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTarget, handleDigit, handleBackspace, closeModal]);

  const sortedGroups = [...groups].sort(
    (a, b) => (a.sort_order ?? a.id) - (b.sort_order ?? b.id)
  );

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden flex flex-col bg-[#f4f7fc]">
      {/* Royal Blue & Gold Hero Header */}
      <header className="royal-surface safe-pt text-white border-b-4 border-amber-400 shadow-lg">
        <div className="relative z-10 max-w-3xl mx-auto px-4 pt-6 pb-7 sm:pt-9 sm:pb-10 text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-amber-300/40 text-amber-200 text-[11px] sm:text-xs font-semibold tracking-wide mb-3 backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>SWSC69 • STUDENT COUNCIL CAMP</span>
          </div>

          <div className="flex items-center justify-center mb-2">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl royal-gold-gradient flex items-center justify-center shadow-lg shadow-amber-500/30 text-[#0f1e45]">
              <Trophy className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.5} />
            </div>
          </div>

          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
            ระบบนับคะแนน<span className="text-amber-300">ภารกิจค่าย</span>
          </h1>
          <p className="mt-1.5 text-xs sm:text-base text-blue-100/85 max-w-md mx-auto">
            เลือกกลุ่มของคุณเพื่อเข้าเช็คภารกิจสำหรับพี่บ้าน หรือเข้าสู่ระบบสตาฟกลาง
          </p>
        </div>
      </header>

      {/* Main Selection Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-4 py-5 sm:py-7 -mt-3">
        <section className="mb-5">
          <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5">
            <h2 className="text-xs sm:text-sm font-bold text-[#0f1e45] uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-500 shrink-0" />
              <span>เลือกกลุ่มพี่บ้าน ({sortedGroups.length} กลุ่ม)</span>
            </h2>
            <span className="text-[11px] sm:text-xs text-slate-500 shrink-0">
              แตะเพื่อใส่ PIN
            </span>
          </div>

          {/* 2-col compact grid on mobile, balanced odd last card */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
            {sortedGroups.map((group, index) => {
              const isLastOdd =
                sortedGroups.length % 2 === 1 && index === sortedGroups.length - 1;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => openTarget({ type: 'group', group })}
                  className={`group relative flex items-center justify-between gap-2.5 sm:gap-4 p-3 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-sm hover:shadow-md hover:border-amber-400 active:scale-[0.98] transition-all text-left cursor-pointer min-w-0 ${
                    isLastOdd ? 'col-span-2 sm:col-span-1' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                    <div
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-white font-extrabold text-base sm:text-lg shadow-inner shrink-0 ring-2 ring-offset-1 ring-transparent group-hover:ring-amber-300 transition-all"
                      style={{ backgroundColor: group.color || '#1e3a8a' }}
                    >
                      {group.id}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: group.color || '#1e3a8a' }}
                        />
                        <span className="font-bold text-sm sm:text-lg text-[#0f1e45] truncate">
                          {group.name}
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 flex items-center gap-1 truncate">
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">เข้าเช็คภารกิจ</span>
                      </p>
                    </div>
                  </div>

                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-slate-100 group-hover:bg-amber-100 flex items-center justify-center text-slate-400 group-hover:text-amber-600 transition-colors shrink-0">
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Admin Card */}
        <section>
          <div className="flex items-center justify-between mb-2.5 px-0.5">
            <h2 className="text-xs sm:text-sm font-bold text-[#0f1e45] uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
              <span>สำหรับทีมงานสตาฟกลาง</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={() => openTarget({ type: 'admin' })}
            className="w-full royal-surface text-white rounded-2xl p-4 sm:p-5 border-2 border-amber-400/70 hover:border-amber-300 shadow-md hover:shadow-lg active:scale-[0.99] transition-all flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer overflow-hidden"
          >
            <div className="relative z-10 flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shadow-md shrink-0">
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.4} />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm sm:text-lg text-white flex items-center gap-2 flex-wrap">
                  <span>สตาฟกลาง / Admin</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-amber-400/20 text-amber-300 border border-amber-300/40">
                    STAFF
                  </span>
                </div>
                <p className="text-[11px] sm:text-sm text-blue-100/80 mt-0.5 leading-snug">
                  จัดการคะแนนทุกกลุ่ม ซ่อน/ล็อกระบบ และโหมดเฉลยผลขึ้นจอใหญ่
                </p>
              </div>
            </div>
            <div className="relative z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 flex items-center justify-center text-amber-300 shrink-0">
              <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </button>
        </section>
      </main>

      <footer className="py-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-center text-[11px] text-slate-400">
        สภานักเรียนโรงเรียนสรรพวิทยาคม • SWSC69 Mission Scoring
      </footer>

      {/* 4-Digit PIN Bottom Sheet / Modal */}
      {selectedTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0a1430]/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="w-full sm:max-w-sm max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl animate-mission-fade-up border-t-4 sm:border-2 border-amber-400">
            {/* Modal Header */}
            <div className="royal-surface px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between sticky top-0 z-10">
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                {selectedTarget.type === 'admin' ? (
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                ) : (
                  <div
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-white font-extrabold shrink-0 border-2 border-white/30"
                    style={{ backgroundColor: selectedTarget.group.color || '#1e3a8a' }}
                  >
                    {selectedTarget.group.id}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                    ยืนยันตัวตนด้วย PIN 4 หลัก
                  </p>
                  <h3 className="font-bold text-sm sm:text-base truncate">
                    {selectedTarget.type === 'admin'
                      ? 'สตาฟกลาง / Admin'
                      : selectedTarget.group.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="ปิดหน้าต่าง"
                className="relative z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* PIN Dots & Keypad */}
            <div className="px-5 sm:px-6 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5">
              <div
                className={`flex items-center justify-center gap-3.5 sm:gap-4 mb-2.5 ${
                  shake ? 'animate-mission-shake' : ''
                }`}
              >
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  return (
                    <div
                      key={idx}
                      className={`w-12 h-12 sm:w-13 sm:h-14 rounded-2xl border-2 flex items-center justify-center transition-all duration-150 ${
                        error
                          ? 'border-rose-400 bg-rose-50'
                          : filled
                          ? 'border-amber-400 bg-[#0f1e45] shadow-md shadow-amber-400/20 scale-105'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {filled ? (
                        <span className="w-3.5 h-3.5 rounded-full bg-amber-300 shadow-sm" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-slate-300" />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="min-h-[20px] text-center mb-3">
                {error ? (
                  <p className="text-xs font-semibold text-rose-600">{error}</p>
                ) : (
                  <p className="text-xs text-slate-400">กดตัวเลข 4 หลักเพื่อเข้าสู่ระบบ</p>
                )}
              </div>

              {/* Large Thumb-Friendly Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleDigit(digit)}
                    className="h-13 sm:h-14 rounded-2xl bg-slate-100 hover:bg-[#e8eefc] active:bg-[#0f1e45] active:text-amber-300 text-[#0f1e45] text-2xl font-bold transition-colors cursor-pointer select-none shadow-xs"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClear}
                  className="h-13 sm:h-14 rounded-2xl bg-slate-50 hover:bg-slate-200 active:bg-slate-300 text-slate-500 text-xs font-bold transition-colors cursor-pointer select-none"
                >
                  ล้างค่า
                </button>
                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className="h-13 sm:h-14 rounded-2xl bg-slate-100 hover:bg-[#e8eefc] active:bg-[#0f1e45] active:text-amber-300 text-[#0f1e45] text-2xl font-bold transition-colors cursor-pointer select-none shadow-xs"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="ลบตัวเลข"
                  className="h-13 sm:h-14 rounded-2xl bg-slate-50 hover:bg-rose-50 active:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer select-none"
                >
                  <Delete className="w-6 h-6" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
