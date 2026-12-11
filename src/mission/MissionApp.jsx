import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ClipboardCheck,
  Trophy,
  Settings,
  LogOut,
  Lock,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Users,
} from 'lucide-react';
import {
  BONUS_MISSIONS,
  SENIOR_MISSIONS,
  DEFAULT_GROUPS,
} from './missionsData.js';
import {
  fetchMissionState,
  subscribeMissionChanges,
  toggleMissionCompletion,
  updateMissionNote,
  addSpecialScore,
  updateSpecialScore,
  deleteSpecialScore,
  updateGroup,
  updateSettings,
  resetAllScores,
  computeGroupScores,
} from './missionService.js';
import PinLogin from './components/PinLogin.jsx';
import ChecklistView from './components/ChecklistView.jsx';
import SpecialScoresPanel from './components/SpecialScoresPanel.jsx';
import LeaderboardView from './components/LeaderboardView.jsx';
import AdminPanel from './components/AdminPanel.jsx';

const SESSION_STORAGE_KEY = 'swsc69_mission_session';

const DEFAULT_SETTINGS = {
  id: 1,
  admin_pin: '9999',
  hide_scores: false,
  is_locked: false,
};

const MISSION_POINTS_LOOKUP = new Map([
  ...BONUS_MISSIONS.map((m) => [m.id, m.points]),
  ...SENIOR_MISSIONS.map((m) => [m.id, m.points]),
]);

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.role === 'admin') {
      return { role: 'admin', groupId: null };
    }
    if (parsed?.role === 'group' && Number.isFinite(Number(parsed.groupId))) {
      return { role: 'group', groupId: Number(parsed.groupId) };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function MissionApp() {
  const [groups, setGroups] = useState(DEFAULT_GROUPS);
  const [completions, setCompletions] = useState([]);
  const [specialScores, setSpecialScores] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncing, setSyncing] = useState(false);

  const [session, setSession] = useState(() => readStoredSession());
  const [activeTab, setActiveTab] = useState('checklist'); // 'checklist' | 'leaderboard' | 'admin'
  const [adminSelectedGroupId, setAdminSelectedGroupId] = useState(1);

  const [toast, setToast] = useState(null); // { id, type: 'success'|'error'|'info', message }
  const toastTimerRef = useRef(null);
  const refetchTimerRef = useRef(null);

  const showToast = useCallback((message, type = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  const loadState = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setSyncing(true);

    try {
      const data = await fetchMissionState();
      setGroups(data.groups);
      setCompletions(data.completions);
      setSpecialScores(data.specialScores);
      setSettings(data.settings);
      setLoadError('');
    } catch (err) {
      console.error('Failed to fetch mission state:', err);
      setLoadError(
        err?.message || 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchMissionState()
      .then((data) => {
        if (!active) return;
        setGroups(data.groups);
        setCompletions(data.completions);
        setSpecialScores(data.specialScores);
        setSettings(data.settings);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        console.error('Failed to fetch mission state:', err);
        setLoadError(
          err?.message || 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = subscribeMissionChanges(() => {
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = setTimeout(() => {
        loadState({ silent: true });
      }, 180);
    });

    return () => {
      active = false;
      unsubscribe?.();
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [loadState]);

  const handleLogin = useCallback((nextSession) => {
    setSession(nextSession);
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
    } catch {
      // ignore storage errors
    }
    setActiveTab('checklist');
  }, []);

  const handleLogout = useCallback(() => {
    setSession(null);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setActiveTab('checklist');
  }, []);

  const isAdmin = session?.role === 'admin';
  const currentGroupId = isAdmin ? adminSelectedGroupId : session?.groupId ?? null;

  const sortedGroups = useMemo(
    () =>
      [...groups].sort(
        (a, b) => (a.sort_order ?? a.id) - (b.sort_order ?? b.id)
      ),
    [groups]
  );

  const activeGroup = useMemo(
    () =>
      sortedGroups.find((g) => Number(g.id) === Number(currentGroupId)) ||
      sortedGroups[0] ||
      null,
    [sortedGroups, currentGroupId]
  );

  const scoreRows = useMemo(
    () => computeGroupScores(groups, completions, specialScores),
    [groups, completions, specialScores]
  );

  const activeScoreRow = useMemo(
    () =>
      scoreRows.find((r) => Number(r.group?.id) === Number(activeGroup?.id)) ||
      null,
    [scoreRows, activeGroup?.id]
  );

  // Optimistic Handlers
  const handleToggleMission = useCallback(
    async (missionId, nextCompleted, note = '') => {
      if (!activeGroup) return;
      if (settings.is_locked && !isAdmin) {
        showToast('ระบบถูกล็อกชั่วคราว ไม่สามารถแก้ไขได้', 'error');
        return;
      }

      const groupId = activeGroup.id;
      const prevCompletions = completions;

      setCompletions((curr) => {
        const idx = curr.findIndex(
          (c) => Number(c.group_id) === Number(groupId) && c.mission_id === missionId
        );
        if (idx >= 0) {
          const updated = [...curr];
          updated[idx] = {
            ...updated[idx],
            completed: nextCompleted,
            note: note !== undefined ? note : updated[idx].note,
          };
          return updated;
        }
        return [
          ...curr,
          {
            id: `temp-${groupId}-${missionId}`,
            group_id: groupId,
            mission_id: missionId,
            completed: nextCompleted,
            note: note ?? '',
          },
        ];
      });

      const pts = MISSION_POINTS_LOOKUP.get(missionId) || 0;
      showToast(
        nextCompleted
          ? `ทำภารกิจสำเร็จ! +${pts.toLocaleString()} คะแนน`
          : `ยกเลิกภารกิจ (-${pts.toLocaleString()} คะแนน)`,
        nextCompleted ? 'success' : 'info'
      );

      try {
        const saved = await toggleMissionCompletion(
          groupId,
          missionId,
          nextCompleted,
          note
        );
        setCompletions((curr) => {
          const idx = curr.findIndex(
            (c) =>
              Number(c.group_id) === Number(groupId) && c.mission_id === missionId
          );
          if (idx >= 0) {
            const updated = [...curr];
            updated[idx] = saved;
            return updated;
          }
          return [...curr, saved];
        });
      } catch (err) {
        console.error('toggleMissionCompletion failed:', err);
        setCompletions(prevCompletions);
        showToast('บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
      }
    },
    [activeGroup, settings.is_locked, isAdmin, completions, showToast]
  );

  const handleUpdateNote = useCallback(
    async (missionId, note) => {
      if (!activeGroup) return;
      if (settings.is_locked && !isAdmin) return;

      const groupId = activeGroup.id;
      const prevCompletions = completions;

      setCompletions((curr) => {
        const idx = curr.findIndex(
          (c) => Number(c.group_id) === Number(groupId) && c.mission_id === missionId
        );
        if (idx >= 0) {
          const updated = [...curr];
          updated[idx] = { ...updated[idx], note };
          return updated;
        }
        return [
          ...curr,
          {
            id: `temp-${groupId}-${missionId}`,
            group_id: groupId,
            mission_id: missionId,
            completed: false,
            note,
          },
        ];
      });

      try {
        const saved = await updateMissionNote(groupId, missionId, note);
        setCompletions((curr) => {
          const idx = curr.findIndex(
            (c) =>
              Number(c.group_id) === Number(groupId) && c.mission_id === missionId
          );
          if (idx >= 0) {
            const updated = [...curr];
            updated[idx] = saved;
            return updated;
          }
          return [...curr, saved];
        });
        showToast('บันทึกชื่อพี่ / หมายเหตุแล้ว', 'success');
      } catch (err) {
        console.error('updateMissionNote failed:', err);
        setCompletions(prevCompletions);
        showToast('บันทึกหมายเหตุไม่สำเร็จ', 'error');
      }
    },
    [activeGroup, settings.is_locked, isAdmin, completions, showToast]
  );

  const handleAddSpecial = useCallback(
    async ({ title, points, note }) => {
      if (!activeGroup) return;
      if (settings.is_locked && !isAdmin) return;

      try {
        const created = await addSpecialScore(activeGroup.id, {
          title,
          points,
          note,
        });
        setSpecialScores((curr) => [created, ...curr]);
        showToast(
          `เพิ่มคะแนนพิเศษ ${points > 0 ? `+${points}` : points} คะแนนแล้ว`,
          'success'
        );
      } catch (err) {
        console.error('addSpecialScore failed:', err);
        showToast(err?.message || 'เพิ่มคะแนนพิเศษไม่สำเร็จ', 'error');
      }
    },
    [activeGroup, settings.is_locked, isAdmin, showToast]
  );

  const handleUpdateSpecial = useCallback(
    async (id, { title, points, note }) => {
      if (settings.is_locked && !isAdmin) return;
      const prev = specialScores;

      setSpecialScores((curr) =>
        curr.map((s) => (s.id === id ? { ...s, title, points, note } : s))
      );

      try {
        const saved = await updateSpecialScore(id, { title, points, note });
        setSpecialScores((curr) => curr.map((s) => (s.id === id ? saved : s)));
        showToast('อัปเดตคะแนนพิเศษแล้ว', 'success');
      } catch (err) {
        console.error('updateSpecialScore failed:', err);
        setSpecialScores(prev);
        showToast('แก้ไขคะแนนพิเศษไม่สำเร็จ', 'error');
      }
    },
    [settings.is_locked, isAdmin, specialScores, showToast]
  );

  const handleDeleteSpecial = useCallback(
    async (id) => {
      if (settings.is_locked && !isAdmin) return;
      const prev = specialScores;

      setSpecialScores((curr) => curr.filter((s) => s.id !== id));

      try {
        await deleteSpecialScore(id);
        showToast('ลบรายการคะแนนพิเศษแล้ว', 'info');
      } catch (err) {
        console.error('deleteSpecialScore failed:', err);
        setSpecialScores(prev);
        showToast('ลบรายการไม่สำเร็จ', 'error');
      }
    },
    [settings.is_locked, isAdmin, specialScores, showToast]
  );

  const handleUpdateGroup = useCallback(
    async (groupId, payload) => {
      try {
        const saved = await updateGroup(groupId, payload);
        setGroups((curr) =>
          curr.map((g) => (Number(g.id) === Number(groupId) ? saved : g))
        );
        showToast(`บันทึกข้อมูล ${saved.name} แล้ว`, 'success');
        return saved;
      } catch (err) {
        console.error('updateGroup failed:', err);
        showToast(err?.message || 'บันทึกข้อมูลกลุ่มไม่สำเร็จ', 'error');
        throw err;
      }
    },
    [showToast]
  );

  const handleUpdateSettings = useCallback(
    async (patch) => {
      try {
        const saved = await updateSettings(patch);
        setSettings(saved);
        showToast('อัปเดตการตั้งค่าระบบแล้ว', 'success');
        return saved;
      } catch (err) {
        console.error('updateSettings failed:', err);
        showToast(err?.message || 'อัปเดตการตั้งค่าไม่สำเร็จ', 'error');
        throw err;
      }
    },
    [showToast]
  );

  const handleToggleHideScores = useCallback(async () => {
    await handleUpdateSettings({ hide_scores: !settings.hide_scores });
  }, [handleUpdateSettings, settings.hide_scores]);

  const handleResetAllScores = useCallback(async () => {
    try {
      await resetAllScores();
      setCompletions([]);
      setSpecialScores([]);
      showToast('รีเซ็ตคะแนนทั้งหมดเรียบร้อยแล้ว', 'info');
    } catch (err) {
      console.error('resetAllScores failed:', err);
      showToast('รีเซ็ตคะแนนไม่สำเร็จ', 'error');
      throw err;
    }
  }, [showToast]);

  const handleSelectGroupToEdit = useCallback((groupId) => {
    setAdminSelectedGroupId(Number(groupId));
    setActiveTab('checklist');
  }, []);

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen royal-surface flex flex-col items-center justify-center text-white p-6">
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shadow-lg animate-pulse">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="text-center">
            <p className="font-bold text-lg">SWSC69 Mission Scoring</p>
            <p className="text-xs text-blue-100/80 mt-1">
              กำลังโหลดข้อมูลภารกิจและคะแนนล่าสุด...
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Not logged in -> PinLogin screen
  if (!session) {
    return (
      <>
        {loadError && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-amber-900 text-xs flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => loadState({ silent: false })}
              className="underline font-bold cursor-pointer"
            >
              ลองใหม่
            </button>
          </div>
        )}
        <PinLogin groups={groups} settings={settings} onLogin={handleLogin} />
      </>
    );
  }

  const tabs = [
    { id: 'checklist', label: 'เช็คภารกิจ', icon: ClipboardCheck },
    { id: 'leaderboard', label: 'สรุปคะแนน', icon: Trophy },
    ...(isAdmin
      ? [{ id: 'admin', label: 'จัดการระบบ', icon: Settings }]
      : []),
  ];

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden flex flex-col bg-[#f4f7fc] pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-12">
      {/* Top Royal Navy Header */}
      <header className="sticky top-0 z-30 royal-surface safe-pt text-white border-b-2 border-amber-400 shadow-md">
        <div className="relative z-10 max-w-4xl mx-auto px-3 sm:px-5 h-14 sm:h-[60px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl royal-gold-gradient flex items-center justify-center text-[#0f1e45] shadow-sm shrink-0">
              <Trophy className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base leading-tight tracking-tight truncate">
                SWSC69 <span className="text-amber-300">Mission</span>
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-blue-100/85 truncate">
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold truncate">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span className="truncate">สตาฟกลาง / Admin</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: activeGroup?.color || '#fbbf24' }}
                    />
                    <span className="truncate font-medium">
                      {activeGroup?.name || `กลุ่ม ${session.groupId}`}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadState({ silent: true })}
              aria-label="รีเฟรชข้อมูล"
              title="รีเฟรชข้อมูลล่าสุด"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 active:bg-white/25 flex items-center justify-center text-blue-100 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-amber-300' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="สลับผู้ใช้"
              className="px-2.5 sm:px-3 h-9 rounded-xl bg-white/10 hover:bg-rose-500/80 active:bg-rose-600 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>สลับผู้ใช้</span>
            </button>
          </div>
        </div>
      </header>

      {/* Desktop Top Navigation Tabs (hidden on mobile where bottom tab bar is used) */}
      <nav className="hidden sm:block bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-4xl mx-auto px-5 flex items-center gap-1.5 py-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0f1e45] text-amber-300 shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content Container */}
      <main className="flex-1 max-w-4xl w-full min-w-0 mx-auto px-3 sm:px-5 pt-3 sm:pt-4 space-y-4">
        {/* Database error notice if any */}
        {loadError && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-rose-800 text-xs sm:text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => loadState({ silent: true })}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              ลองใหม่
            </button>
          </div>
        )}

        {/* Prominent Lock Banner */}
        {settings.is_locked && (
          <div
            className={`rounded-2xl px-4 py-3.5 border-2 flex items-center gap-3 shadow-xs ${
              isAdmin
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isAdmin
                  ? 'bg-amber-400/30 text-amber-700'
                  : 'bg-rose-500 text-white'
              }`}
            >
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm">
                {isAdmin
                  ? 'ระบบกำลังล็อกการแก้ไขสำหรับพี่บ้าน'
                  : 'หมดเวลาแล้ว — สตาฟกลางล็อกการแก้ไขคะแนนชั่วคราว'}
              </p>
              <p className="text-xs opacity-80 mt-0.5">
                {isAdmin
                  ? 'คุณเข้าสู่ระบบในฐานะ Admin จึงยังสามารถตรวจสอบและแก้ไขคะแนนได้ตามปกติ'
                  : 'ขณะนี้สามารถดูรายการภารกิจและคะแนนได้เท่านั้น หากต้องการแก้ไขกรุณาติดต่อสตาฟกลาง'}
              </p>
            </div>
          </div>
        )}

        {/* TAB 1: Checklist + Special Scores */}
        {activeTab === 'checklist' && (
          <div className="space-y-6">
            {/* Admin Group Selector Bar */}
            {isAdmin && (
              <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0f1e45] mb-2 px-1">
                  <Users className="w-3.5 h-3.5 text-amber-500" />
                  <span>เลือกกลุ่มที่ต้องการตรวจ / แก้ไขคะแนน (โหมด Admin)</span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {sortedGroups.map((g) => {
                    const selected = Number(g.id) === Number(activeGroup?.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setAdminSelectedGroupId(g.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer border-2 ${
                          selected
                            ? 'bg-[#0f1e45] text-white border-amber-400 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-transparent hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: g.color || '#2563eb' }}
                        />
                        <span>{g.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <ChecklistView
              group={activeGroup}
              completions={completions}
              specialScores={specialScores}
              scoreRow={activeScoreRow}
              isLocked={Boolean(settings.is_locked)}
              isAdmin={isAdmin}
              onToggleMission={handleToggleMission}
              onUpdateNote={handleUpdateNote}
            />

            <SpecialScoresPanel
              group={activeGroup}
              specialScores={specialScores}
              isLocked={Boolean(settings.is_locked)}
              isAdmin={isAdmin}
              onAddSpecial={handleAddSpecial}
              onUpdateSpecial={handleUpdateSpecial}
              onDeleteSpecial={handleDeleteSpecial}
            />
          </div>
        )}

        {/* TAB 2: Leaderboard */}
        {activeTab === 'leaderboard' && (
          <LeaderboardView
            scoreRows={scoreRows}
            settings={settings}
            isAdmin={isAdmin}
            currentGroupId={isAdmin ? null : session.groupId}
            onToggleHideScores={isAdmin ? handleToggleHideScores : undefined}
          />
        )}

        {/* TAB 3: Admin Panel */}
        {activeTab === 'admin' && isAdmin && (
          <AdminPanel
            groups={sortedGroups}
            settings={settings}
            scoreRows={scoreRows}
            onUpdateGroup={handleUpdateGroup}
            onUpdateSettings={handleUpdateSettings}
            onResetAllScores={handleResetAllScores}
            onSelectGroupToEdit={handleSelectGroupToEdit}
          />
        )}
      </main>

      {/* Fixed Mobile Bottom Tab Bar */}
      <nav
        aria-label="แถบนำทางหลัก"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,30,69,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-stretch justify-around px-2 py-1.5 gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex-1 min-h-[52px] py-1.5 px-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0f1e45] text-amber-300 shadow-sm'
                    : 'text-slate-500 active:bg-slate-100'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.4 : 2} />
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Optimistic Feedback Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-2xl shadow-xl border flex items-center gap-2 text-xs sm:text-sm font-bold animate-mission-toast ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-400'
              : toast.type === 'info'
              ? 'bg-[#0f1e45] text-amber-200 border-amber-400/50'
              : 'bg-[#0f1e45] text-white border-amber-400'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircle className="w-4 h-4 text-rose-200 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
          )}
          <span className="leading-snug break-words">{toast.message}</span>
        </div>
      )}
    </div>
  );
}
