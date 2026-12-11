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
    <div className="min-h-screen flex flex-col bg-[#f4f7fc]">
      {/* Royal Blue & Gold Hero Header */}
      <header className="royal-surface text-white border-b-4 border-amber-400 shadow-lg">
        <div className="relative z-10 max-w-3xl mx-auto px-4 pt-9 pb-10 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-amber-300/40 text-amber-200 text-xs font-semibold tracking-wide mb-4 backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>SWSC69 • STUDENT COUNCIL CAMP</span>
          </div>

          <div className="flex items-center justify-center gap-3 mb-2">
            <div className="w-12 h-12 rounded-2xl royal-gold-gradient flex items-center justify-center shadow-lg shadow-amber-500/30 text-[#0f1e45]">
              <Trophy className="w-6 h-6" strokeWidth={2.5} />
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            ระบบนับคะแนน<span className="text-amber-300">ภารกิจค่าย</span>
          </h1>
          <p className="mt-2 text-sm sm:text-base text-blue-100/85 max-w-md mx-auto">
            เลือกกลุ่มของคุณเพื่อเข้าเช็คภารกิจสำหรับพี่บ้าน หรือเข้าสู่ระบบสตาฟกลาง
          </p>
        </div>
      </header>

      {/* Main Selection Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-7 -mt-4">
        <section className="mb-6">
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-sm font-bold text-[#0f1e45] uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-500" />
              เลือกกลุ่มพี่บ้าน ({sortedGroups.length} กลุ่ม)
            </h2>
            <span className="text-xs text-slate-500">แตะเพื่อใส่ PIN 4 หลัก</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {sortedGroups.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => openTarget({ type: 'group', group })}
                className="group relative flex items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-sm hover:shadow-md hover:border-amber-400 active:scale-[0.985] transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-extrabold text-lg shadow-inner shrink-0 ring-2 ring-offset-2 ring-transparent group-hover:ring-amber-300 transition-all"
                    style={{ backgroundColor: group.color || '#1e3a8a' }}
                  >
                    {group.id}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: group.color || '#1e3a8a' }}
                      />
                      <span className="font-bold text-base sm:text-lg text-[#0f1e45] truncate">
                        {group.name}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-400" />
                      เข้าสู่หน้าเช็คภารกิจของกลุ่ม
                    </p>
                  </div>
                </div>

                <div className="w-9 h-9 rounded-full bg-slate-100 group-hover:bg-amber-100 flex items-center justify-center text-slate-400 group-hover:text-amber-600 transition-colors shrink-0">
                  <ChevronRight className="w-5 h-5" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Admin Card */}
        <section>
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-sm font-bold text-[#0f1e45] uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-500" />
              สำหรับทีมงานสตาฟกลาง
            </h2>
          </div>

          <button
            type="button"
            onClick={() => openTarget({ type: 'admin' })}
            className="w-full royal-surface text-white rounded-2xl p-5 border-2 border-amber-400/70 hover:border-amber-300 shadow-md hover:shadow-lg active:scale-[0.99] transition-all flex items-center justify-between gap-4 text-left cursor-pointer overflow-hidden"
          >
            <div className="relative z-10 flex items-center gap-4 min-w-0">
              <div className="w-12 h-12 rounded-xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shadow-md shrink-0">
                <ShieldCheck className="w-6 h-6" strokeWidth={2.4} />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-base sm:text-lg text-white flex items-center gap-2">
                  <span>สตาฟกลาง / Admin</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-amber-400/20 text-amber-300 border border-amber-300/40">
                    STAFF
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-blue-100/80 mt-0.5">
                  จัดการคะแนนทุกกลุ่ม ซ่อน/แสดงคะแนน ล็อกระบบ และโหมดเฉลยผลขึ้นจอใหญ่
                </p>
              </div>
            </div>
            <div className="relative z-10 w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-amber-300 shrink-0">
              <ChevronRight className="w-5 h-5" />
            </div>
          </button>
        </section>
      </main>

      <footer className="py-5 text-center text-xs text-slate-400">
        สภานักเรียนโรงเรียนสรรพวิทยาคม • SWSC69 Mission Scoring
      </footer>

      {/* 4-Digit PIN Modal */}
      {selectedTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0a1430]/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-mission-fade-up border-t-4 sm:border-2 border-amber-400">
            {/* Modal Header */}
            <div className="royal-surface px-5 py-4 text-white flex items-center justify-between">
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                {selectedTarget.type === 'admin' ? (
                  <div className="w-10 h-10 rounded-xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                ) : (
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-extrabold shrink-0 border-2 border-white/30"
                    style={{ backgroundColor: selectedTarget.group.color || '#1e3a8a' }}
                  >
                    {selectedTarget.group.id}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                    ยืนยันตัวตนด้วย PIN 4 หลัก
                  </p>
                  <h3 className="font-bold text-base truncate">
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
                className="relative z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* PIN Dots */}
            <div className="px-6 pt-6 pb-4">
              <div
                className={`flex items-center justify-center gap-4 mb-3 ${
                  shake ? 'animate-mission-shake' : ''
                }`}
              >
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  return (
                    <div
                      key={idx}
                      className={`w-13 h-14 rounded-2xl border-2 flex items-center justify-center transition-all duration-150 ${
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

              <div className="min-h-[22px] text-center mb-3">
                {error ? (
                  <p className="text-xs font-semibold text-rose-600">{error}</p>
                ) : (
                  <p className="text-xs text-slate-400">กดตัวเลข 4 หลักเพื่อเข้าสู่ระบบ</p>
                )}
              </div>

              {/* Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2.5 pb-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleDigit(digit)}
                    className="h-14 rounded-2xl bg-slate-100 hover:bg-[#e8eefc] active:bg-[#0f1e45] active:text-amber-300 text-[#0f1e45] text-2xl font-bold transition-colors cursor-pointer select-none shadow-xs"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClear}
                  className="h-14 rounded-2xl bg-slate-50 hover:bg-slate-200 active:bg-slate-300 text-slate-500 text-xs font-bold transition-colors cursor-pointer select-none"
                >
                  ล้างค่า
                </button>
                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className="h-14 rounded-2xl bg-slate-100 hover:bg-[#e8eefc] active:bg-[#0f1e45] active:text-amber-300 text-[#0f1e45] text-2xl font-bold transition-colors cursor-pointer select-none shadow-xs"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="ลบตัวเลข"
                  className="h-14 rounded-2xl bg-slate-50 hover:bg-rose-50 active:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer select-none"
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
