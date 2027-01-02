import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle, ArrowLeft, ArrowRight, Award, BookOpen, Calendar, Camera,
  Check, CheckCircle2, Clock, Cloud, CloudOff, Copy, ExternalLink, Eye, FileText, Lock, LogIn,
  LogOut, Megaphone, PenTool, Plus, Printer, RefreshCw, Send, ShieldCheck, Trash2, Upload,
  UserPlus, Users, X,
} from 'lucide-react';
import { applySupabase as supabase } from './applySupabaseClient';
import PublicNavigation from '../portfolio/PublicNavigation';
import { callRecruitment, uploadRecruitmentDoc } from './recruitmentApi';
import { publishLocalRecruitmentSync, subscribeRecruitmentSync } from './recruitmentSync';
import ApplicationFormPrint, { InlineApplicationPreview } from './ApplicationFormPrint';
import { loadMemberAttachmentPages } from './docPageRenderer';
import GoogleSignInModal from './GoogleSignInModal';
import { LoadingOverlay, LoadingScreen } from './LoadingState';
import SignaturePad from './SignaturePad';
import { calculateAge, resolvePrefixByAge } from './thaiDateUtils';
import {
  ACADEMIC_YEAR,
  ALLOWED_EMAIL_DOMAIN,
  DEFAULT_MIN_GPAX,
  DEFAULT_TARGET_MEMBERS,
  MEMBER_STATUS_META,
  PARTY_STATUS_META,
  POSITIONS,
  POSITION_MAP,
  QUALIFICATIONS_CLAUSE_21,
  REQUIRED_DOCS,
  extractStudentIdFromEmail,
  getMemberCompleteness,
  getReturnedDocKeys,
  getStudyPlanConfig,
  hasOnlineGuardianConsent,
  isMemberSubmittedLocked,
  isValidSchoolEmail,
  resolveStudyPlan,
  validatePartySubmission,
} from './recruitmentConfig';

const RELIGION_OPTIONS = [
  'พุทธ',
  'อิสลาม',
  'คริสต์',
  'พราหมณ์-ฮินดู',
  'ซิกข์',
  'ไม่นับถือศาสนา',
  'อื่นๆ',
];

const EXPERIENCE_MAX_CHARS = 145;

function sanitizeGpaxInput(raw) {
  const cleaned = String(raw || '').replace(/[^\d.]/g, '');
  if (!cleaned) return '';
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx === -1) {
    const first = cleaned[0];
    if (Number(first) > 4) return '4';
    if (cleaned.length > 1) {
      const dec = cleaned.slice(1, 3);
      return first === '4' ? '4.00' : `${first}.${dec}`;
    }
    return first;
  }
  const intPart = cleaned.slice(0, dotIdx).slice(0, 1) || '0';
  const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
  if (Number(intPart) > 4) return '4.00';
  if (intPart === '4' && Number(decPart || '0') > 0) return '4.00';
  return `${intPart}.${decPart}`;
}

function formatGpaxOnBlur(raw) {
  const cleaned = sanitizeGpaxInput(raw);
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (Number.isNaN(num)) return '';
  return Math.min(4, Math.max(0, num)).toFixed(2);
}

function sanitizeExperienceTwoLines(raw) {
  const normalized = String(raw || '').replace(/\r\n?/g, '\n');
  const parts = normalized.split('\n');
  const limited = parts.length > 2 ? [parts[0], parts.slice(1).join(' ')] : parts;
  return limited.join('\n').slice(0, EXPERIENCE_MAX_CHARS);
}

function formatThaiPhoneInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function formatThaiShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

function useCountdown(openAt, deadlineAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!openAt && !deadlineAt) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [openAt, deadlineAt]);

  const openMs = openAt ? new Date(openAt).getTime() : null;
  const deadlineMs = deadlineAt ? new Date(deadlineAt).getTime() : null;

  let phase = 'open';
  let targetMs = deadlineMs;
  if (openMs && now < openMs) {
    phase = 'upcoming';
    targetMs = openMs;
  } else if (deadlineMs && now >= deadlineMs) {
    return { phase: 'closed', expired: true, days: 0, hours: 0, mins: 0, secs: 0 };
  }

  if (!targetMs) return { phase: 'open', expired: false, days: 0, hours: 0, mins: 0, secs: 0, noTarget: true };
  const diff = Math.max(0, targetMs - now);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { phase, expired: false, days, hours, mins, secs };
}

function StatusPill({ status, map }) {
  const meta = map[status] || { label: status, tone: 'slate' };
  return <span className={`pill pill-${meta.tone}`}>{meta.label}</span>;
}

export default function ApplyApp() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [publicData, setPublicData] = useState(() => {
    try {
      const cached = sessionStorage.getItem('swsc_recruitment_settings_2570');
      if (cached) return { settings: JSON.parse(cached), approvedParties: [] };
    } catch {
      // ignore storage errors
    }
    return { settings: null, approvedParties: [] };
  });
  const [myState, setMyState] = useState(null);
  const [myStateError, setMyStateError] = useState('');
  const [showCreateParty, setShowCreateParty] = useState(false);
  const [pdpaChecked, setPdpaChecked] = useState(false);
  const [pdpaAcceptedFor, setPdpaAcceptedFor] = useState('');
  const [pledgeChecked, setPledgeChecked] = useState(false);
  const [showManualDetails, setShowManualDetails] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [viewMode, setViewMode] = useState('landing'); // 'landing' | 'workspace'
  const [workspaceTab, setWorkspaceTab] = useState('me'); // 'me' | 'party' | 'submit'
  const [wizardStep, setWizardStep] = useState(1); // 1: info, 2: sign, 3: docs, 4: review & submit
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [syncStatus, setSyncStatus] = useState('INITIAL');
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const lastSyncedJsonRef = useRef('');
  const autosaveTimerRef = useRef(null);
  const wizardTopRef = useRef(null);
  const selfFormRef = useRef(null);
  const partyFormRef = useRef(null);
  const partyFormDirtyRef = useRef(false);
  const lastPartyIdRef = useRef(null);
  const lastPhotoKeyRef = useRef('');
  const sessionRef = useRef(null);
  const myStateRef = useRef(null);
  const allowedDomainRef = useRef(ALLOWED_EMAIL_DOMAIN);
  const [printApp, setPrintApp] = useState(null); // { mode: 'single'|'roster'|'bundle', member, party, members, photoData, photoMap } | null
  const [showSignInModal, setShowSignInModal] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('join');
    if (fromUrl) {
      sessionStorage.setItem('swsc_join_code', fromUrl.trim().toUpperCase());
      return fromUrl.trim().toUpperCase();
    }
    return sessionStorage.getItem('swsc_join_code') || '';
  });

  const [createForm, setCreateForm] = useState({
    party_name: '',
    slogan: '',
    ideology: '',
    prefix: 'นาย',
    full_name: '',
    student_id: '',
    student_no: '',
    classroom: 'ม.4/1',
  });

  const [viewingMemberId, setViewingMemberId] = useState(null);
  const [selfForm, setSelfForm] = useState(null);
  const [partyForm, setPartyForm] = useState(null);
  const [uploadingKey, setUploadingKey] = useState('');
  const [selfPhoto, setSelfPhoto] = useState(null);
  const [selfAttachments, setSelfAttachments] = useState([]);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [printBusy, setPrintBusy] = useState('');

  const settingsLoaded = Boolean(myState?.settings || publicData.settings);
  const settings = useMemo(
    () => myState?.settings || publicData.settings || {},
    [myState?.settings, publicData.settings],
  );
  const targetCount = Number(settings.target_member_count || DEFAULT_TARGET_MEMBERS);
  const minGpax = Number(settings.min_gpax ?? DEFAULT_MIN_GPAX);
  const allowedDomain = settings.allowed_email_domain || ALLOWED_EMAIL_DOMAIN;
  const countdown = useCountdown(settings.open_at, settings.deadline_at);
  const isUpcoming = settingsLoaded && Boolean(settings.is_open) && countdown?.phase === 'upcoming';
  const openDateLabel = formatThaiShortDate(settings.open_at);
  const closeDateLabel = formatThaiShortDate(settings.deadline_at);

  const userEmail = String(session?.user?.email || '').trim().toLowerCase();
  const isSchoolUser = Boolean(session && isValidSchoolEmail(userEmail, allowedDomain));
  const isRegOpen = settingsLoaded
    && Boolean(settings.is_open)
    && !countdown?.expired
    && !isUpcoming;
  const hasAcceptedPdpa = useMemo(() => {
    if (!userEmail) return false;
    if (pdpaAcceptedFor === userEmail) return true;
    try {
      return Boolean(localStorage.getItem(`swsc_pdpa_accepted_2570_${userEmail}`));
    } catch {
      return false;
    }
  }, [userEmail, pdpaAcceptedFor]);

  const handleAcceptPdpa = () => {
    if (!userEmail || !pdpaChecked) return;
    try {
      localStorage.setItem(`swsc_pdpa_accepted_2570_${userEmail}`, new Date().toISOString());
    } catch {
      // ignore storage errors
    }
    setPdpaAcceptedFor(userEmail);
    setPdpaChecked(false);
  };

  const showNotice = (type, text) => setNotice({ type, text });

  useEffect(() => {
    selfFormRef.current = selfForm;
  }, [selfForm]);

  useEffect(() => {
    partyFormRef.current = partyForm;
  }, [partyForm]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    myStateRef.current = myState;
  }, [myState]);

  useEffect(() => {
    allowedDomainRef.current = allowedDomain;
  }, [allowedDomain]);

  const loadPublic = useCallback(async ({ silent = false } = {}) => {
    try {
      const data = await callRecruitment({ action: 'public_overview' }, { requireAuth: false });
      setPublicData(data);
      if (data?.settings) {
        try {
          sessionStorage.setItem('swsc_recruitment_settings_2570', JSON.stringify(data.settings));
        } catch {
          // ignore storage errors
        }
      }
    } catch (err) {
      if (!silent) {
        console.error('loadPublic failed:', err);
      }
    }
  }, []);

  const applyMyStateData = useCallback((data, { silent = false } = {}) => {
    if (!data) return;
    setMyState(data);
    if (data.eligibleStudent && !data.party) {
      setCreateForm((prev) => ({
        ...prev,
        prefix: data.eligibleStudent.prefix || prev.prefix,
        full_name: data.eligibleStudent.full_name || prev.full_name,
        student_id: data.eligibleStudent.student_id || prev.student_id,
        student_no: data.eligibleStudent.student_no ?? prev.student_no,
        classroom: data.eligibleStudent.classroom || prev.classroom,
      }));
    }
    if (data.myMember) {
      const resolvedRoom = data.myMember.classroom || data.eligibleStudent?.classroom || 'ม.4/1';
      const baseForm = {
        memberId: data.myMember.id,
        prefix: resolvePrefixByAge(data.myMember.prefix || data.eligibleStudent?.prefix || 'นาย', data.myMember.birth_date),
        full_name: data.myMember.full_name || data.eligibleStudent?.full_name || '',
        nickname: data.myMember.nickname || '',
        student_id: data.myMember.student_id || data.eligibleStudent?.student_id || extractStudentIdFromEmail(data.myMember.email),
        student_no: data.myMember.student_no ?? data.eligibleStudent?.student_no ?? '',
        classroom: resolvedRoom,
        study_plan: resolveStudyPlan(resolvedRoom, data.myMember.study_plan),
        birth_date: data.myMember.birth_date || '',
        nationality: data.myMember.nationality || 'ไทย',
        religion: data.myMember.religion || 'พุทธ',
        experience: data.myMember.experience || '',
        photo_path: data.myMember.photo_path || '',
        is_special_room: Boolean(data.myMember.is_special_room),
        special_room_or_club: data.myMember.special_room_or_club || '',
        gpax: data.myMember.gpax !== null && data.myMember.gpax !== undefined ? Number(data.myMember.gpax).toFixed(2) : '',
        phone: formatThaiPhoneInput(data.myMember.phone || ''),
        position_key: data.myMember.position_key || 'academic',
        student_signature_data: data.myMember.student_signature_data || '',
        guardian_name: data.myMember.guardian_name || '',
        guardian_relation: data.myMember.guardian_relation || 'บิดา',
        guardian_phone: formatThaiPhoneInput(data.myMember.guardian_phone || ''),
        guardian_comment: data.myMember.guardian_comment || '',
        guardian_signature_data: data.myMember.guardian_signature_data || '',
        guardian_consent_accepted: Boolean(data.myMember.guardian_signature_data),
      };
      const baseJson = JSON.stringify(baseForm);
      const draftKey = `swsc_apply_draft_${data.myMember.id}`;
      const locked = isMemberSubmittedLocked(data.myMember);
      const currentSelfForm = selfFormRef.current;

      if (locked) {
        try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
        lastSyncedJsonRef.current = baseJson;
        setSelfForm(baseForm);
      } else if (silent && currentSelfForm && currentSelfForm.memberId === data.myMember.id) {
        const isSelfDirty = Boolean(lastSyncedJsonRef.current)
          && JSON.stringify(currentSelfForm) !== lastSyncedJsonRef.current;
        if (isSelfDirty) {
          const mergedLive = {
            ...currentSelfForm,
            memberId: baseForm.memberId,
            prefix: baseForm.prefix,
            full_name: baseForm.full_name,
            student_id: baseForm.student_id,
            student_no: baseForm.student_no,
            classroom: baseForm.classroom,
            study_plan: getStudyPlanConfig(baseForm.classroom).locked
              ? baseForm.study_plan
              : (currentSelfForm.study_plan || baseForm.study_plan),
            photo_path: baseForm.photo_path,
          };
          lastSyncedJsonRef.current = baseJson;
          setSelfForm(mergedLive);
        } else {
          lastSyncedJsonRef.current = baseJson;
          setSelfForm(baseForm);
          try {
            localStorage.setItem(draftKey, baseJson);
          } catch {
            // ignore storage errors
          }
        }
      } else {
        let mergedForm = baseForm;
        try {
          const rawDraft = localStorage.getItem(draftKey);
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft);
            if (parsed && parsed.memberId === data.myMember.id) {
              mergedForm = {
                ...baseForm,
                ...parsed,
                // Never let local draft overwrite officially locked identity fields
                prefix: baseForm.prefix,
                full_name: baseForm.full_name,
                student_id: baseForm.student_id,
                student_no: baseForm.student_no,
                classroom: baseForm.classroom,
                photo_path: baseForm.photo_path,
                study_plan: getStudyPlanConfig(baseForm.classroom).locked
                  ? baseForm.study_plan
                  : (parsed.study_plan || baseForm.study_plan),
              };
            }
          }
        } catch {
          // ignore corrupt draft
        }
        lastSyncedJsonRef.current = baseJson;
        setSelfForm(mergedForm);
      }

      const sid = data.myMember.student_id || extractStudentIdFromEmail(data.myMember.email);
      const room = data.myMember.classroom || 'ม.4/1';
      const photoKey = `${data.myMember.id}:${sid || ''}:${data.myMember.photo_path || ''}`;
      if ((sid || data.myMember.photo_path) && (!silent || lastPhotoKeyRef.current !== photoKey)) {
        lastPhotoKeyRef.current = photoKey;
        setPhotoLoading(true);
        callRecruitment({
          action: 'get_student_photo',
          memberId: data.myMember.id,
          student_id: sid,
          classroom: room,
          photo_path: data.myMember.photo_path || null,
        })
          .then((res) => setSelfPhoto(res))
          .catch(() => setSelfPhoto({ found: false }))
          .finally(() => setPhotoLoading(false));
      }
    } else {
      lastSyncedJsonRef.current = '';
      lastPhotoKeyRef.current = '';
      setSelfForm(null);
    }

    if (data.party) {
      const nextPartyForm = {
        party_name: data.party.party_name || '',
        slogan: data.party.slogan || '',
        ideology: data.party.ideology || '',
        policies: Array.isArray(data.party.policies) && data.party.policies.length > 0
          ? data.party.policies
          : [{ title: '', detail: '' }],
      };
      const partyChanged = lastPartyIdRef.current !== data.party.id;
      if (!silent || !partyFormDirtyRef.current || !partyFormRef.current || partyChanged) {
        setPartyForm(nextPartyForm);
        partyFormDirtyRef.current = false;
      }
      lastPartyIdRef.current = data.party.id;
    } else {
      lastPartyIdRef.current = null;
      partyFormDirtyRef.current = false;
      setPartyForm(null);
    }
  }, []);

  const loadMyState = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setMyStateError('');
    }
    try {
      const data = await callRecruitment({ action: 'my_state' }, { requireAuth: true });
      applyMyStateData(data, { silent });
    } catch (err) {
      if (!silent) {
        setMyStateError(err.message || 'ไม่สามารถโหลดข้อมูลบัญชีได้ กรุณาลองใหม่อีกครั้ง');
        showNotice('error', err.message);
      }
    }
  }, [applyMyStateData]);

  useEffect(() => {
    try { localStorage.removeItem('swsc_oauth_return'); } catch { /* ignore */ }
    let mounted = true;
    (async () => {
      setLoading(true);
      await loadPublic();
      const { data: { session: initial } } = await supabase.auth.getSession();
      if (!mounted) return;
      setSession(initial);
      setAuthReady(true);
      if (initial && isValidSchoolEmail(initial.user?.email, ALLOWED_EMAIL_DOMAIN)) {
        setViewMode('workspace');
        setCreateForm((prev) => ({
          ...prev,
          full_name: prev.full_name || initial.user.user_metadata?.full_name || '',
          student_id: prev.student_id || extractStudentIdFromEmail(initial.user.email),
        }));
        await loadMyState();
      }
      setLoading(false);
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession && isValidSchoolEmail(nextSession.user?.email, ALLOWED_EMAIL_DOMAIN)) {
        setViewMode('workspace');
        setCreateForm((prev) => ({
          ...prev,
          full_name: prev.full_name || nextSession.user.user_metadata?.full_name || '',
          student_id: prev.student_id || extractStudentIdFromEmail(nextSession.user.email),
        }));
        loadMyState();
      } else if (!nextSession) {
        setMyState(null);
        setViewMode('landing');
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadPublic, loadMyState]);

  useEffect(() => {
    const unsubscribe = subscribeRecruitmentSync(supabase, {
      onSync: async (payload) => {
        const currentSession = sessionRef.current;
        const currentEmail = String(currentSession?.user?.email || '').trim().toLowerCase();
        const schoolAuthed = Boolean(currentSession && isValidSchoolEmail(currentEmail, allowedDomainRef.current));
        if (payload?.scope === 'settings' || !myStateRef.current?.party) {
          await loadPublic({ silent: true });
        }
        if (schoolAuthed) {
          await loadMyState({ silent: true });
        }
      },
      onStatusChange: (status) => {
        setSyncStatus(status);
      },
    });
    return unsubscribe;
  }, [loadPublic, loadMyState]);

  const handleGoogleSignIn = () => {
    setNotice(null);
    setShowSignInModal(true);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setMyState(null);
    setViewMode('landing');
    showNotice('info', 'ออกจากระบบเรียบร้อยแล้ว');
  };

  const party = myState?.party || null;
  const myMember = myState?.myMember || null;
  const members = useMemo(() => myState?.members || [], [myState?.members]);
  const viewingMember = useMemo(
    () => (viewingMemberId ? members.find((m) => m.id === viewingMemberId) || null : null),
    [viewingMemberId, members],
  );

  const isLeader = Boolean(myMember?.is_leader || (party && party.leader_auth_user_id === session?.user?.id));
  const isEditable = Boolean(party && ['draft', 'revision_requested'].includes(party.status));
  const isMyMemberLocked = isMemberSubmittedLocked(myMember);
  const canEditMyForm = Boolean(isEditable && !isMyMemberLocked);
  const returnedDocKeys = useMemo(() => getReturnedDocKeys(myMember), [myMember]);
  const isMyReturned = Boolean(myMember?.member_status === 'revision_requested' || returnedDocKeys.length > 0);

  const liveMergedMember = useMemo(() => {
    if (!myMember) return null;
    if (!selfForm) return myMember;
    return {
      ...myMember,
      ...selfForm,
      position_label: POSITION_MAP[selfForm.position_key]?.label || myMember.position_label,
    };
  }, [myMember, selfForm]);

  const myCompleteness = useMemo(
    () => (liveMergedMember ? getMemberCompleteness(liveMergedMember, minGpax) : { complete: false, submitted: false, missing: [] }),
    [liveMergedMember, minGpax],
  );

  const step1Missing = useMemo(() => {
    if (!selfForm) return ['ข้อมูลส่วนตัว'];
    const missing = [];
    if (!String(selfForm.nickname || '').trim()) missing.push('ชื่อเล่น');
    const sp = getStudyPlanConfig(selfForm.classroom);
    const hasPlan = sp.locked ? Boolean(sp.fixedPlan) : Boolean(selfForm.study_plan);
    if (!hasPlan) missing.push('แผนการเรียน');
    const gpaxStr = String(selfForm.gpax ?? '').trim();
    const gpaxNum = gpaxStr === '' ? NaN : Number(gpaxStr);
    if (!Number.isFinite(gpaxNum) || gpaxNum < minGpax || gpaxNum > 4) {
      missing.push(`เกรดเฉลี่ยสะสม GPAX (ต้อง ≥ ${minGpax.toFixed(2)})`);
    }
    if (!String(selfForm.birth_date || '').trim()) missing.push('วัน/เดือน/ปีเกิด');
    if (!String(selfForm.nationality || '').trim()) missing.push('สัญชาติ');
    if (!String(selfForm.religion || '').trim()) missing.push('ศาสนา');
    if (String(selfForm.phone || '').replace(/\D/g, '').length < 9) missing.push('เบอร์โทรศัพท์ (9–10 หลัก)');
    if (!POSITION_MAP[selfForm.position_key]) missing.push('ตำแหน่งในพรรค');
    return missing;
  }, [selfForm, minGpax]);

  const step1Done = step1Missing.length === 0;
  const step2Done = Boolean(
    selfForm?.student_signature_data
    && selfForm?.guardian_consent_accepted
    && hasOnlineGuardianConsent(liveMergedMember),
  );
  const step3Done = Boolean(myMember?.doc_grade_path && myMember?.doc_conduct_path);
  const step4Done = Boolean(isMyMemberLocked);

  const syncSelfFormToServer = useCallback(async (formSnapshot) => {
    if (!formSnapshot || !formSnapshot.memberId || !canEditMyForm) return true;
    const json = JSON.stringify(formSnapshot);
    if (json === lastSyncedJsonRef.current) return true;
    setSaveState('saving');
    try {
      const res = await callRecruitment({ action: 'upsert_member', ...formSnapshot });
      lastSyncedJsonRef.current = json;
      setMyState(res);
      publishLocalRecruitmentSync({
        scope: 'member',
        action: 'upsert_member',
        partyId: res?.party?.id || myStateRef.current?.party?.id || null,
        memberId: formSnapshot.memberId,
      });
      setSaveState('saved');
      setLastSavedAt(new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
      return true;
    } catch {
      setSaveState('error');
      return false;
    }
  }, [canEditMyForm]);

  // Tier 1 (instant localStorage) + Tier 2 (debounced 1.5s Supabase autosave)
  useEffect(() => {
    if (!selfForm || !selfForm.memberId || !canEditMyForm) return undefined;
    try {
      localStorage.setItem(`swsc_apply_draft_${selfForm.memberId}`, JSON.stringify(selfForm));
    } catch {
      // ignore storage quota errors
    }
    const json = JSON.stringify(selfForm);
    if (json === lastSyncedJsonRef.current) return undefined;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      syncSelfFormToServer(selfForm);
    }, 1500);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [selfForm, canEditMyForm, syncSelfFormToServer]);

  const goToWizardStep = (nextStep) => {
    const clamped = Math.min(4, Math.max(1, nextStep));
    const allowReturnedQuickJump = isMyReturned && clamped < 4;
    if (clamped > wizardStep && !allowReturnedQuickJump) {
      if (clamped >= 2 && !step1Done) {
        showNotice('error', `กรุณากรอกข้อมูลในขั้นที่ 1 ให้ครบทุกช่องก่อนไปขั้นถัดไป — ยังขาด: ${step1Missing.join(', ')}`);
        return;
      }
      if (clamped >= 3 && !step2Done) {
        showNotice('error', 'กรุณาลงลายเซ็นนักเรียนและให้ผู้ปกครองกรอกข้อมูลพร้อมลงลายเซ็นในขั้นที่ 2 ให้เรียบร้อยก่อนไปขั้นถัดไป');
        return;
      }
      if (clamped >= 4 && !step3Done) {
        showNotice('error', 'กรุณาอัปโหลดเอกสารบังคับให้ครบทั้ง 2 ฉบับ (ปพ.6 และหลักฐานคุณลักษณะฯ) ในขั้นที่ 3 ก่อนไปขั้นตรวจสอบและส่ง');
        return;
      }
    }
    if (clamped === 4 && !allowReturnedQuickJump) {
      // Keep Step 4 gated even when jumping from Step 2/3 if required items are incomplete
      if (!step1Done) {
        showNotice('error', `กรุณากรอกข้อมูลในขั้นที่ 1 ให้ครบทุกช่องก่อนไปขั้นถัดไป — ยังขาด: ${step1Missing.join(', ')}`);
        return;
      }
      if (!step2Done) {
        showNotice('error', 'กรุณาลงลายเซ็นนักเรียนและให้ผู้ปกครองกรอกข้อมูลพร้อมลงลายเซ็นในขั้นที่ 2 ให้เรียบร้อยก่อนไปขั้นถัดไป');
        return;
      }
      if (!step3Done) {
        showNotice('error', 'กรุณาอัปโหลดเอกสารบังคับให้ครบทั้ง 2 ฉบับ (ปพ.6 และหลักฐานคุณลักษณะฯ) ในขั้นที่ 3 ก่อนไปขั้นตรวจสอบและส่ง');
        return;
      }
    } else if (clamped === 4 && (!step1Done || !step2Done || !step3Done)) {
      if (!step1Done) {
        showNotice('error', `กรุณากรอกข้อมูลในขั้นที่ 1 ให้ครบทุกช่องก่อนไปขั้นตรวจสอบและส่ง — ยังขาด: ${step1Missing.join(', ')}`);
        return;
      }
      if (!step2Done) {
        showNotice('error', 'กรุณาลงลายเซ็นนักเรียนและให้ผู้ปกครองกรอกข้อมูลพร้อมลงลายเซ็นในขั้นที่ 2 ให้เรียบร้อยก่อนไปขั้นตรวจสอบและส่ง');
        return;
      }
      showNotice('error', 'กรุณาอัปโหลดเอกสารบังคับให้ครบทั้ง 2 ฉบับ (ปพ.6 และหลักฐานคุณลักษณะฯ) ในขั้นที่ 3 ก่อนไปขั้นตรวจสอบและส่ง');
      return;
    }
    if (selfForm && canEditMyForm) {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      syncSelfFormToServer(selfForm);
    }
    setWizardStep(clamped);
    wizardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitMyApplication = async () => {
    if (!selfForm || !myMember) return;
    setBusy(true);
    setNotice(null);
    try {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      const synced = await syncSelfFormToServer(selfForm);
      if (!synced) throw new Error('บันทึกข้อมูลล่าสุดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      const res = await callRecruitment({ action: 'submit_member' });
      try { localStorage.removeItem(`swsc_apply_draft_${myMember.id}`); } catch { /* ignore */ }
      applyMyStateData(res, { silent: false });
      publishLocalRecruitmentSync({
        scope: 'member',
        action: 'submit_member',
        partyId: res?.party?.id || party?.id || null,
        memberId: myMember.id,
      });
      setSubmitConfirmOpen(false);
      setSaveState('saved');
      showNotice('success', 'ยืนยันและส่งใบสมัครส่วนตัวเรียบร้อยแล้ว! ใบสมัครของคุณถูกล็อกรอหัวหน้าพรรคยื่นส่งและ คณะกรรมการสภานักเรียน ตรวจสอบ');
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const validation = useMemo(
    () => (party ? validatePartySubmission(party, members, settings) : null),
    [party, members, settings],
  );

  const handleCreateParty = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const data = await callRecruitment({
        action: 'create_party',
        ...createForm,
        policies: [],
      });
      applyMyStateData(data, { silent: false });
      sessionStorage.removeItem('swsc_join_code');
      publishLocalRecruitmentSync({
        scope: 'party',
        action: 'create_party',
        partyId: data?.party?.id || null,
        memberId: data?.myMember?.id || null,
      });
      setWorkspaceTab('party');
      showNotice('success', `สร้างพรรค "${data.party?.party_name}" เรียบร้อยแล้ว! คัดลอกลิงก์เชิญส่งให้เพื่อนอีก ${targetCount - 1} คนได้เลย`);
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinParty = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const data = await callRecruitment({
        action: 'join_party',
        invite_code: joinCodeInput.trim().toUpperCase(),
      });
      sessionStorage.removeItem('swsc_join_code');
      applyMyStateData(data, { silent: false });
      publishLocalRecruitmentSync({
        scope: 'party',
        action: 'join_party',
        partyId: data?.party?.id || null,
        memberId: data?.myMember?.id || null,
      });
      setWorkspaceTab('me');
      showNotice('success', 'เข้าร่วมพรรคเรียบร้อยแล้ว กรุณากรอกใบสมัครและอัปโหลดเอกสารทั้ง 3 รายการ');
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDocUpload = async (memberId, docType, file) => {
    if (!file) return;

    if (memberId === myMember?.id && selfForm) {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      const flushed = await syncSelfFormToServer(selfForm);
      if (!flushed) {
        showNotice('error', 'บันทึกข้อมูลล่าสุดไม่สำเร็จ กรุณาลองใหม่อีกครั้งก่อนอัปโหลดเอกสาร');
        return;
      }
    }

    const latestMembers = myStateRef.current?.members || members;
    const target = latestMembers.find((m) => m.id === memberId) || myStateRef.current?.myMember || myMember;
    const rawGpax =
      memberId === myMember?.id && selfForm && selfForm.gpax !== '' && selfForm.gpax !== null && selfForm.gpax !== undefined
        ? Number(selfForm.gpax)
        : target?.gpax !== null && target?.gpax !== undefined && target?.gpax !== ''
          ? Number(target.gpax)
          : null;
    const expectedGpax = rawGpax !== null && Number.isFinite(rawGpax) ? rawGpax : null;

    if (docType === 'grade' && expectedGpax === null) {
      showNotice('error', 'กรุณากรอกและบันทึกเกรดเฉลี่ยสะสม (GPAX) ในขั้นที่ 1 ให้เรียบร้อยก่อนอัปโหลดใบแสดงผลการเรียน (ปพ.6)');
      return;
    }

    setUploadingKey(`${memberId}:${docType}`);
    setNotice(null);
    try {
      const { path, verification, state } = await uploadRecruitmentDoc({ memberId, docType, file, expectedGpax });
      if (docType === 'grade' || docType === 'conduct') {
        if (state) {
          applyMyStateData(state, { silent: true });
        } else {
          await loadMyState({ silent: true });
        }
        publishLocalRecruitmentSync({
          scope: 'member',
          action: 'verify_doc',
          partyId: party?.id || null,
          memberId,
        });
        if (verification?.message) {
          showNotice(verification.status === 'warning' ? 'warning' : 'success', verification.message);
        } else {
          showNotice('success', 'อัปโหลดเอกสารเรียบร้อยแล้ว');
        }
      } else if (docType === 'consent') {
        const verifyRes = await callRecruitment({
          action: 'verify_doc',
          memberId,
          docType: 'consent',
          path,
        });
        if (verifyRes?.state) {
          applyMyStateData(verifyRes.state, { silent: true });
        } else {
          await loadMyState({ silent: true });
        }
        publishLocalRecruitmentSync({
          scope: 'member',
          action: 'verify_doc',
          partyId: party?.id || null,
          memberId,
        });
        if (verifyRes?.verification?.message) {
          showNotice(verifyRes.verification.status === 'warning' ? 'warning' : 'success', verifyRes.verification.message);
        } else {
          showNotice('success', 'อัปโหลดหนังสือยินยอมผู้ปกครองเรียบร้อยแล้ว');
        }
      } else if (docType === 'photo') {
        const basePayload = memberId === myMember?.id && selfForm
          ? selfForm
          : {
              memberId,
              prefix: target?.prefix || 'นาย',
              full_name: target?.full_name || '',
              nickname: target?.nickname || '',
              student_id: target?.student_id || '',
              classroom: target?.classroom || '',
              study_plan: target?.study_plan || '',
              birth_date: target?.birth_date || null,
              nationality: target?.nationality || 'ไทย',
              religion: target?.religion || 'พุทธ',
              experience: target?.experience || '',
              is_special_room: Boolean(target?.is_special_room),
              special_room_or_club: target?.special_room_or_club || '',
              gpax: expectedGpax ?? target?.gpax,
              phone: target?.phone || '',
              position_key: target?.position_key || 'academic',
            };
        const res = await callRecruitment({
          action: 'upsert_member',
          ...basePayload,
          photo_path: path,
        });
        applyMyStateData(res, { silent: true });
        publishLocalRecruitmentSync({
          scope: 'member',
          action: 'upsert_member',
          partyId: party?.id || null,
          memberId,
        });
        showNotice('success', 'อัปโหลดรูปถ่าย 1.5 นิ้วเรียบร้อยแล้ว');
      }
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setUploadingKey('');
    }
  };

  const handleViewDoc = async (memberId, path) => {
    try {
      const { signedUrl } = await callRecruitment({ action: 'get_doc_url', memberId, path });
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showNotice('error', err.message);
    }
  };

  const handleSaveParty = async (e) => {
    e.preventDefault();
    if (!partyForm) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await callRecruitment({ action: 'update_party', ...partyForm });
      partyFormDirtyRef.current = false;
      applyMyStateData(res, { silent: false });
      publishLocalRecruitmentSync({
        scope: 'party',
        action: 'update_party',
        partyId: res?.party?.id || party?.id || null,
        memberId: null,
      });
      showNotice('success', 'บันทึกข้อมูลและนโยบายพรรคเรียบร้อยแล้ว');
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (member) => {
    const label = member.id === myMember?.id
      ? 'คุณต้องการออกจากพรรคนี้ใช่หรือไม่?'
      : `ต้องการลบ "${member.full_name || member.email}" ออกจากพรรคใช่หรือไม่?`;
    if (!window.confirm(label)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await callRecruitment({ action: 'remove_member', memberId: member.id });
      applyMyStateData(res, { silent: false });
      publishLocalRecruitmentSync({
        scope: 'member',
        action: 'remove_member',
        partyId: party?.id || null,
        memberId: member.id,
      });
      showNotice('info', 'อัปเดตรายชื่อสมาชิกพรรคเรียบร้อยแล้ว');
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteParty = async () => {
    if (!party) return;
    const ok = window.confirm(
      `ยืนยันลบพรรค "${party.party_name}" ใช่หรือไม่?\n\nการลบพรรคจะลบรายชื่อสมาชิกทั้งหมด (${members.length} คน) และเอกสารที่อัปโหลดไว้ในพรรคนี้ออกทั้งหมด และไม่สามารถกู้คืนได้`,
    );
    if (!ok) return;
    const deletedPartyId = party.id;
    setBusy(true);
    setNotice(null);
    try {
      const data = await callRecruitment({ action: 'delete_party' });
      applyMyStateData(data, { silent: false });
      setSelfPhoto(null);
      publishLocalRecruitmentSync({
        scope: 'all',
        action: 'delete_party',
        partyId: deletedPartyId,
        memberId: null,
      });
      showNotice('info', `ลบพรรค "${party.party_name}" เรียบร้อยแล้ว คุณสามารถสร้างพรรคใหม่หรือเข้าร่วมพรรคอื่นได้ทันที`);
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitParty = async () => {
    if (!window.confirm(`ยืนยันส่งใบสมัครพรรค "${party?.party_name}" (ครบ ${targetCount} คน) ให้ คณะกรรมการสภานักเรียน ตรวจสอบใช่หรือไม่?\nหลังส่งแล้วจะแก้ไขไม่ได้จนกว่า คณะกรรมการสภานักเรียน จะส่งกลับให้แก้ไข`)) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await callRecruitment({ action: 'submit_party' });
      applyMyStateData(res, { silent: false });
      publishLocalRecruitmentSync({
        scope: 'party',
        action: 'submit_party',
        partyId: res?.party?.id || party?.id || null,
        memberId: null,
      });
      showNotice('success', 'ส่งใบสมัครพรรคเรียบร้อยแล้ว! คณะกรรมการสภานักเรียน จะตรวจสอบคุณสมบัติและเอกสารของสมาชิกทุกคนต่อไป');
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const copyInviteLink = async () => {
    if (!party?.invite_code) return;
    const link = `${window.location.origin}${import.meta.env.BASE_URL}apply/?join=${party.invite_code}&openExternalBrowser=1`;
    await navigator.clipboard.writeText(link);
    showNotice('success', `คัดลอกลิงก์เชิญพรรค (${party.invite_code}) แล้ว! ส่งให้เพื่อนในพรรคกดเข้าร่วมได้เลย`);
  };

  // Auto-load student's own attachments (ปพ.6 -> ใบรับรองความประพฤติ) for Step 4 inline preview & print
  useEffect(() => {
    if (!myMember?.id) return undefined;
    let alive = true;
    loadMemberAttachmentPages(myMember, { isAdmin: false })
      .then((pages) => {
        if (alive) setSelfAttachments(pages);
      })
      .catch(() => {
        if (alive) setSelfAttachments([]);
      });
    return () => { alive = false; };
  }, [myMember?.id, myMember?.doc_grade_path, myMember?.doc_conduct_path]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenMyPrint = async () => {
    if (!myMember || !selfForm || !party) return;
    setPrintBusy('single');
    setNotice(null);
    try {
      const [photo, attachments] = await Promise.all([
        selfPhoto
          ? Promise.resolve(selfPhoto)
          : callRecruitment({
              action: 'get_student_photo',
              memberId: myMember.id,
              student_id: selfForm.student_id,
              classroom: selfForm.classroom,
              photo_path: selfForm.photo_path || null,
            }).catch(() => ({ found: false })),
        loadMemberAttachmentPages(myMember, { isAdmin: false }).catch(() => selfAttachments),
      ]);
      if (!selfPhoto) setSelfPhoto(photo);
      setSelfAttachments(attachments);
      setPrintApp({
        mode: 'single',
        member: {
          ...myMember,
          ...selfForm,
          position_label: POSITION_MAP[selfForm.position_key]?.label || myMember.position_label,
        },
        party,
        photoData: photo,
        attachments,
      });
    } finally {
      setPrintBusy('');
    }
  };

  const handleOpenRosterPrint = () => {
    if (!party) return;
    setPrintApp({
      mode: 'roster',
      party,
      members,
      targetCount,
    });
  };

  const handleOpenBundlePrint = async () => {
    if (!party) return;
    setPrintBusy('bundle');
    setNotice(null);
    try {
      const photoMap = {};
      const attachmentsMap = {};
      const chunkSize = 5;
      for (let i = 0; i < members.length; i += chunkSize) {
        const batch = members.slice(i, i + chunkSize);
        const results = await Promise.all(
          batch.map((m) =>
            Promise.all([
              callRecruitment({
                action: 'get_student_photo',
                memberId: m.id,
                student_id: m.student_id,
                classroom: m.classroom,
                photo_path: m.photo_path || null,
              }).catch(() => ({ found: false })),
              loadMemberAttachmentPages(m, { isAdmin: false }).catch(() => []),
            ]),
          ),
        );
        batch.forEach((m, idx) => {
          photoMap[m.id] = results[idx][0];
          attachmentsMap[m.id] = results[idx][1];
        });
      }
      setPrintApp({
        mode: 'bundle',
        party,
        members,
        photoMap,
        attachmentsMap,
        targetCount,
      });
    } catch (err) {
      showNotice('error', err.message || 'เตรียมชุดใบสมัครไม่สำเร็จ');
    } finally {
      setPrintBusy('');
    }
  };

  const homeUrl = `${import.meta.env.BASE_URL || '/'}`;
  const showCompactHeader = Boolean(session && viewMode === 'workspace' && isSchoolUser && myState?.eligible !== false);

  if (!authReady || (loading && !settingsLoaded)) {
    return (
      <div className="pf-public apply-root">
        <PublicNavigation activeHref="apply/" />
        <LoadingScreen
          fullscreen
          title="กำลังเข้าสู่ระบบรับสมัคร..."
          subtitle="กำลังตรวจสอบสถานะการรับสมัครและสิทธิ์การเข้าถึง กรุณารอสักครู่"
        />
      </div>
    );
  }

  return (
    <div className="pf-public apply-root">
      <PublicNavigation activeHref="apply/" />

      {/* ── Royal Hero Banner (full before login / landing) OR Compact Header (after login workspace) ── */}
      {showCompactHeader ? (
        <header className="apply-compact-hero">
          <div className="apply-compact-inner">
            <div className="apply-compact-user">
              <span className="apply-compact-name">
                {myMember?.full_name ? `${myMember.prefix}${myMember.full_name}` : userEmail}
              </span>
              {myMember?.classroom && (
                <span className="apply-compact-room">{myMember.classroom}</span>
              )}
            </div>
            <div className="apply-compact-actions">
              <span
                className={`apply-sync-pill ${syncStatus === 'SUBSCRIBED' ? 'is-live' : 'is-polling'}`}
                data-testid="applicant-sync-status"
                title={syncStatus === 'SUBSCRIBED' ? 'ซิงก์ข้อมูลแบบเรียลไทม์พร้อมใช้งาน' : 'ซิงก์ข้อมูลอัตโนมัติ'}
              >
                {syncStatus === 'SUBSCRIBED' ? '● ซิงก์สดพร้อมใช้งาน' : '● ซิงก์ข้อมูลล่าสุด'}
              </span>
              <button
                type="button"
                className="apply-compact-btn"
                onClick={handleSignOut}
              >
                <LogOut size={13} /> ออก
              </button>
            </div>
          </div>
        </header>
      ) : (
      <section className="apply-hero">
        <div className="apply-hero-inner">
          <img
            src={`${homeUrl}all-logos.png`}
            alt="ตราสัญลักษณ์โรงเรียนสรรพวิทยาคมและสภานักเรียน SWSC"
            className="apply-hero-logos"
          />
          <div className="apply-eyebrow">
            <Award size={14} /> SWSC · STUDENT COUNCIL {ACADEMIC_YEAR}
          </div>
          <h1>รับสมัครคณะกรรมการสภานักเรียน <span>ปีการศึกษา {ACADEMIC_YEAR}</span></h1>
          <p>
            เปิดรับสมัครนักเรียนชั้นมัธยมศึกษาปีที่ 4 รวมกลุ่มจัดตั้งพรรคครบ <strong>{targetCount} คน</strong> ตามโครงสร้าง 16 ตำแหน่ง
            อ้างอิงระเบียบโรงเรียนสรรพวิทยาคมว่าด้วยสภานักเรียนฯ พ.ศ. 2561 (ฉบับแก้ไข พ.ศ. 2569)
          </p>

          <div className="apply-hero-cta">
            {!session ? (
              <button type="button" className="btn-gold" disabled={busy || loading} onClick={handleGoogleSignIn}>
                <LogIn size={17} /> เข้าสู่ระบบด้วย Gmail โรงเรียน (@{allowedDomain})
              </button>
            ) : isSchoolUser && myState?.eligible !== false ? (
              <button
                type="button"
                className="btn-gold"
                onClick={() => setViewMode(viewMode === 'workspace' ? 'landing' : 'workspace')}
              >
                <Users size={17} /> {viewMode === 'workspace' ? 'ดูเงื่อนไขและโครงสร้างการสมัคร' : 'เข้าสู่หน้าจัดการพรรคของฉัน'}
              </button>
            ) : (
              <button type="button" className="btn-gold" onClick={handleSignOut}>
                <LogOut size={17} /> เปลี่ยนบัญชีเป็น @{allowedDomain}
              </button>
            )}
          </div>

          <div className="apply-hero-meta">
            <span className={`apply-status-badge ${!settingsLoaded ? 'loading' : isUpcoming ? 'upcoming' : isRegOpen ? 'open' : 'closed'}`}>
              {!settingsLoaded
                ? '● กำลังตรวจสอบสถานะรับสมัคร...'
                : isUpcoming
                  ? `● เตรียมเปิดรับสมัคร (${openDateLabel}${closeDateLabel ? ` – ${closeDateLabel}` : ''})`
                  : isRegOpen
                    ? '● กำลังเปิดรับสมัคร'
                    : '● ปิดรับสมัครแล้ว'}
            </span>
            <span>เกณฑ์หลัก: <strong>ม.4</strong> • ครบ <strong>{targetCount} คน/พรรค</strong> • <strong>GPAX ≥ {minGpax.toFixed(2)}</strong></span>
            <span>เข้าสู่ระบบด้วย <strong>@{allowedDomain}</strong> (1 คน สังกัดได้ 1 พรรค)</span>
          </div>

          {settings.announcement_note && (
            <div style={{ marginTop: 12, padding: '8px 16px', borderRadius: 999, background: '#fffbeb', border: '1px solid #fcd34d', fontSize: 13.5, color: '#92400e', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Megaphone size={15} style={{ flexShrink: 0 }} />
              <span>{settings.announcement_note}</span>
            </div>
          )}

          {countdown && !countdown.expired && !countdown.noTarget && Boolean(settings.is_open ?? true) && (
            <div className="apply-countdown-wrap" aria-label={countdown.phase === 'upcoming' ? 'นับถอยหลังวันเปิดรับสมัคร' : 'นับถอยหลังวันปิดรับสมัคร'}>
              <div className="apply-countdown-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Clock size={14} style={{ flexShrink: 0 }} />
                <span>
                  {countdown.phase === 'upcoming'
                    ? `เหลืออีกกี่วันถึงจะเปิดรับสมัคร • เปิดรับ ${openDateLabel}${closeDateLabel ? ` – ${closeDateLabel}` : ''}`
                    : `เหลือเวลาปิดรับสมัคร • ปิดรับ ${closeDateLabel}`}
                </span>
              </div>
              <div className="apply-countdown">
                <div className="apply-countdown-box"><strong>{countdown.days}</strong><span>วัน</span></div>
                <div className="apply-countdown-box"><strong>{String(countdown.hours).padStart(2, '0')}</strong><span>ชั่วโมง</span></div>
                <div className="apply-countdown-box"><strong>{String(countdown.mins).padStart(2, '0')}</strong><span>นาที</span></div>
                <div className="apply-countdown-box"><strong>{String(countdown.secs).padStart(2, '0')}</strong><span>วินาที</span></div>
              </div>
            </div>
          )}
        </div>
      </section>
      )}

      <main className="apply-main">
        {/* Invite link banner when not logged in */}
        {!session && joinCodeInput && (
          <div className="apply-invite-banner">
            <div>
              <strong>คุณได้รับคำเชิญให้เข้าร่วมพรรค (รหัส: {joinCodeInput})</strong>
              <div style={{ fontSize: 13.5, marginTop: 2 }}>
                กรุณาเข้าสู่ระบบด้วยอีเมลโรงเรียน <code>@{allowedDomain}</code> เพื่อเข้าร่วมพรรคและกรอกข้อมูลของคุณ
              </div>
            </div>
            <button type="button" className="btn-purple" onClick={handleGoogleSignIn}>
              <LogIn size={15} /> เข้าสู่ระบบเพื่อเข้าร่วมพรรค
            </button>
          </div>
        )}

        {/* Signed-in user bar (only shown when full hero is visible) */}
        {session && !showCompactHeader && (
          <div className="apply-user-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 14 }}>
              <span className="pill pill-purple">เข้าสู่ระบบแล้ว</span>
              <strong style={{ color: '#2d1046' }}>{userEmail}</strong>
              {party && <span className="pill pill-amber">พรรค {party.party_name}</span>}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isSchoolUser && (
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: '6px 14px', fontSize: 13 }}
                  onClick={() => setViewMode(viewMode === 'workspace' ? 'landing' : 'workspace')}
                >
                  {viewMode === 'workspace' ? 'ดูเงื่อนไข/โครงสร้าง' : 'ไปหน้าจัดการพรรค'}
                </button>
              )}
              <button type="button" className="btn-danger-soft" onClick={handleSignOut}>
                <LogOut size={14} /> ออกจากระบบ
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={() => setNotice(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(15, 10, 26, 0.58)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(440px, 100%)',
                background: '#ffffff',
                borderRadius: 20,
                padding: '24px 22px 20px',
                boxShadow: '0 24px 64px rgba(15, 10, 26, 0.32)',
                border: `2px solid ${
                  notice.type === 'error' ? '#fecdd3'
                    : notice.type === 'warning' ? '#fde68a'
                    : notice.type === 'success' ? '#a7f3d0'
                    : '#e9d5ff'
                }`,
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  margin: '0 auto 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background:
                    notice.type === 'error' ? '#ffe4e6'
                      : notice.type === 'warning' ? '#fef3c7'
                      : notice.type === 'success' ? '#d1fae5'
                      : '#f3e8ff',
                  color:
                    notice.type === 'error' ? '#be123c'
                      : notice.type === 'warning' ? '#b45309'
                      : notice.type === 'success' ? '#047857'
                      : '#6b21a8',
                }}
              >
                {notice.type === 'success' ? <CheckCircle2 size={28} /> : <AlertCircle size={28} />}
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#18181b' }}>
                {notice.type === 'error' ? 'ไม่สามารถดำเนินการได้'
                  : notice.type === 'warning' ? 'แจ้งเตือนสำคัญ'
                  : notice.type === 'success' ? 'ดำเนินการเรียบร้อย'
                  : 'แจ้งเพื่อทราบ'}
              </h3>
              <p style={{ margin: '0 0 18px', fontSize: 14.5, lineHeight: 1.65, color: '#3f3f46', wordBreak: 'break-word' }}>
                {notice.text}
              </p>
              <button
                type="button"
                className="btn-purple"
                style={{ width: '100%', justifyContent: 'center', padding: '11px 18px', fontSize: 15 }}
                onClick={() => setNotice(null)}
              >
                ตกลง
              </button>
            </div>
          </div>
        )}

        {/* Wrong Email Domain Warning */}
        {authReady && session && !isSchoolUser && (
          <section className="apply-card" style={{ borderColor: '#fda4af', background: '#fff1f2' }}>
            <h2 className="apply-card-title" style={{ background: '#be123c' }}>
              <AlertCircle size={18} /> อีเมลนี้ไม่ใช่อีเมลโรงเรียนสรรพวิทยาคม
            </h2>
            <p className="apply-card-sub" style={{ color: '#881337' }}>
              คุณเข้าสู่ระบบด้วย <strong>{userEmail}</strong> — ระบบรับสมัครอนุญาตเฉพาะบัญชี <strong>@{allowedDomain}</strong> เท่านั้น
            </p>
            <button type="button" className="btn-purple" onClick={handleSignOut}>
              ออกจากระบบและเปลี่ยนบัญชีเป็น @{allowedDomain}
            </button>
          </section>
        )}

        {/* Not Eligible (Not in M.4 Roster) Warning */}
        {isSchoolUser && myState?.eligible === false && (
          <section className="apply-card" style={{ borderColor: '#fda4af', background: '#fff1f2' }}>
            <h2 className="apply-card-title" style={{ background: '#be123c' }}>
              <AlertCircle size={18} /> ไม่มีสิทธิลงสมัครรับเลือกตั้ง (เฉพาะนักเรียนชั้น ม.4 เท่านั้น)
            </h2>
            <p className="apply-card-sub" style={{ color: '#881337' }}>
              บัญชี <strong>{userEmail}</strong> ไม่อยู่ในรายชื่อนักเรียนชั้นมัธยมศึกษาปีที่ 4 โรงเรียนสรรพวิทยาคม ตามระเบียบข้อ 21 (5) จึงไม่สามารถสร้างพรรคหรือเข้าร่วมพรรคได้
            </p>
            <button type="button" className="btn-purple" onClick={handleSignOut}>
              <LogOut size={15} /> ออกจากระบบ / เปลี่ยนบัญชี Google
            </button>
          </section>
        )}

        {/* ── WORKSPACE VIEW (Authenticated @sappha.ac.th & Eligible M.4 ONLY) ── */}
        {isSchoolUser && myState?.eligible !== false && viewMode === 'workspace' && (
          !myState ? (
            <LoadingScreen
              title="กำลังตรวจสอบสิทธิ์และโหลดข้อมูลบัญชี..."
              subtitle="กำลังดึงข้อมูลพรรค ใบสมัคร และสถานะของคุณ"
              error={myStateError}
              onRetry={loadMyState}
            />
          ) : (
          <>
            {!party && !isRegOpen ? (
              <section className="apply-card" style={{ textAlign: 'center', padding: '36px 24px' }}>
                <div style={{ width: 64, height: 64, borderRadius: 20, margin: '0 auto 16px', background: isUpcoming ? '#fef3c7' : '#ffe4e6', color: isUpcoming ? '#b45309' : '#be123c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Clock size={32} />
                </div>
                <h2 style={{ margin: '0 0 8px', fontSize: 22, color: '#2d1046' }}>
                  {isUpcoming ? 'ยังไม่ถึงกำหนดเปิดรับสมัคร' : 'ปิดรับสมัครแล้วในขณะนี้'}
                </h2>
                <p style={{ margin: '0 auto 20px', maxWidth: 560, color: '#52525b', fontSize: 15, lineHeight: 1.7 }}>
                  {isUpcoming
                    ? `ระบบจะเปิดให้สร้างพรรคและกรอกใบสมัครตั้งแต่วันที่ ${openDateLabel}${closeDateLabel ? ` ถึง ${closeDateLabel}` : ''} กรุณารอเวลาเปิดรับสมัครอย่างเป็นทางการ`
                    : 'ขณะนี้พ้นกำหนดระยะเวลาเปิดรับสมัครคณะกรรมการสภานักเรียนแล้ว ไม่สามารถสร้างพรรคหรือกรอกข้อมูลเพิ่มเติมได้'}
                </p>
                {isUpcoming && countdown && !countdown.expired && (
                  <div style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 22 }}>
                    {[
                      { val: countdown.days, label: 'วัน' },
                      { val: countdown.hours, label: 'ชั่วโมง' },
                      { val: countdown.mins, label: 'นาที' },
                      { val: countdown.secs, label: 'วินาที' },
                    ].map((unit) => (
                      <div key={unit.label} style={{ minWidth: 74, padding: '12px 14px', borderRadius: 14, background: '#faf5ff', border: '1px solid #e9dff2' }}>
                        <div style={{ fontSize: 24, fontWeight: 800, color: '#4a1270', lineHeight: 1.1 }}>
                          {String(unit.val ?? 0).padStart(2, '0')}
                        </div>
                        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>{unit.label}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-purple" onClick={() => setViewMode('landing')}>
                    ดูกำหนดการและรายละเอียดการรับสมัคร
                  </button>
                  <button type="button" className="btn-outline" onClick={handleSignOut}>
                    <LogOut size={15} /> ออกจากระบบ
                  </button>
                </div>
              </section>
            ) : !party ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 680, margin: '0 auto' }}>
                {/* Primary Card: Join Party (28 of 29 members) */}
                <section className="apply-card" style={{ borderColor: '#d8b4fe', boxShadow: '0 10px 30px rgba(74, 18, 112, 0.08)' }}>
                  <h2 className="apply-card-title"><UserPlus size={18} /> เข้าร่วมพรรคด้วยรหัสเชิญ</h2>
                  <p className="apply-card-sub">
                    หากหัวหน้าพรรคสร้างพรรคไว้แล้ว กรอกรหัสเชิญ (เช่น <code>SW70-XXXXXXXX</code>) หรือกดผ่านลิงก์เชิญจากหัวหน้าพรรคเพื่อเข้ากรอกใบสมัครของคุณ
                  </p>
                  <form onSubmit={handleJoinParty} className="form-grid">
                    <div className="form-field full">
                      <label>รหัสเชิญเข้าร่วมพรรค *</label>
                      <input
                        required
                        placeholder="SW70-XXXXXXXX"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        style={{ fontWeight: 700, fontSize: 16, letterSpacing: '1.2px', textTransform: 'uppercase' }}
                      />
                    </div>
                    <div className="form-field full">
                      <button type="submit" className="btn-purple" disabled={busy || !isRegOpen} style={{ width: '100%', justifyContent: 'center', padding: '12px 18px', fontSize: 15 }}>
                        <UserPlus size={17} /> เข้าร่วมพรรค
                      </button>
                    </div>
                  </form>
                  <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 12, background: '#faf5ff', fontSize: 13.5, color: '#52525b' }}>
                    <strong>หมายเหตุ:</strong> ขอรับ <strong>ลิงก์เชิญ</strong> หรือ <strong>รหัสเชิญ</strong> จากหัวหน้าพรรคของคุณ (1 บัญชี <code>@{allowedDomain}</code> สามารถสังกัดได้เพียง 1 พรรคเท่านั้น)
                  </div>
                </section>

                {/* Secondary Collapsible Card: Create Party (Leader ONLY) */}
                <section className="apply-card" style={{ borderStyle: showCreateParty ? 'solid' : 'dashed', borderColor: '#e2d9ee', background: showCreateParty ? '#ffffff' : '#fcfaff' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 15.5, color: '#2d1046', display: 'flex', alignItems: 'center', gap: 7 }}>
                        <Plus size={17} style={{ color: '#b45309' }} /> สร้างพรรคใหม่ (สำหรับหัวหน้าพรรคเท่านั้น)
                      </div>
                      <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>
                        เฉพาะผู้สมัครตำแหน่งหัวหน้าพรรค 1 คนต่อพรรค เพื่อสร้างพรรคและรับลิงก์เชิญเพื่อนอีก {targetCount - 1} คน
                      </div>
                    </div>
                    <button
                      type="button"
                      className={showCreateParty ? 'btn-outline' : 'btn-gold'}
                      onClick={() => setShowCreateParty((prev) => !prev)}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {showCreateParty ? 'ซ่อนฟอร์มสร้างพรรค' : 'ฉันเป็นหัวหน้าพรรค — สร้างพรรคใหม่'}
                    </button>
                  </div>

                  {showCreateParty && (
                    <form onSubmit={handleCreateParty} className="form-grid" style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid #f1e9f9' }}>
                      <div className="form-field full">
                        <label>ชื่อพรรค *</label>
                        <input
                          required
                          placeholder="เช่น พรรคสรรพวิทย์ก้าวหน้า"
                          value={createForm.party_name}
                          onChange={(e) => setCreateForm({ ...createForm, party_name: e.target.value })}
                        />
                      </div>
                      <div className="form-field full">
                        <label>สโลแกนพรรค</label>
                        <input
                          placeholder="สโลแกนสั้นๆ ประจำพรรค"
                          value={createForm.slogan}
                          onChange={(e) => setCreateForm({ ...createForm, slogan: e.target.value })}
                        />
                      </div>
                      <div className="form-field full">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#6b21a8', background: '#faf5ff', border: '1px solid #e9dff2', borderRadius: 10, padding: '8px 12px' }}>
                          <Lock size={14} /> ข้อมูลหัวหน้าพรรคด้านล่างดึงจากรายชื่อ ม.4 ของโรงเรียนอัตโนมัติ (ไม่สามารถแก้ไขได้)
                        </div>
                      </div>
                      <div className="form-field">
                        <label>คำนำหน้า (ล็อกตามรายชื่อ)</label>
                        <input readOnly disabled value={createForm.prefix} />
                      </div>
                      <div className="form-field">
                        <label>ชื่อ-นามสกุล (ล็อกตามรายชื่อ)</label>
                        <input readOnly disabled value={createForm.full_name} />
                      </div>
                      <div className="form-field">
                        <label>เลขประจำตัวนักเรียน (ล็อกตามรายชื่อ)</label>
                        <input readOnly disabled value={createForm.student_id} />
                      </div>
                      <div className="form-field">
                        <label>ชั้น / ห้อง / เลขที่ (ล็อกตามรายชื่อ)</label>
                        <input readOnly disabled value={`${createForm.classroom}${createForm.student_no ? ` เลขที่ ${createForm.student_no}` : ''}`} />
                      </div>
                      <div className="form-field full">
                        <button type="submit" className="btn-gold" disabled={busy || !isRegOpen}>
                          <Plus size={16} /> สร้างพรรคและรับลิงก์เชิญสมาชิก
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            ) : (
              <>
                {/* Party Header Summary Card */}
                <section className="apply-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
                        <h2 style={{ margin: 0, fontSize: 22, color: '#2d1046' }}>
                          {party.party_number ? `เบอร์ ${party.party_number} • ` : ''}{party.party_name}
                        </h2>
                        <StatusPill status={party.status} map={PARTY_STATUS_META} />
                        {isLeader && <span className="pill pill-purple">หัวหน้าพรรค</span>}
                      </div>
                      {party.slogan && <div style={{ color: '#52525b', fontSize: 14.5 }}>“{party.slogan}”</div>}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" className="btn-outline" onClick={() => loadMyState()} disabled={busy}>
                        <RefreshCw size={14} /> รีเฟรชสถานะ
                      </button>
                      {isLeader && isEditable && (
                        <button type="button" className="btn-danger-soft" onClick={handleDeleteParty} disabled={busy}>
                          <Trash2 size={14} /> ลบพรรคนี้
                        </button>
                      )}
                    </div>
                  </div>

                  {party.review_note && (
                    <div className="notice-bar notice-error" style={{ marginTop: 14, marginBottom: 0 }}>
                      <span><strong>ความเห็นจาก คณะกรรมการสภานักเรียน:</strong> {party.review_note}</span>
                    </div>
                  )}

                  <div className="invite-box" style={{ marginTop: 16 }}>
                    <div>
                      <div style={{ fontSize: 12.5, color: '#52525b', fontWeight: 700 }}>รหัสเชิญสมาชิกเข้าร่วมพรรค</div>
                      <div className="invite-code">{party.invite_code}</div>
                    </div>
                    <button type="button" className="btn-gold" onClick={copyInviteLink}>
                      <Copy size={15} /> คัดลอกลิงก์เชิญเพื่อนเข้าพรรค
                    </button>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>
                      <span>ความคืบหน้าสมาชิกพรรค</span>
                      <span>{members.length} / {targetCount} คน</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${Math.min(100, (members.length / targetCount) * 100)}%` }} />
                    </div>
                  </div>
                </section>

                {/* 3 Clear Workspace Tabs */}
                <div className="apply-tabs">
                  <button type="button" className={`apply-tab ${workspaceTab === 'me' ? 'active' : ''}`} onClick={() => setWorkspaceTab('me')}>
                    <FileText size={16} />
                    <span>ใบสมัครของฉัน{isMyMemberLocked ? ' ✓' : ''}</span>
                  </button>
                  <button type="button" className={`apply-tab ${workspaceTab === 'party' ? 'active' : ''}`} onClick={() => setWorkspaceTab('party')}>
                    <Users size={16} />
                    <span>สมาชิกพรรค ({members.length}/{targetCount})</span>
                  </button>
                  <button type="button" className={`apply-tab ${workspaceTab === 'submit' ? 'active' : ''}`} onClick={() => setWorkspaceTab('submit')}>
                    <Send size={16} />
                    <span>{isLeader ? 'ส่งพรรค / PDF' : 'พิมพ์รวมเล่ม'}</span>
                  </button>
                </div>

                {/* ── TAB 1: PARTY INFO, INVITE & 29-MEMBER ROSTER ── */}
                {workspaceTab === 'party' && (
                  <>
                    <section className="apply-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                        <div>
                          <h3 className="apply-card-title" style={{ marginBottom: 4 }}>รายชื่อสมาชิกพรรค ({members.length} / {targetCount} คน)</h3>
                          <p className="apply-card-sub" style={{ margin: 0 }}>
                            {isLeader
                              ? 'แชร์ลิงก์เชิญหรือรหัสเชิญให้เพื่อนกดเข้าร่วมพรรคด้วยตนเอง • รายชื่อเรียงอัตโนมัติตามฝ่ายในคู่มือสภานักเรียน • หัวหน้าพรรคสามารถดูข้อมูล/ดูไฟล์เอกสาร และลบสมาชิกได้'
                              : 'รายชื่อสมาชิกทั้งหมดในพรรค (เรียงตามฝ่ายในคู่มือสภานักเรียน • แก้ไขข้อมูลของตนเองได้ที่แท็บ "ใบสมัครของฉัน")'}
                          </p>
                        </div>
                      </div>

                      <div className="table-wrap apply-members-desktop-table">
                        <table className="apply-table">
                          <thead>
                            <tr>
                              <th>ลำดับ</th>
                              <th>ชื่อ-นามสกุล / อีเมล</th>
                              <th>ห้อง / GPAX</th>
                              <th>ตำแหน่ง</th>
                              <th>เอกสาร 3 ชิ้น</th>
                              <th>สถานะ คณะกรรมการสภานักเรียน</th>
                              <th>จัดการ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {members.map((m, idx) => {
                              const comp = getMemberCompleteness(m, minGpax);
                              const isMemberReturned = m.member_status === 'revision_requested';
                              return (
                                <tr key={m.id} className={isMemberReturned ? 'is-returned' : undefined}>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <strong>{idx + 1}</strong>
                                  </td>
                                  <td>
                                    <div style={{ fontWeight: 700 }}>
                                      {m.full_name ? `${m.prefix}${m.full_name}` : <span style={{ color: '#9ca3af' }}>ยังไม่กรอกชื่อ</span>}
                                      {m.is_leader && <span className="pill pill-purple" style={{ marginLeft: 6 }}>หัวหน้าพรรค</span>}
                                    </div>
                                    <div style={{ fontSize: 12, color: '#52525b' }}>{m.email} {m.student_id ? `• ${m.student_id}` : ''}</div>
                                    {m.review_note && <div style={{ fontSize: 12, color: '#be123c', marginTop: 2 }}>หมายเหตุ: {m.review_note}</div>}
                                  </td>
                                  <td>
                                    <div>{m.classroom || '-'}</div>
                                    <div style={{ fontSize: 12, color: Number(m.gpax) >= minGpax ? '#047857' : '#be123c', fontWeight: 700 }}>
                                      GPAX: {m.gpax !== null && m.gpax !== undefined ? Number(m.gpax).toFixed(2) : '-'}
                                    </div>
                                  </td>
                                  <td>{m.position_label}</td>
                                  <td>
                                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                      {REQUIRED_DOCS.map((doc) => {
                                        const docStatus = m[doc.statusField] || 'pending';
                                        const hasDoc = Boolean(m[doc.field]) || (doc.key === 'consent' && hasOnlineGuardianConsent(m));
                                        if (docStatus === 'revision_requested') {
                                          return (
                                            <span key={doc.key} className="pill pill-rose">
                                              ↩ {doc.shortLabel} (ตีกลับแล้ว)
                                            </span>
                                          );
                                        }
                                        return (
                                          <span key={doc.key} className={`pill ${hasDoc ? 'pill-emerald' : 'pill-rose'}`}>
                                            {hasDoc ? '✓' : '✗'} {doc.shortLabel}
                                          </span>
                                        );
                                      })}
                                    </div>
                                    {!comp.complete && (
                                      <div style={{ fontSize: 11.5, color: '#be123c', marginTop: 3 }}>
                                        ขาด: {comp.missing.join(', ')}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                                      {isMemberReturned ? (
                                        <span className="pill pill-rose">ปลดล็อกให้แก้ไข</span>
                                      ) : (
                                        <span className={`pill ${comp.submitted ? 'pill-emerald' : 'pill-amber'}`}>
                                          {comp.submitted ? <><Lock size={12} /> ส่งใบสมัครแล้ว</> : 'กำลังกรอก'}
                                        </span>
                                      )}
                                      <StatusPill status={m.member_status} map={MEMBER_STATUS_META} />
                                    </div>
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                      {(isLeader || m.id === myMember?.id) && (
                                        <button
                                          type="button"
                                          className="btn-outline"
                                          style={{ padding: '5px 10px', fontSize: 12.5 }}
                                          onClick={() => setViewingMemberId(m.id)}
                                        >
                                          <Eye size={13} /> ดูข้อมูล
                                        </button>
                                      )}
                                      {isEditable && ((isLeader && !m.is_leader) || (!isLeader && m.id === myMember?.id)) && (
                                        <button
                                          type="button"
                                          className="btn-danger-soft"
                                          onClick={() => handleRemoveMember(m)}
                                        >
                                          <Trash2 size={13} /> {m.id === myMember?.id ? 'ออกจากพรรค' : 'ลบ'}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Member Card List (<= 768px) */}
                      <div className="apply-member-cards">
                        {members.map((m, idx) => {
                          const comp = getMemberCompleteness(m, minGpax);
                          const isMemberReturned = m.member_status === 'revision_requested';
                          return (
                            <div key={m.id} className={`apply-member-card${isMemberReturned ? ' is-returned' : ''}`}>
                              <div className="apply-member-card-top">
                                <div className="apply-member-card-rank">
                                  <span className="apply-member-num">#{idx + 1}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                  {isMemberReturned ? (
                                    <span className="pill pill-rose">ปลดล็อกให้แก้ไข</span>
                                  ) : (
                                    <span className={`pill ${comp.submitted ? 'pill-emerald' : 'pill-amber'}`}>
                                      {comp.submitted ? <><Lock size={11} /> ส่งแล้ว</> : 'กำลังกรอก'}
                                    </span>
                                  )}
                                  <StatusPill status={m.member_status} map={MEMBER_STATUS_META} />
                                </div>
                              </div>

                              <div className="apply-member-card-identity">
                                <div style={{ fontWeight: 700, fontSize: 15, color: '#2d1046' }}>
                                  {m.full_name ? `${m.prefix}${m.full_name}` : <span style={{ color: '#9ca3af' }}>ยังไม่กรอกชื่อ</span>}
                                  {m.is_leader && <span className="pill pill-purple" style={{ marginLeft: 6 }}>หัวหน้าพรรค</span>}
                                </div>
                                <div style={{ fontSize: 12.5, color: '#52525b', marginTop: 2 }}>
                                  {m.classroom || '-'} •{' '}
                                  <strong style={{ color: Number(m.gpax) >= minGpax ? '#047857' : '#be123c' }}>
                                    GPAX {m.gpax !== null && m.gpax !== undefined ? Number(m.gpax).toFixed(2) : '-'}
                                  </strong>
                                  {m.student_id ? ` • ${m.student_id}` : ''}
                                </div>
                                <div style={{ fontSize: 13, fontWeight: 600, color: '#4a1270', marginTop: 3 }}>
                                  {m.position_label}
                                </div>
                                {m.review_note && (
                                  <div style={{ fontSize: 12, color: '#be123c', marginTop: 4 }}>หมายเหตุ: {m.review_note}</div>
                                )}
                              </div>

                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                                {REQUIRED_DOCS.map((doc) => {
                                  const docStatus = m[doc.statusField] || 'pending';
                                  const hasDoc = Boolean(m[doc.field]) || (doc.key === 'consent' && hasOnlineGuardianConsent(m));
                                  if (docStatus === 'revision_requested') {
                                    return (
                                      <span key={doc.key} className="pill pill-rose">
                                        ↩ {doc.shortLabel} (ตีกลับแล้ว)
                                      </span>
                                    );
                                  }
                                  return (
                                    <span key={doc.key} className={`pill ${hasDoc ? 'pill-emerald' : 'pill-rose'}`}>
                                      {hasDoc ? '✓' : '✗'} {doc.shortLabel}
                                    </span>
                                  );
                                })}
                              </div>
                              {!comp.complete && (
                                <div style={{ fontSize: 12, color: '#be123c', marginTop: 6 }}>
                                  ขาด: {comp.missing.join(', ')}
                                </div>
                              )}

                              {((isLeader || m.id === myMember?.id)
                                || (isEditable && ((isLeader && !m.is_leader) || (!isLeader && m.id === myMember?.id)))) && (
                                <div className="apply-member-card-actions">
                                  {(isLeader || m.id === myMember?.id) && (
                                    <button
                                      type="button"
                                      className="btn-outline"
                                      style={{ flex: 1, justifyContent: 'center', fontSize: 13 }}
                                      onClick={() => setViewingMemberId(m.id)}
                                    >
                                      <Eye size={14} /> ดูข้อมูล
                                    </button>
                                  )}
                                  {isEditable && ((isLeader && !m.is_leader) || (!isLeader && m.id === myMember?.id)) && (
                                    <button
                                      type="button"
                                      className="btn-danger-soft"
                                      style={{ flex: 1, justifyContent: 'center', fontSize: 13 }}
                                      onClick={() => handleRemoveMember(m)}
                                    >
                                      <Trash2 size={14} /> {m.id === myMember?.id ? 'ออกจากพรรค' : 'ลบ'}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    {partyForm && (
                      <section className="apply-card">
                        <h3 className="apply-card-title"><Award size={18} /> ข้อมูลและนโยบายพรรค</h3>
                        <p className="apply-card-sub">
                          {isLeader ? 'หัวหน้าพรรคสามารถแก้ไขชื่อพรรค สโลแกน อุดมการณ์ และรายการนโยบายได้ที่นี่' : 'ข้อมูลและนโยบายของพรรค (แก้ไขได้โดยหัวหน้าพรรค)'}
                        </p>
                        <form onSubmit={handleSaveParty} className="form-grid">
                          <div className="form-field">
                            <label>ชื่อพรรค *</label>
                            <input
                              required
                              disabled={!isLeader || !isEditable}
                              value={partyForm.party_name}
                              onChange={(e) => {
                                partyFormDirtyRef.current = true;
                                setPartyForm({ ...partyForm, party_name: e.target.value });
                              }}
                            />
                          </div>
                          <div className="form-field">
                            <label>สโลแกนพรรค</label>
                            <input
                              disabled={!isLeader || !isEditable}
                              value={partyForm.slogan}
                              onChange={(e) => {
                                partyFormDirtyRef.current = true;
                                setPartyForm({ ...partyForm, slogan: e.target.value });
                              }}
                            />
                          </div>
                          <div className="form-field full">
                            <label>อุดมการณ์ / แนวคิดของพรรค</label>
                            <textarea
                              rows={3}
                              disabled={!isLeader || !isEditable}
                              value={partyForm.ideology}
                              onChange={(e) => {
                                partyFormDirtyRef.current = true;
                                setPartyForm({ ...partyForm, ideology: e.target.value });
                              }}
                            />
                          </div>

                          <div className="form-field full">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                              <label style={{ margin: 0 }}>นโยบายพรรค ({partyForm.policies.length} ข้อ)</label>
                              {isLeader && isEditable && (
                                <button
                                  type="button"
                                  className="btn-outline"
                                  style={{ padding: '6px 12px', fontSize: 13 }}
                                  onClick={() => {
                                    partyFormDirtyRef.current = true;
                                    setPartyForm({ ...partyForm, policies: [...partyForm.policies, { title: '', detail: '' }] });
                                  }}
                                >
                                  <Plus size={14} /> เพิ่มนโยบาย
                                </button>
                              )}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                              {partyForm.policies.map((pol, idx) => (
                                <div key={idx} style={{ padding: 12, borderRadius: 12, border: '1px solid #e9dff2', background: '#faf5ff' }}>
                                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                                    <input
                                      style={{ flex: 1 }}
                                      placeholder={`หัวข้อนโยบายที่ ${idx + 1}`}
                                      disabled={!isLeader || !isEditable}
                                      value={pol.title}
                                      onChange={(e) => {
                                        partyFormDirtyRef.current = true;
                                        const next = [...partyForm.policies];
                                        next[idx] = { ...next[idx], title: e.target.value };
                                        setPartyForm({ ...partyForm, policies: next });
                                      }}
                                    />
                                    {isLeader && isEditable && partyForm.policies.length > 1 && (
                                      <button
                                        type="button"
                                        className="btn-danger-soft"
                                        onClick={() => {
                                          partyFormDirtyRef.current = true;
                                          setPartyForm({ ...partyForm, policies: partyForm.policies.filter((_, i) => i !== idx) });
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                  <textarea
                                    rows={2}
                                    style={{ width: '100%' }}
                                    placeholder="รายละเอียดแนวทางการดำเนินงาน"
                                    disabled={!isLeader || !isEditable}
                                    value={pol.detail}
                                    onChange={(e) => {
                                      partyFormDirtyRef.current = true;
                                      const next = [...partyForm.policies];
                                      next[idx] = { ...next[idx], detail: e.target.value };
                                      setPartyForm({ ...partyForm, policies: next });
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>

                          {isLeader && isEditable && (
                            <div className="form-field full">
                              <button type="submit" className="btn-purple" disabled={busy}>
                                บันทึกข้อมูลและนโยบายพรรค
                              </button>
                            </div>
                          )}
                        </form>
                      </section>
                    )}
                  </>
                )}

                {/* ── TAB: MY 4-STEP APPLICATION WIZARD ── */}
                {workspaceTab === 'me' && selfForm && myMember && liveMergedMember && (
                  <div ref={wizardTopRef} className="wizard-shell">
                    {/* Prominent Revision Callout Banner when returned */}
                    {isMyReturned && (
                      <div className="apply-revision-banner" data-testid="applicant-revision-banner" role="alert">
                        <div className="apply-revision-banner-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <AlertCircle size={20} color="#be123c" />
                            <StatusPill status="revision_requested" map={MEMBER_STATUS_META} />
                            <strong>ใบสมัครของคุณถูกตีกลับแล้ว</strong>
                          </div>
                          {canEditMyForm && (
                            <span className="pill pill-amber">ปลดล็อกให้แก้ไขแล้ว</span>
                          )}
                        </div>
                        <p className="apply-revision-summary">
                          ใบสมัครของคุณถูกตีกลับแล้ว กรุณาแก้ไขข้อมูล/เอกสารที่ระบุ แล้วกดยืนยันและส่งใบสมัครใหม่อีกครั้ง
                        </p>
                        {myMember.review_note && (
                          <div className="apply-revision-note">
                            <strong>เหตุผลจากคณะกรรมการสภานักเรียน:</strong> {myMember.review_note}
                          </div>
                        )}
                        {returnedDocKeys.length > 0 && (
                          <div className="apply-revision-docs">
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#881337', marginBottom: 6 }}>
                              รายการเอกสาร/ข้อมูลที่ถูกตีกลับ:
                            </div>
                            <div className="apply-revision-doc-list">
                              {returnedDocKeys.map((docKey) => {
                                const docMeta = REQUIRED_DOCS.find((d) => d.key === docKey);
                                const targetStep = docKey === 'consent' ? 2 : 3;
                                return (
                                  <div key={docKey} className="apply-revision-doc-item">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                      <StatusPill status="revision_requested" map={MEMBER_STATUS_META} />
                                      <strong>{docMeta?.label || docKey}</strong>
                                    </div>
                                    <button
                                      type="button"
                                      className="btn-outline"
                                      style={{ padding: '5px 12px', fontSize: 12.5 }}
                                      onClick={() => goToWizardStep(targetStep)}
                                    >
                                      {targetStep === 2 ? 'ไปแก้ไขขั้นที่ 2 (ลายเซ็นผู้ปกครอง)' : 'ไปอัปโหลดใหม่ขั้นที่ 3'}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Locked Banner if already submitted */}
                    {isMyMemberLocked && (
                      <div className="wizard-locked-banner">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Lock size={18} />
                          <div>
                            <strong>ยืนยันและส่งใบสมัครส่วนตัวเรียบร้อยแล้ว (ล็อกการแก้ไข)</strong>
                            <div style={{ fontSize: 12.5, opacity: 0.9 }}>
                              ส่งเมื่อ {new Date(myMember.member_submitted_at).toLocaleString('th-TH')} • หากต้องแก้ไขข้อมูล กรุณารอ คณะกรรมการสภานักเรียน ส่งตีกลับสถานะ &ldquo;ตีกลับแล้ว&rdquo;
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-gold"
                          disabled={printBusy === 'single'}
                          onClick={handleOpenMyPrint}
                        >
                          <Printer size={15} /> พิมพ์ / PDF ใบสมัครของฉัน
                        </button>
                      </div>
                    )}

                    {!isMyReturned && myMember.review_note && (
                      <div className="notice-bar notice-error">
                        <span><strong>หมายเหตุจาก คณะกรรมการสภานักเรียน:</strong> {myMember.review_note}</span>
                      </div>
                    )}

                    {/* 4-Step Interactive Progress Stepper + Live Autosave Indicator */}
                    <section className="apply-card wizard-stepper-card">
                      <div className="wizard-stepper-top">
                        <div>
                          <strong style={{ fontSize: 15.5, color: '#2d1046' }}>ขั้นตอนกรอกใบสมัครของฉัน</strong>
                          <div style={{ fontSize: 12.5, color: '#64748b' }}>กดสลับขั้นได้อิสระ • ระบบบันทึกข้อมูลอัตโนมัติทุกครั้งที่พิมพ์</div>
                        </div>
                        <div className={`autosave-pill is-${isMyMemberLocked ? 'locked' : saveState}`}>
                          {isMyMemberLocked ? (
                            <><Lock size={13} /> ส่งและล็อกแล้ว</>
                          ) : saveState === 'saving' ? (
                            <><Cloud size={13} /> กำลังบันทึกอัตโนมัติ...</>
                          ) : saveState === 'error' ? (
                            <><CloudOff size={13} /> บันทึกในเครื่องแล้ว (รอเน็ต)</>
                          ) : saveState === 'saved' ? (
                            <><CheckCircle2 size={13} /> บันทึกอัตโนมัติแล้ว {lastSavedAt}</>
                          ) : (
                            <><Cloud size={13} /> พร้อมบันทึกอัตโนมัติ</>
                          )}
                        </div>
                      </div>

                      <div className="wizard-steps" role="tablist" aria-label="ขั้นตอนการสมัคร">
                        {[
                          { id: 1, title: 'ข้อมูลส่วนตัว', done: step1Done, locked: false },
                          { id: 2, title: 'เซ็นชื่อ (นักเรียน+ผู้ปกครอง)', done: step2Done, locked: !step1Done && !isMyReturned },
                          { id: 3, title: 'แนบเอกสาร (2 ฉบับ)', done: step3Done, locked: (!step1Done || !step2Done) && !isMyReturned },
                          { id: 4, title: 'ตรวจสอบและส่ง', done: step4Done, locked: !step1Done || !step2Done || !step3Done },
                        ].map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            role="tab"
                            aria-selected={wizardStep === s.id}
                            className={`wizard-step-btn ${wizardStep === s.id ? 'active' : ''} ${s.done ? 'done' : ''}`}
                            style={s.locked && wizardStep !== s.id ? { opacity: 0.58 } : undefined}
                            onClick={() => goToWizardStep(s.id)}
                          >
                            <span className="wizard-step-num">
                              {s.done ? <Check size={14} /> : s.locked ? <Lock size={12} /> : s.id}
                            </span>
                            <span className="wizard-step-label">{s.title}</span>
                          </button>
                        ))}
                      </div>
                    </section>

                    {/* ── STEP 1: PERSONAL INFO ── */}
                    {wizardStep === 1 && (
                      <section className="apply-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                          <h3 className="apply-card-title" style={{ margin: 0 }}>ขั้นที่ 1: ข้อมูลส่วนตัวใบสมัคร</h3>
                          <StatusPill status={myMember.member_status} map={MEMBER_STATUS_META} />
                        </div>

                        {/* 1.5" Student Photo Preview (Official School Drive or Admin Uploaded Only) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, borderRadius: 12, background: '#faf5ff', border: '1px solid #e9dff2', marginBottom: 16, flexWrap: 'wrap' }}>
                          <div style={{ width: 66, height: 84, borderRadius: 8, border: '1.5px solid #2d1046', background: '#fff', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 11, color: '#52525b', textAlign: 'center', padding: 4 }}>
                            {photoLoading ? (
                              'กำลังดึงรูป...'
                            ) : selfPhoto?.found && selfPhoto?.base64 ? (
                              <img src={`data:${selfPhoto.mimeType || 'image/jpeg'};base64,${selfPhoto.base64}`} alt="รูปถ่าย 1.5 นิ้ว" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              'รูป 1.5 นิ้ว'
                            )}
                          </div>
                          <div style={{ flex: 1, minWidth: 180 }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: '#2d1046', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <Lock size={14} color="#6b21a8" /> รูปถ่ายชุดนักเรียน 1.5 นิ้ว (ล็อกตามระบบโรงเรียน)
                            </div>
                            <div style={{ fontSize: 12.5, color: '#52525b', marginTop: 4 }}>
                              {photoLoading
                                ? 'กำลังตรวจสอบรูปถ่ายจากระบบโรงเรียน...'
                                : selfPhoto?.found
                                  ? '✓ พบข้อมูลรูปถ่ายนักเรียนในระบบแล้ว'
                                  : 'ไม่พบรูปถ่ายในระบบ (กรุณาติดต่อคณะกรรมการสภานักเรียนเพื่ออัปโหลดรูปให้)'}
                            </div>
                          </div>
                        </div>

                        <form onSubmit={(e) => { e.preventDefault(); goToWizardStep(2); }} className="form-grid">
                          <div className="form-field full">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#6b21a8', background: '#faf5ff', border: '1px solid #e9dff2', borderRadius: 10, padding: '8px 12px' }}>
                              <Lock size={14} /> ข้อมูลประจำตัวด้านล่างดึงจากรายชื่อ ม.4 อัตโนมัติ (ไม่สามารถแก้ไขได้)
                            </div>
                          </div>
                          <div className="form-field">
                            <label>คำนำหน้า (ล็อก)</label>
                            <input readOnly disabled value={selfForm.prefix} />
                          </div>
                          <div className="form-field">
                            <label>ชื่อ-นามสกุล (ล็อก)</label>
                            <input readOnly disabled value={selfForm.full_name} />
                          </div>
                          <div className="form-field">
                            <label>เลขประจำตัวนักเรียน (ล็อก)</label>
                            <input readOnly disabled value={selfForm.student_id} />
                          </div>
                          <div className="form-field">
                            <label>ชั้น / ห้อง / เลขที่ (ล็อก)</label>
                            <input readOnly disabled value={`${selfForm.classroom}${selfForm.student_no ? ` เลขที่ ${selfForm.student_no}` : ''}`} />
                          </div>
                          <div className="form-field">
                            <label>ชื่อเล่น</label>
                            <input disabled={!canEditMyForm} value={selfForm.nickname} onChange={(e) => setSelfForm({ ...selfForm, nickname: e.target.value })} />
                          </div>
                          <div className="form-field">
                            <label>
                              แผนการเรียน {getStudyPlanConfig(selfForm.classroom).locked ? '(ล็อกตามห้อง)' : '*'}
                            </label>
                            {(() => {
                              const sp = getStudyPlanConfig(selfForm.classroom);
                              if (sp.locked) {
                                return <input readOnly disabled value={sp.fixedPlan} />;
                              }
                              return (
                                <select
                                  required
                                  disabled={!canEditMyForm}
                                  value={selfForm.study_plan}
                                  onChange={(e) => setSelfForm({ ...selfForm, study_plan: e.target.value })}
                                >
                                  <option value="">-- เลือกสายการเรียน --</option>
                                  {sp.options.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              );
                            })()}
                          </div>
                          <div className="form-field">
                            <label>เกรดเฉลี่ยสะสมล่าสุด (GPAX ≥ {minGpax.toFixed(2)}) *</label>
                            <input
                              type="text"
                              inputMode="decimal"
                              maxLength={4}
                              pattern="^[0-4]\.\d{2}$"
                              placeholder="เช่น 3.75"
                              required
                              disabled={!canEditMyForm}
                              value={selfForm.gpax}
                              onChange={(e) => setSelfForm({ ...selfForm, gpax: sanitizeGpaxInput(e.target.value) })}
                              onBlur={(e) => setSelfForm({ ...selfForm, gpax: formatGpaxOnBlur(e.target.value) })}
                            />
                          </div>
                          <div className="form-field">
                            <label>วัน/เดือน/ปีเกิด {selfForm.birth_date ? `(อายุ ${calculateAge(selfForm.birth_date)} ปี)` : ''}</label>
                            <input type="date" disabled={!canEditMyForm} value={selfForm.birth_date} onChange={(e) => setSelfForm({ ...selfForm, birth_date: e.target.value })} />
                          </div>
                          <div className="form-field">
                            <label>สัญชาติ</label>
                            <input disabled={!canEditMyForm} value={selfForm.nationality} onChange={(e) => setSelfForm({ ...selfForm, nationality: e.target.value })} />
                          </div>
                          <div className="form-field">
                            <label>ศาสนา</label>
                            <select
                              disabled={!canEditMyForm}
                              value={selfForm.religion || 'พุทธ'}
                              onChange={(e) => setSelfForm({ ...selfForm, religion: e.target.value })}
                            >
                              {RELIGION_OPTIONS.map((rel) => (
                                <option key={rel} value={rel}>{rel}</option>
                              ))}
                              {selfForm.religion && !RELIGION_OPTIONS.includes(selfForm.religion) && (
                                <option value={selfForm.religion}>{selfForm.religion}</option>
                              )}
                            </select>
                          </div>
                          <div className="form-field">
                            <label>เบอร์โทรศัพท์ติดต่อ</label>
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={12}
                              placeholder="08x-xxx-xxxx"
                              disabled={!canEditMyForm}
                              value={selfForm.phone}
                              onChange={(e) => setSelfForm({ ...selfForm, phone: formatThaiPhoneInput(e.target.value) })}
                            />
                          </div>
                          <div className="form-field">
                            <label>ตำแหน่งในพรรค (ข้อ 20) *</label>
                            <select disabled={!canEditMyForm} value={selfForm.position_key} onChange={(e) => setSelfForm({ ...selfForm, position_key: e.target.value })}>
                              {POSITIONS.map((p) => (
                                <option key={p.key} value={p.key}>{p.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="form-field full">
                            <label>
                              ประสบการณ์หรือผลงาน (ถ้ามี){' '}
                              <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>
                                (จำกัดไม่เกิน 2 บรรทัด • {(selfForm.experience || '').length}/{EXPERIENCE_MAX_CHARS} ตัวอักษร)
                              </span>
                            </label>
                            <textarea
                              rows={2}
                              maxLength={EXPERIENCE_MAX_CHARS}
                              disabled={!canEditMyForm}
                              placeholder="ระบุประสบการณ์การทำงาน กิจกรรม หรือรางวัลที่เคยได้รับ (ไม่เกิน 2 บรรทัด)..."
                              value={selfForm.experience}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && (selfForm.experience || '').includes('\n')) {
                                  e.preventDefault();
                                }
                              }}
                              onChange={(e) => setSelfForm({ ...selfForm, experience: sanitizeExperienceTwoLines(e.target.value) })}
                            />
                          </div>
                        </form>
                      </section>
                    )}

                    {/* ── STEP 2: SIGNATURES (STUDENT + GUARDIAN) ── */}
                    {wizardStep === 2 && (
                      <div className="wizard-stack">
                        <section className="apply-card">
                          <h3 className="apply-card-title"><PenTool size={18} /> ขั้นที่ 2: ลายเซ็นนักเรียนผู้สมัคร & คำยินยอมผู้ปกครอง</h3>
                          <p className="apply-card-sub">
                            ลายเซ็นทั้ง 2 ช่องจะถูกฝังลงในใบสมัครหน้า ๑ อัตโนมัติ • บนมือถือหรือ iPad กดปุ่ม <strong>&ldquo;ขยายเต็มจอเพื่อเซ็น&rdquo;</strong> เพื่อเซ็นด้วยนิ้วหรือ Apple Pencil ได้ถนัดยิ่งขึ้น
                          </p>

                          <div style={{ marginBottom: 20 }}>
                            <SignaturePad
                              label="1. ลายเซ็นนักเรียนผู้สมัคร *"
                              hint={`ลงชื่อ ${selfForm.prefix}${selfForm.full_name} (ผู้สมัคร)`}
                              value={selfForm.student_signature_data}
                              disabled={!canEditMyForm}
                              height={180}
                              onChange={(dataUrl) => setSelfForm({ ...selfForm, student_signature_data: dataUrl })}
                            />
                          </div>

                          <div className="online-consent-panel">
                            <div className="online-consent-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <PenTool size={15} color="#6b21a8" />
                                <strong>2. คำยินยอมและลายเซ็นผู้ปกครอง (ลงในใบสมัครหน้า ๑ โดยตรง)</strong>
                              </span>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                {hasOnlineGuardianConsent(liveMergedMember) ? (
                                  <span className="pill pill-emerald">✓ เซ็นอนุญาตครบแล้ว</span>
                                ) : (
                                  <span className="pill pill-rose">ยังกรอก/เซ็นไม่ครบ</span>
                                )}
                                {myMember.doc_consent_status && myMember.doc_consent_status !== 'pending' && (
                                  <StatusPill status={myMember.doc_consent_status} map={MEMBER_STATUS_META} />
                                )}
                              </div>
                            </div>
                            <div className="form-grid" style={{ marginTop: 12 }}>
                              <div className="form-field full">
                                <label>ชื่อ-นามสกุล ผู้ปกครอง *</label>
                                <input
                                  disabled={!canEditMyForm}
                                  placeholder="เช่น นายสมชาย ใจดี"
                                  value={selfForm.guardian_name}
                                  onChange={(e) => setSelfForm({ ...selfForm, guardian_name: e.target.value })}
                                />
                              </div>
                              <div className="form-field">
                                <label>เกี่ยวข้องเป็น *</label>
                                <select
                                  disabled={!canEditMyForm}
                                  value={selfForm.guardian_relation}
                                  onChange={(e) => setSelfForm({ ...selfForm, guardian_relation: e.target.value })}
                                >
                                  <option value="บิดา">บิดา</option>
                                  <option value="มารดา">มารดา</option>
                                  <option value="ผู้ปกครอง">ผู้ปกครอง</option>
                                </select>
                              </div>
                              <div className="form-field">
                                <label>เบอร์โทรศัพท์ผู้ปกครอง *</label>
                                <input
                                  disabled={!canEditMyForm}
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={12}
                                  placeholder="08x-xxx-xxxx"
                                  value={selfForm.guardian_phone}
                                  onChange={(e) => setSelfForm({ ...selfForm, guardian_phone: formatThaiPhoneInput(e.target.value) })}
                                />
                              </div>
                              <div className="form-field full">
                                <label>ความคิดเห็นผู้ปกครอง (ถ้ามี — จะปรากฏในใบสมัครหน้า ๑)</label>
                                <input
                                  disabled={!canEditMyForm}
                                  placeholder="เช่น อนุญาตและยินดีสนับสนุนการปฏิบัติหน้าที่ของนักเรียน"
                                  value={selfForm.guardian_comment || ''}
                                  onChange={(e) => setSelfForm({ ...selfForm, guardian_comment: e.target.value })}
                                />
                              </div>
                              <div className="form-field full">
                                <label
                                  style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 10,
                                    padding: '12px 14px',
                                    borderRadius: 12,
                                    border: `1.5px solid ${selfForm.guardian_consent_accepted ? '#86efac' : '#d8b4fe'}`,
                                    background: selfForm.guardian_consent_accepted ? '#f0fdf4' : '#faf5ff',
                                    cursor: canEditMyForm ? 'pointer' : 'not-allowed',
                                    marginBottom: 4,
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canEditMyForm}
                                    checked={Boolean(selfForm.guardian_consent_accepted)}
                                    onChange={(e) => setSelfForm({ ...selfForm, guardian_consent_accepted: e.target.checked })}
                                    style={{ width: 18, height: 18, marginTop: 2, accentColor: '#6b21a8', flexShrink: 0 }}
                                  />
                                  <span style={{ fontSize: 13.5, lineHeight: 1.55, color: '#1e1b4b', fontWeight: 600 }}>
                                    ข้าพเจ้าในฐานะผู้ปกครองของนักเรียนผู้สมัคร ยินยอมและอนุญาตให้นักเรียนลงสมัครรับเลือกตั้งเป็นคณะกรรมการสภานักเรียน โรงเรียนสรรพวิทยาคม ประจำปีการศึกษา 2570 และรับทราบภาระหน้าที่ในการปฏิบัติงานของสภานักเรียน *
                                  </span>
                                </label>
                              </div>
                              <div className="form-field full">
                                <SignaturePad
                                  label="ลายเซ็นผู้ปกครอง (เซ็นยืนยันอนุญาต) *"
                                  hint={
                                    selfForm.guardian_consent_accepted
                                      ? 'ข้าพเจ้ารับทราบและอนุญาตให้นักเรียนลงสมัครรับเลือกตั้งคณะกรรมการสภานักเรียน ปีการศึกษา 2570'
                                      : 'กรุณาติ๊กช่องยินยอมของผู้ปกครองด้านบนก่อนกดลงลายเซ็น'
                                  }
                                  value={selfForm.guardian_signature_data}
                                  disabled={!canEditMyForm || !selfForm.guardian_consent_accepted}
                                  height={180}
                                  onChange={(dataUrl) => setSelfForm({ ...selfForm, guardian_signature_data: dataUrl })}
                                />
                              </div>
                            </div>
                          </div>
                        </section>
                      </div>
                    )}

                    {/* ── STEP 3: REQUIRED DOCUMENTS UPLOAD ── */}
                    {wizardStep === 3 && (
                      <section className="apply-card">
                        <h3 className="apply-card-title"><Upload size={18} /> ขั้นที่ 3: แนบเอกสารบังคับ (2 ฉบับ)</h3>
                        <p className="apply-card-sub">
                          เอกสารของคุณจะเปิดดูได้เฉพาะคุณ หัวหน้าพรรค และคณะกรรมการสภานักเรียน • บนมือถือสามารถถ่ายรูปหรือเลือกจากคลังภาพได้ทันที
                        </p>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                          {REQUIRED_DOCS.filter((d) => d.key !== 'consent').map((doc) => {
                            const path = myMember[doc.field];
                            const docStatus = myMember[doc.statusField] || 'pending';
                            const isUploading = uploadingKey === `${myMember.id}:${doc.key}`;
                            const isReturnedDoc = docStatus === 'revision_requested';
                            return (
                              <div key={doc.key} className={`doc-box${isReturnedDoc ? ' is-returned' : ''}`}>
                                <div className="doc-box-head">
                                  <div>
                                    <div className="doc-box-title">{doc.label}</div>
                                    <div className="doc-box-hint">{doc.clause} • {doc.hint}</div>
                                  </div>
                                  {path ? (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <span className="pill pill-emerald">✓ อัปโหลดแล้ว</span>
                                      <StatusPill status={docStatus} map={MEMBER_STATUS_META} />
                                    </div>
                                  ) : (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <span className="pill pill-rose">ยังไม่ส่งเอกสาร</span>
                                      {isReturnedDoc && <StatusPill status={docStatus} map={MEMBER_STATUS_META} />}
                                    </div>
                                  )}
                                </div>

                                <div className="doc-actions">
                                  {canEditMyForm && (
                                    <>
                                      <label className="btn-purple" style={{ cursor: 'pointer' }}>
                                        <Upload size={15} /> {isUploading ? 'กำลังอัปโหลด...' : (path ? 'เปลี่ยนไฟล์ใหม่' : 'เลือกไฟล์ / คลังภาพ')}
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp,application/pdf"
                                          style={{ display: 'none' }}
                                          disabled={isUploading}
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            e.target.value = '';
                                            if (file) handleDocUpload(myMember.id, doc.key, file);
                                          }}
                                        />
                                      </label>
                                      <label className="btn-outline" style={{ cursor: 'pointer' }}>
                                        <Camera size={15} /> ถ่ายรูปเอกสาร
                                        <input
                                          type="file"
                                          accept="image/*"
                                          capture="environment"
                                          style={{ display: 'none' }}
                                          disabled={isUploading}
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            e.target.value = '';
                                            if (file) handleDocUpload(myMember.id, doc.key, file);
                                          }}
                                        />
                                      </label>
                                    </>
                                  )}
                                  {path && (
                                    <button type="button" className="btn-ghost-dark" onClick={() => handleViewDoc(myMember.id, path)}>
                                      <Eye size={15} /> ดูไฟล์ที่แนบไว้
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* ── STEP 4: FULL-FORM PREVIEW & SUBMIT LOCK ── */}
                    {wizardStep === 4 && (
                      <div className="wizard-stack">
                        <section className="apply-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                            <h3 className="apply-card-title" style={{ margin: 0 }}>
                              <ShieldCheck size={18} /> ขั้นที่ 4: ตรวจสอบใบสมัครฉบับเต็มและกดส่ง
                            </h3>
                            <StatusPill status={myMember.member_status} map={MEMBER_STATUS_META} />
                          </div>
                          <p className="apply-card-sub">
                            ตรวจสอบความถูกต้องของข้อมูล รูปถ่าย และลายเซ็นบนแบบฟอร์มจริงด้านล่างก่อนกด &ldquo;ยืนยันและส่งใบสมัครของฉัน&rdquo;
                          </p>

                          {/* Pre-submit Completeness Checklist */}
                          <div className="wizard-checklist">
                            {[
                              { label: 'ขั้นที่ 1: ข้อมูลส่วนตัว (แผนการเรียน, GPAX ≥ ' + minGpax.toFixed(2) + ', ตำแหน่ง)', ok: step1Done, step: 1 },
                              { label: 'ขั้นที่ 2: ลายเซ็นนักเรียนผู้สมัคร + คำยินยอมและลายเซ็นผู้ปกครอง', ok: step2Done, step: 2 },
                              { label: 'ขั้นที่ 3: เอกสารบังคับครบ 2 ฉบับ (ปพ.6 + หลักฐานห้องปกครอง)', ok: step3Done, step: 3 },
                            ].map((item) => (
                              <div key={item.step} className={`wizard-check-item ${item.ok ? 'ok' : 'missing'}`}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                  {item.ok ? <CheckCircle2 size={16} color="#059669" /> : <AlertCircle size={16} color="#be123c" />}
                                  <span>{item.label}</span>
                                </span>
                                {!item.ok && canEditMyForm && (
                                  <button type="button" className="btn-outline" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => goToWizardStep(item.step)}>
                                    ไปกรอกให้ครบ
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>

                          {!myCompleteness.complete && (
                            <div className="notice-bar notice-error" style={{ marginTop: 12, marginBottom: 0 }}>
                              <span><strong>ยังขาดรายการบังคับ:</strong> {myCompleteness.missing.join(', ')}</span>
                            </div>
                          )}

                          {/* Embedded Full A4 Official Application Form */}
                          <div className="wizard-a4-preview-box">
                            <InlineApplicationPreview
                              member={liveMergedMember}
                              party={party}
                              photoData={selfPhoto}
                              attachments={selfAttachments}
                            />
                          </div>

                          {/* Final Submit & Lock Action */}
                          <div className="wizard-submit-footer">
                            {isMyMemberLocked ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#047857', fontWeight: 700, fontSize: 14.5 }}>
                                <CheckCircle2 size={20} /> คุณได้ยืนยันและส่งใบสมัครส่วนตัวเรียบร้อยแล้ว
                              </div>
                            ) : (
                              <>
                                <div style={{ fontSize: 13, color: '#52525b' }}>
                                  <strong style={{ color: '#2d1046' }}>หมายเหตุ:</strong> เมื่อกดยืนยันส่งแล้ว ใบสมัครของคุณจะถูกล็อกทันที (แก้ไขไม่ได้ ยกเว้น คณะกรรมการสภานักเรียน ตีกลับให้แก้ไข)
                                </div>
                                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    className="btn-outline"
                                    disabled={printBusy === 'single'}
                                    onClick={handleOpenMyPrint}
                                  >
                                    <Printer size={15} /> {printBusy === 'single' ? 'กำลังเตรียม...' : 'พิมพ์ / Save as PDF'}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-purple wizard-submit-btn"
                                    disabled={busy || !canEditMyForm || !myCompleteness.complete}
                                    onClick={() => setSubmitConfirmOpen(true)}
                                  >
                                    <Send size={16} /> ยืนยันและส่งใบสมัครของฉัน
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </section>
                      </div>
                    )}

                    {/* Sticky Bottom Wizard Navigation Bar (Mobile/iPad/Desktop) */}
                    <div className="wizard-bottom-bar">
                      <button
                        type="button"
                        className="btn-outline"
                        disabled={wizardStep === 1}
                        onClick={() => goToWizardStep(wizardStep - 1)}
                      >
                        <ArrowLeft size={16} /> ย้อนกลับ
                      </button>

                      <span className="wizard-bottom-status">
                        ขั้นที่ {wizardStep} / 4
                      </span>

                      {wizardStep < 4 ? (
                        <button
                          type="button"
                          className="btn-purple"
                          onClick={() => goToWizardStep(wizardStep + 1)}
                        >
                          ถัดไป <ArrowRight size={16} />
                        </button>
                      ) : !isMyMemberLocked ? (
                        <button
                          type="button"
                          className="btn-gold"
                          disabled={busy || !canEditMyForm || !myCompleteness.complete}
                          onClick={() => setSubmitConfirmOpen(true)}
                        >
                          <Send size={15} /> ยืนยันและส่ง
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-gold"
                          disabled={printBusy === 'single'}
                          onClick={handleOpenMyPrint}
                        >
                          <Printer size={15} /> พิมพ์ PDF
                        </button>
                      )}
                    </div>

                    {/* Confirmation Modal Before Locking Individual Application */}
                    {submitConfirmOpen && createPortal(
                      <div
                        className="sig-fs-backdrop"
                        role="dialog"
                        aria-modal="true"
                        aria-label="ยืนยันการส่งใบสมัครและคำรับรองการเป็นคณะกรรมการสภานักเรียน"
                        onClick={(e) => {
                          if (e.target === e.currentTarget && !busy) {
                            setSubmitConfirmOpen(false);
                            setPledgeChecked(false);
                            setShowManualDetails(false);
                          }
                        }}
                      >
                        <div className="wizard-confirm-modal">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#4a1270', marginBottom: 10 }}>
                            <ShieldCheck size={24} />
                            <h3 style={{ margin: 0, fontSize: 18 }}>ยืนยันการส่งใบสมัครและคำรับรองการปฏิบัติหน้าที่</h3>
                          </div>
                          <p style={{ margin: '0 0 12px', fontSize: 13.5, color: '#3f3f46', lineHeight: 1.6 }}>
                            เมื่อกดยืนยัน ระบบจะบันทึกและ<strong>ล็อกใบสมัครของคุณทันที</strong> ทั้งคุณและหัวหน้าพรรคจะไม่สามารถแก้ไขข้อมูลหรือเอกสารได้อีก (ยกเว้นคณะกรรมการสภานักเรียนกดส่งตีกลับให้แก้ไข)
                          </p>

                          <div style={{ marginBottom: 12 }}>
                            <button
                              type="button"
                              className="btn-outline"
                              style={{ width: '100%', justifyContent: 'space-between', fontSize: 13.5, padding: '9px 14px' }}
                              onClick={() => setShowManualDetails((prev) => !prev)}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, color: '#4a1270' }}>
                                <BookOpen size={15} /> ดูรายละเอียดตามคู่มือสภานักเรียน (9 หลักการทำงาน)
                              </span>
                              <span style={{ fontSize: 12, color: '#6b21a8', fontWeight: 700 }}>
                                {showManualDetails ? 'ซ่อนรายละเอียด' : 'เปิดอ่าน'}
                              </span>
                            </button>

                            {showManualDetails && (
                              <div className="manual-pledge-box">
                                <div className="manual-pledge-title">
                                  หลักการทำงาน 9 ประการของคณะกรรมการสภานักเรียน (คู่มือฉบับปี พ.ศ. 2569)
                                </div>
                                <ol className="manual-pledge-list">
                                  <li><strong>เป็นประชาธิปไตยทั้งกายและใจ</strong> — รับฟังเสียงส่วนรวมและขับเคลื่อนโรงเรียนด้วยกระบวนการประชาธิปไตย</li>
                                  <li><strong>รู้ขอบเขตหน้าที่ของตนเองชัดเจน</strong> — เข้าใจบทบาทในตำแหน่ง/ฝ่ายที่ได้รับมอบหมาย</li>
                                  <li><strong>ทำงานเป็นทีมและการแบ่งงานกันทำ</strong> — ร่วมมือช่วยเหลือกันทั้งพรรค ไม่ทิ้งภาระให้ใครคนเดียว</li>
                                  <li><strong>ยึดกฎระเบียบในการปฏิบัติหน้าที่</strong> — ปฏิบัติตามระเบียบโรงเรียนและระเบียบสภานักเรียนอย่างเคร่งครัด</li>
                                  <li><strong>ประสานความร่วมมือ</strong> — ติดต่อประสานงานกับครู ผู้บริหาร นักเรียน และหน่วยงานอย่างสุภาพรอบคอบ</li>
                                  <li><strong>รู้จักปรึกษาหารือ</strong> — เมื่อไม่แน่ใจให้ปรึกษาครูที่ปรึกษาและคณะทำงานร่วมกัน</li>
                                  <li><strong>รับผิดชอบร่วมกัน</strong> — ร่วมรับผิดชอบทั้งความสำเร็จและการแก้ไขปัญหาในนามหมู่คณะ</li>
                                  <li><strong>จำ เข้าใจ ริเริ่ม และสร้างสรรค์</strong> — เรียนรู้งานและต่อยอดกิจกรรมที่เป็นประโยชน์ต่อนักเรียน</li>
                                  <li><strong>ไม่ทิ้งการเรียน เพียรแบ่งเวลา</strong> — บริหารเวลาเรียนและงานสภานักเรียนให้สมดุล มีวินัยในตนเอง</li>
                                </ol>
                                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #ece3f5', display: 'flex', justifyContent: 'flex-end' }}>
                                  <a
                                    href={`${homeUrl}#/manual`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: '#6b21a8', textDecoration: 'none' }}
                                  >
                                    <ExternalLink size={13} /> เปิดอ่านคู่มือปฏิบัติงานสภานักเรียนฉบับเต็ม
                                  </a>
                                </div>
                              </div>
                            )}
                          </div>

                          <label className="pdpa-consent-check" style={{ marginBottom: 14 }}>
                            <input
                              type="checkbox"
                              checked={pledgeChecked}
                              onChange={(e) => setPledgeChecked(e.target.checked)}
                            />
                            <span>
                              ข้าพเจ้ายินยอมและมีความพร้อมที่จะปฏิบัติหน้าที่<strong>คณะกรรมการสภานักเรียนโรงเรียนสรรพวิทยาคม</strong> อย่างเต็มความสามารถ ยึดมั่นในหลักการทำงาน 9 ประการ และปฏิบัติตามระเบียบและคู่มือสภานักเรียนอย่างเคร่งครัด
                            </span>
                          </label>

                          {notice?.type === 'error' && (
                            <div className="notice-bar notice-error" style={{ marginBottom: 14 }}>
                              <span>{notice.text}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn-outline"
                              disabled={busy}
                              onClick={() => {
                                setSubmitConfirmOpen(false);
                                setPledgeChecked(false);
                                setShowManualDetails(false);
                              }}
                            >
                              กลับไปตรวจอีกครั้ง
                            </button>
                            <button
                              type="button"
                              className="btn-purple"
                              disabled={busy || !pledgeChecked}
                              onClick={handleSubmitMyApplication}
                            >
                              <Send size={15} /> {busy ? 'กำลังส่ง...' : 'ยืนยันและส่งใบสมัครทันที'}
                            </button>
                          </div>
                        </div>
                      </div>,
                      document.body,
                    )}
                  </div>
                )}

                {/* ── TAB 3: EXACT PDF PRINTING & SUBMIT TO คณะกรรมการสภานักเรียน ── */}
                {workspaceTab === 'submit' && validation && (
                  <>
                    <section className="apply-card">
                      <h3 className="apply-card-title"><Printer size={18} /> พิมพ์ / บันทึกเป็น PDF ใบสมัคร</h3>

                      <div className="apply-print-card-grid">
                        <div className="apply-print-card">
                          <div>
                            <h4>1. ใบสมัครรายบุคคล (ฉบับของฉัน)</h4>
                            <p>แบบฟอร์ม 1 หน้า A4 พร้อมรูปถ่าย 1.5 นิ้ว และข้อมูลส่วนตัวของคุณครบทุกช่อง</p>
                          </div>
                          <button
                            type="button"
                            className="btn-gold"
                            disabled={printBusy === 'single'}
                            onClick={handleOpenMyPrint}
                          >
                            <Printer size={15} /> {printBusy === 'single' ? 'กำลังเตรียม...' : 'พิมพ์ / PDF ใบสมัครของฉัน'}
                          </button>
                        </div>

                        <div className="apply-print-card">
                          <div>
                            <h4>2. บัญชีรายชื่อผู้สมัครพรรค ({targetCount} คน)</h4>
                            <p>แบบฟอร์มบัญชีรายชื่อสมาชิกพรรคลำดับที่ ๑–๒๙ ตามลำดับที่คุณจัดไว้ในแท็บที่ 1</p>
                          </div>
                          <button
                            type="button"
                            className="btn-purple"
                            onClick={handleOpenRosterPrint}
                          >
                            <Printer size={15} /> พิมพ์ / PDF บัญชีรายชื่อพรรค
                          </button>
                        </div>

                        <div className="apply-print-card">
                          <div>
                            <h4>3. ชุดใบสมัครรวมทั้งพรรค (รวมเล่ม)</h4>
                            <p>รวมบัญชีรายชื่อ 29 คน + ใบสมัครรายบุคคลของสมาชิกทุกคนพร้อมรูป 1.5 นิ้วในชุดเดียว</p>
                          </div>
                          {isLeader ? (
                            <button
                              type="button"
                              className="btn-outline"
                              disabled={printBusy === 'bundle'}
                              onClick={handleOpenBundlePrint}
                            >
                              <FileText size={15} /> {printBusy === 'bundle' ? 'กำลังดึงรูปและรวมเล่ม...' : `พิมพ์ / PDF รวมทั้งพรรค (${members.length} คน)`}
                            </button>
                          ) : (
                            <span className="pill pill-slate">เฉพาะหัวหน้าพรรคพิมพ์ชุดรวมเล่มได้</span>
                          )}
                        </div>
                      </div>
                    </section>

                    <section className="apply-card">
                      <h3 className="apply-card-title"><ShieldCheck size={18} /> ตรวจสอบความพร้อมก่อนส่งใบสมัครพรรคให้ คณะกรรมการสภานักเรียน</h3>
                      <p className="apply-card-sub">
                        ระบบจะตรวจสอบคุณสมบัติครบทั้ง 5 เกณฑ์ตามระเบียบฯ (ฉบับแก้ไข พ.ศ. 2569) ก่อนเปิดให้หัวหน้าพรรคกดยืนยันส่งใบสมัคร
                      </p>

                      {validation.checks.map((c) => (
                        <div key={c.key} className={`check-item ${c.ok ? 'ok' : 'fail'}`}>
                          {c.ok ? <CheckCircle2 size={20} color="#059669" /> : <AlertCircle size={20} color="#be123c" />}
                          <div>
                            <div style={{ fontWeight: 700 }}>{c.label}</div>
                            <div style={{ fontSize: 13, color: '#475569' }}>{c.detail}</div>
                          </div>
                        </div>
                      ))}

                      <div style={{ marginTop: 18, padding: 14, borderRadius: 12, background: '#faf5ff', border: '1px solid #e9dff2' }}>
                        <div style={{ fontWeight: 700, marginBottom: 8, color: '#2d1046' }}>
                          สรุปสัดส่วนห้องเรียน ({validation.breakdown.distinctClassrooms} ห้อง • ห้องเรียนพิเศษ {validation.breakdown.specialCount} คน)
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {Object.entries(validation.breakdown.byClassroom).map(([room, count]) => (
                            <span key={room} className="pill pill-purple">{room}: {count} คน</span>
                          ))}
                        </div>
                      </div>

                      <div style={{ marginTop: 22, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                        {isLeader ? (
                          <button
                            type="button"
                            className="btn-gold"
                            disabled={busy || !isEditable || !validation.canSubmit}
                            onClick={handleSubmitParty}
                          >
                            <Send size={16} /> {party.status === 'revision_requested' ? 'ส่งใบสมัครที่แก้ไขแล้วให้ คณะกรรมการสภานักเรียน ตรวจใหม่' : `ยืนยันส่งใบสมัครพรรค (ครบ ${targetCount} คน)`}
                          </button>
                        ) : (
                          <span className="pill pill-amber">เฉพาะหัวหน้าพรรค ({party.leader_email}) เท่านั้นที่กดยืนยันส่งใบสมัครพรรคได้</span>
                        )}
                      </div>
                    </section>
                  </>
                )}
              </>
            )}
          </>
          )
        )}

        {/* ── LANDING / PUBLIC VIEW (Strictly NO forms & NO documents before login!) ── */}
        {(!isSchoolUser || viewMode === 'landing') && (
          <>
            {/* Signature Homepage Stats Counter Strip (exact match to index.html .stats-strip) */}
            <div className="apply-stats-strip" aria-label="สรุปเกณฑ์การรับสมัคร">
              <div className="apply-stat-item">
                <div className="apply-stat-number">{targetCount}</div>
                <div className="apply-stat-label">สมาชิกต่อพรรค (คน)</div>
              </div>
              <div className="apply-stat-item">
                <div className="apply-stat-number">{POSITIONS.length}</div>
                <div className="apply-stat-label">ตำแหน่ง / ฝ่ายงาน</div>
              </div>
              <div className="apply-stat-item">
                <div className="apply-stat-number">{minGpax.toFixed(2)}</div>
                <div className="apply-stat-label">เกรดเฉลี่ยขั้นต่ำ (GPAX)</div>
              </div>
              <div className="apply-stat-item">
                <div className="apply-stat-number">{REQUIRED_DOCS.length}</div>
                <div className="apply-stat-label">เอกสารบังคับต่อคน</div>
              </div>
            </div>

            {/* 0. คำแนะนำและขั้นตอนการสมัคร */}
            <section className="apply-card">
              <h2 className="apply-card-title"><FileText size={18} /> คำแนะนำและขั้นตอนการสมัครออนไลน์</h2>
              <p className="apply-card-sub">
                อ่านขั้นตอนด้านล่างก่อนเริ่มสมัคร เพื่อให้การกรอกข้อมูลและแนบเอกสารของพรรครวดเร็วและครบถ้วน
              </p>
              <div className="apply-guide-grid">
                {[
                  {
                    step: '01',
                    title: 'เข้าสู่ระบบด้วยอีเมลโรงเรียน',
                    desc: `เปิดเว็บผ่าน Chrome หรือ Safari แล้วล็อกอินด้วยบัญชี @${allowedDomain} ของนักเรียนชั้น ม.4 เท่านั้น (หลีกเลี่ยงการเปิดในเบราว์เซอร์ย่อยของแอป LINE)`,
                  },
                  {
                    step: '02',
                    title: 'สร้างพรรค หรือเข้าร่วมด้วยรหัสเชิญ',
                    desc: `หัวหน้าพรรค 1 คนกดสร้างพรรคเพื่อรับรหัสเชิญ (SW70-XXXX) ส่วนสมาชิกอีก ${targetCount - 1} คนกรอกรหัสเชิญหรือกดลิงก์เชิญเพื่อเข้าร่วมพรรค`,
                  },
                  {
                    step: '03',
                    title: 'กรอกข้อมูลและเซ็นชื่อออนไลน์',
                    desc: 'ระบบดึงชื่อ-สกุล เลขประจำตัว และห้องเรียน ม.4 อัตโนมัติ ให้กรอกข้อมูลเพิ่มเติมให้ครบ พร้อมเซ็นชื่อผู้สมัครและให้ผู้ปกครองลงนามยินยอมในระบบ',
                  },
                  {
                    step: '04',
                    title: 'แนบเอกสาร ปพ.6 และใบรับรองฯ',
                    desc: 'อัปโหลดไฟล์ใบแสดงผลการเรียน (ปพ.6) และหลักฐานรับรองความประพฤติ รองรับทั้งรูปภาพ (JPG/PNG) และไฟล์ PDF ขนาดไม่เกิน 10 MB',
                  },
                  {
                    step: '05',
                    title: 'ตรวจพรีวิวและกดยืนยันส่งใบสมัคร',
                    desc: `ตรวจสอบเอกสาร 4 หน้าให้ถูกต้องแล้วกด "ยืนยันและส่งใบสมัครของฉัน" เมื่อสมาชิกครบ ${targetCount} คน หัวหน้าพรรคกดส่งพรรคให้คณะกรรมการสภานักเรียนตรวจสอบ`,
                  },
                ].map((g) => (
                  <div key={g.step} className="apply-guide-step">
                    <div className="apply-guide-num">{g.step}</div>
                    <div>
                      <strong>{g.title}</strong>
                      <p>{g.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 1. เงื่อนไขการสมัคร & 2. เอกสารที่ต้องอัปโหลด (ข้อความอธิบายเท่านั้น ไม่มีปุ่มเอกสาร) */}
            <div className="apply-grid-2">
              <section className="apply-card">
                <h2 className="apply-card-title"><ShieldCheck size={18} /> เงื่อนไขและคุณสมบัติผู้สมัคร (ข้อ 21)</h2>
                <p className="apply-card-sub">อ้างอิงระเบียบโรงเรียนสรรพวิทยาคมว่าด้วยสภานักเรียนฯ พ.ศ. 2561 (ฉบับแก้ไข พ.ศ. 2569)</p>
                <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14.5 }}>
                  {QUALIFICATIONS_CLAUSE_21.map((item, i) => <li key={i}>{item}</li>)}
                </ol>
              </section>

              <section className="apply-card">
                <h2 className="apply-card-title"><FileText size={18} /> เอกสารที่ต้องเตรียมอัปโหลด (3 รายการ/คน)</h2>
                <p className="apply-card-sub">
                  สมาชิกทุกคนในพรรคทั้ง {targetCount} คนต้องอัปโหลดครบทั้ง 3 รายการหลังเข้าสู่ระบบด้วย <code>@{allowedDomain}</code>
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {REQUIRED_DOCS.map((doc, i) => (
                    <div key={doc.key} className="doc-box">
                      <div className="doc-box-title">{i + 1}. {doc.label}</div>
                      <div className="doc-box-hint">{doc.clause} — {doc.hint}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* 3. โครงสร้างพรรคที่ต้องมี (16 ตำแหน่ง / 29 คน) */}
            <section className="apply-card">
              <h2 className="apply-card-title"><Users size={18} /> โครงสร้างพรรคที่ต้องมี {targetCount} คน 16 ตำแหน่ง/ฝ่าย (ข้อ 19–20, 66)</h2>
              <p className="apply-card-sub">
                พรรคต้องจัดสรรสมาชิกครบ {targetCount} คน โดยมีตำแหน่งหลักครบทุกตำแหน่ง (ตำแหน่งละ 1 คน) และกระจายสมาชิกลงครบทั้ง 9 ฝ่ายงาน
              </p>
              <div className="apply-struct-grid">
                {POSITIONS.map((pos, i) => (
                  <div key={pos.key} className="apply-struct-item">
                    <strong>{i + 1}. {pos.label}</strong>
                    <div className="apply-struct-meta">
                      {pos.group}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* ปฏิทินกำหนดการ (ถ้า คณะกรรมการสภานักเรียน ตั้งไว้) */}
            {Array.isArray(settings.timeline) && settings.timeline.length > 0 && (
              <section className="apply-card">
                <h2 className="apply-card-title"><Calendar size={18} /> ปฏิทินกำหนดการเลือกตั้ง ปีการศึกษา {ACADEMIC_YEAR}</h2>
                <p className="apply-card-sub">กำหนดการอาจมีการปรับปรุงตามประกาศคณะกรรมการสภานักเรียน</p>
                <div className="timeline-list">
                  {settings.timeline.map((t, idx) => (
                    <div key={idx} className="timeline-item">
                      <div className="timeline-num">{t.step || idx + 1}</div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                          <strong style={{ color: '#2d1046', fontSize: 15.5 }}>{t.title}</strong>
                          <span className="pill pill-amber">{t.dateRange}</span>
                        </div>
                        <div style={{ fontSize: 14, color: '#475569', marginTop: 4 }}>{t.description}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Approved Parties Announcement (if published by คณะกรรมการสภานักเรียน) */}
            {settings.publish_approved_parties && (
              <section className="apply-card">
                <h2 className="apply-card-title"><Award size={18} /> ประกาศรายชื่อพรรคผู้สมัครที่ผ่านการรับรองคุณสมบัติ</h2>
                {publicData.approvedParties?.length === 0 ? (
                  <p className="apply-card-sub">ยังไม่มีพรรคที่ประกาศรับรองในขณะนี้</p>
                ) : (
                  <div className="apply-grid-2">
                    {publicData.approvedParties.map((p) => (
                      <div key={p.id} style={{ padding: 18, borderRadius: 14, border: '1.5px solid #e9dff2', background: '#faf5ff' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <strong style={{ fontSize: 18, color: '#2d1046' }}>{p.party_name}</strong>
                          {p.party_number && <span className="pill pill-amber">เบอร์ {p.party_number}</span>}
                        </div>
                        {p.slogan && <div style={{ fontSize: 14, color: '#52525b', marginBottom: 8 }}>“{p.slogan}”</div>}
                        <div style={{ fontSize: 13, color: '#475569' }}>สมาชิก {p.members?.length || 0} คน</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* ── Main-site Footer (EXACT match to index.html) ── */}
      <footer className="swsc-footer">
        <div className="swsc-footer-inner">
          <div className="swsc-footer-cols">
            <div className="swsc-footer-brand">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={`${homeUrl}all-logos.png`}
                  alt="SWSC"
                  style={{ height: 38, width: 'auto', objectFit: 'contain', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.3))' }}
                />
                <div>
                  <div style={{ fontFamily: "'Oswald', sans-serif", fontWeight: 700, fontSize: 22, color: '#fff', letterSpacing: 0.5, lineHeight: 1 }}>
                    SWSC<span style={{ color: 'var(--gold-400)' }}>.</span>OFFICIAL
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--gold-400)', fontWeight: 700, marginTop: 4, letterSpacing: 1 }}>
                    STUDENT COUNCIL PORTAL
                  </div>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'rgba(255,255,255,0.6)', maxWidth: 380 }}>
                คณะกรรมการสภานักเรียนโรงเรียนสรรพวิทยาคม อำเภอแม่สอด จังหวัดตาก — ระบบสารสนเทศสภานักเรียน พัฒนาขึ้นเพื่อการบริหารงานและให้บริการข้อมูลข่าวสารแก่คณะครูและนักเรียน
              </p>
            </div>

            <div className="swsc-footer-col">
              <h4>ลิงก์ด่วน</h4>
              <a href={`${homeUrl}#/home`}>หน้าแรก</a>
              <a href={`${homeUrl}#/news`}>ข่าวสารสภา</a>
              <a href={`${homeUrl}#/events`}>ปฏิทินกิจกรรม</a>
              <a href={`${homeUrl}#/structure`}>โครงสร้างสภาฯ</a>
            </div>

            <div className="swsc-footer-col">
              <h4>ข้อมูลบริการ &amp; เอกสาร</h4>
              <a href={`${homeUrl}#/certificates`}>ค้นหาเกียรติบัตร</a>
              <a href={`${homeUrl}#/documents`}>คลังเอกสารวิชาการ</a>
              <a href={`${homeUrl}#/regulations`}>ระเบียบสภาฯ</a>
              <a href={`${homeUrl}#/manual`}>คู่มือปฏิบัติงาน</a>
            </div>

            <div className="swsc-footer-col">
              <h4>เสนอแนะ &amp; ติดต่อ</h4>
              <a href={`${homeUrl}#/suggestions`}>กล่องข้อเสนอแนะ</a>
              <a href={`${homeUrl}#/contact`}>ช่องทางติดต่อสภา</a>
              <a href="https://www.sappha.ac.th" target="_blank" rel="noopener noreferrer">เว็บไซต์โรงเรียน</a>
              <a href={`${homeUrl}admin/#/admin-recruitment`}>ระบบตรวจใบสมัคร คณะกรรมการสภานักเรียน</a>
            </div>
          </div>

          <div className="swsc-footer-divider" />

          <div className="swsc-footer-bottom">
            <span>© 2569 คณะกรรมการสภานักเรียนโรงเรียนสรรพวิทยาคม. สงวนลิขสิทธิ์ทั้งหมด.</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              Developed by
              <span style={{ color: 'var(--gold-400)', fontWeight: 700 }}>ฝ่ายโสตทัศนศึกษา</span>
            </span>
          </div>
        </div>
      </footer>

      {/* ── Modal: Read-Only Member Viewer (Leader / Self) ── */}
      {viewingMember && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setViewingMemberId(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, color: '#2d1046' }}>ข้อมูลสมาชิกพรรค (ดูอย่างเดียว)</h3>
                  <StatusPill status={viewingMember.member_status} map={MEMBER_STATUS_META} />
                </div>
                <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                  สมาชิกแต่ละคนต้องกรอกข้อมูลและอัปโหลดเอกสารด้วยบัญชีของตนเองเท่านั้น
                </div>
              </div>
              <button type="button" onClick={() => setViewingMemberId(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {viewingMember.review_note && (
              <div className="notice-bar notice-error" style={{ marginBottom: 12 }}>
                <span><strong>เหตุผล/หมายเหตุจากคณะกรรมการสภานักเรียน:</strong> {viewingMember.review_note}</span>
              </div>
            )}

            <div className="form-grid">
              <div className="form-field">
                <label>ชื่อ-นามสกุล</label>
                <input readOnly disabled value={`${viewingMember.prefix || ''}${viewingMember.full_name || '-'}`} />
              </div>
              <div className="form-field">
                <label>ชื่อเล่น</label>
                <input readOnly disabled value={viewingMember.nickname || '-'} />
              </div>
              <div className="form-field">
                <label>เลขประจำตัวนักเรียน</label>
                <input readOnly disabled value={viewingMember.student_id || '-'} />
              </div>
              <div className="form-field">
                <label>อีเมลโรงเรียน</label>
                <input readOnly disabled value={viewingMember.email || '-'} />
              </div>
              <div className="form-field">
                <label>ห้องเรียน ม.4</label>
                <input readOnly disabled value={viewingMember.classroom || '-'} />
              </div>
              <div className="form-field">
                <label>แผนการเรียน</label>
                <input readOnly disabled value={resolveStudyPlan(viewingMember.classroom, viewingMember.study_plan) || '-'} />
              </div>
              <div className="form-field">
                <label>เกรดเฉลี่ยสะสม (GPAX)</label>
                <input
                  readOnly
                  disabled
                  value={viewingMember.gpax !== null && viewingMember.gpax !== undefined ? Number(viewingMember.gpax).toFixed(2) : '-'}
                />
              </div>
              <div className="form-field">
                <label>เบอร์โทรศัพท์</label>
                <input readOnly disabled value={viewingMember.phone || '-'} />
              </div>
              <div className="form-field full">
                <label>ตำแหน่งในพรรค</label>
                <input readOnly disabled value={viewingMember.position_label || POSITION_MAP[viewingMember.position_key]?.label || '-'} />
              </div>
              <div className="form-field full">
                <label>ประสบการณ์หรือผลงาน</label>
                <textarea readOnly disabled rows={2} value={viewingMember.experience || '-'} />
              </div>

              <div className="form-field full" style={{ marginTop: 6 }}>
                <label>สถานะเอกสารประกอบการสมัคร (3 รายการ)</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {REQUIRED_DOCS.map((doc) => {
                    const onlineConsent = hasOnlineGuardianConsent(viewingMember);
                    const path = viewingMember[doc.field] || '';
                    const docStatus = viewingMember[doc.statusField] || 'pending';
                    const isReturnedDoc = docStatus === 'revision_requested';
                    const isConsentOnline = doc.key === 'consent' && !path && onlineConsent;
                    const isUploaded = Boolean(path) || isConsentOnline;
                    const ext = path ? path.split('.').pop()?.toUpperCase() : '';
                    return (
                      <div
                        key={doc.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: `1px solid ${isReturnedDoc ? '#fda4af' : isUploaded ? '#bbf7d0' : '#e2e8f0'}`,
                          background: isReturnedDoc ? '#fff1f2' : isUploaded ? '#f0fdf4' : '#f8fafc',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>{doc.shortLabel}</strong>
                          {path ? (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              fontSize: 12, fontWeight: 700, color: '#047857',
                              background: '#dcfce7', padding: '2px 8px', borderRadius: 999,
                            }}>
                              <CheckCircle2 size={12} /> อัปโหลดแล้ว{ext ? ` (${ext})` : ''}
                            </span>
                          ) : isConsentOnline ? (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              fontSize: 12, fontWeight: 700, color: '#047857',
                              background: '#dcfce7', padding: '2px 8px', borderRadius: 999,
                            }}>
                              <CheckCircle2 size={12} /> เซ็นออนไลน์แล้ว
                            </span>
                          ) : (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              fontSize: 12, fontWeight: 600, color: '#64748b',
                              background: '#e2e8f0', padding: '2px 8px', borderRadius: 999,
                            }}>
                              ยังไม่อัปโหลด
                            </span>
                          )}
                          <StatusPill status={docStatus} map={MEMBER_STATUS_META} />
                        </div>

                        {path && (
                          <button
                            type="button"
                            className="btn-outline"
                            style={{ fontSize: 12, padding: '5px 10px' }}
                            onClick={() => handleViewDoc(viewingMember.id, path)}
                          >
                            <Eye size={13} /> ดูไฟล์
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="form-field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                {viewingMember.id === myMember?.id && canEditMyForm && (
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => {
                      setViewingMemberId(null);
                      setWorkspaceTab('me');
                    }}
                  >
                    ไปแก้ไขใบสมัครของฉัน
                  </button>
                )}
                <button type="button" className="btn-purple" onClick={() => setViewingMemberId(null)}>
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Print Overlays (ONLY reachable after login!) ── */}
      {isSchoolUser && printApp && (
        <ApplicationFormPrint
          mode={printApp.mode}
          member={printApp.member}
          party={printApp.party}
          members={printApp.members}
          photoData={printApp.photoData}
          photoMap={printApp.photoMap}
          attachments={printApp.attachments}
          attachmentsMap={printApp.attachmentsMap}
          targetCount={printApp.targetCount || targetCount}
          onClose={() => setPrintApp(null)}
        />
      )}

      {/* ── Official Google Sign-In Modal ── */}
      {showSignInModal && (
        <GoogleSignInModal
          supabaseClient={supabase}
          allowedDomain={allowedDomain}
          onClose={() => setShowSignInModal(false)}
          onError={(msg) => showNotice('error', msg)}
          onSuccess={() => {
            setShowSignInModal(false);
            showNotice('success', 'เข้าสู่ระบบด้วยอีเมลโรงเรียนเรียบร้อยแล้ว');
          }}
        />
      )}

      {/* ── Post-Login Application Guide & PDPA Data Consent Modal ── */}
      {isSchoolUser && myState?.eligible !== false && Boolean(myState) && viewMode === 'workspace' && !hasAcceptedPdpa && createPortal(
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="คำแนะนำการสมัครและยินยอมการเก็บข้อมูลส่วนบุคคล">
          <div className="pdpa-modal">
            <div className="pdpa-modal-head">
              <div className="pdpa-modal-icon">
                <ShieldCheck size={24} />
              </div>
              <div>
                <h3>คำแนะนำการสมัครและการคุ้มครองข้อมูลส่วนบุคคล (PDPA)</h3>
                <p>กรุณาอ่านข้อควรทราบและกดยินยอมก่อนเข้าสู่ระบบรับสมัครคณะกรรมการสภานักเรียน ปีการศึกษา {ACADEMIC_YEAR}</p>
              </div>
            </div>

            <div className="pdpa-modal-body">
              <div className="pdpa-section">
                <div className="pdpa-section-title">ข้อควรทราบก่อนเริ่มกรอกใบสมัคร</div>
                <ul className="pdpa-list">
                  <li>ข้อมูลชื่อ-นามสกุล เลขประจำตัว และห้องเรียน ม.4 ดึงจากฐานข้อมูลโรงเรียนโดยอัตโนมัติ (ไม่สามารถแก้ไขได้)</li>
                  <li>สมาชิกทั่วไปให้กรอก <strong>รหัสเชิญ</strong> หรือกดผ่าน <strong>ลิงก์เชิญจากหัวหน้าพรรค</strong> (เฉพาะหัวหน้าพรรค 1 คนเท่านั้นที่กดสร้างพรรคใหม่)</li>
                  <li>ระบบบันทึกข้อมูลอัตโนมัติระหว่างกรอก แต่ต้องกดปุ่ม <strong>&ldquo;ยืนยันและส่งใบสมัครของฉัน&rdquo;</strong> ในขั้นที่ 4 เพื่อล็อกและส่งใบสมัครให้สมบูรณ์</li>
                  <li>เตรียมไฟล์ <strong>ใบแสดงผลการเรียน (ปพ.6)</strong> และ <strong>หลักฐานรับรองความประพฤติ</strong> เป็นไฟล์ภาพหรือ PDF ให้ชัดเจนก่อนอัปโหลด</li>
                </ul>
              </div>

              <div className="pdpa-section pdpa-privacy-box">
                <div className="pdpa-section-title">การเก็บรวบรวมและใช้ข้อมูลส่วนบุคคล (PDPA)</div>
                <p>
                  คณะกรรมการสภานักเรียนโรงเรียนสรรพวิทยาคมจะเก็บรวบรวมข้อมูลส่วนบุคคลของคุณ ได้แก่ ชื่อ-นามสกุล เลขประจำตัวนักเรียน วันเดือนปีเกิด หมายเลขโทรศัพท์ ผลการเรียน (GPAX) ลายมือชื่อผู้สมัครและผู้ปกครอง รวมถึงเอกสารประกอบการสมัคร (ปพ.6 และใบรับรองความประพฤติ) เพื่อวัตถุประสงค์ในการตรวจสอบคุณสมบัติและดำเนินการเลือกตั้งคณะกรรมการสภานักเรียน ประจำปีการศึกษา {ACADEMIC_YEAR} เท่านั้น
                </p>
                <p style={{ marginBottom: 0 }}>
                  เอกสารและข้อมูลทั้งหมดจะถูกจัดเก็บในระบบส่วนตัวอย่างปลอดภัย จำกัดสิทธิ์การเข้าถึงเฉพาะคณะกรรมการสภานักเรียนและครูที่ปรึกษาที่ได้รับมอบหมาย และจะไม่นำไปเผยแพร่หรือใช้เพื่อวัตถุประสงค์อื่นโดยไม่ได้รับอนุญาต
                </p>
              </div>

              <label className="pdpa-consent-check">
                <input
                  type="checkbox"
                  checked={pdpaChecked}
                  onChange={(e) => setPdpaChecked(e.target.checked)}
                />
                <span>
                  ข้าพเจ้าได้อ่านคำแนะนำการสมัครและยินยอมให้คณะกรรมการสภานักเรียนโรงเรียนสรรพวิทยาคม เก็บรวบรวม ใช้ และตรวจสอบข้อมูลส่วนบุคคลและเอกสารประกอบการสมัคร เพื่อดำเนินการรับสมัครคณะกรรมการสภานักเรียน ปีการศึกษา {ACADEMIC_YEAR}
                </span>
              </label>
            </div>

            <div className="pdpa-modal-foot">
              <button type="button" className="btn-outline" onClick={handleSignOut}>
                <LogOut size={15} /> ออกจากระบบ
              </button>
              <button
                type="button"
                className="btn-purple"
                disabled={!pdpaChecked}
                onClick={handleAcceptPdpa}
              >
                <Check size={16} /> รับทราบและดำเนินการต่อ
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* ── Global Branded Action Loading Overlay ── */}
      <LoadingOverlay
        visible={Boolean(printBusy || uploadingKey || busy)}
        title={
          printBusy === 'bundle'
            ? 'กำลังเตรียมชุดเอกสารทั้งพรรค (PDF)...'
            : printBusy === 'single'
              ? 'กำลังเตรียมเอกสารใบสมัครและไฟล์แนบ...'
              : uploadingKey?.endsWith(':photo')
                ? 'กำลังอัปโหลดรูปถ่ายชุดนักเรียน...'
                : uploadingKey
                  ? 'กำลังอัปโหลดและตรวจสอบเอกสารด้วย AI...'
                  : 'กำลังบันทึกและส่งข้อมูล...'
        }
        subtitle={
          printBusy === 'bundle'
            ? 'กำลังดึงรูปภาพและแปลงไฟล์แนบของสมาชิกทุกคน อาจใช้เวลาสักครู่'
            : printBusy === 'single'
              ? 'กำลังจัดหน้าใบสมัคร ปพ.6 และใบรับรองความประพฤติ'
              : uploadingKey
                ? 'กรุณารอจนกว่าการอัปโหลดจะเสร็จสมบูรณ์ อย่าเพิ่งปิดหน้านี้'
                : 'กรุณารอสักครู่ ระบบกำลังยืนยันข้อมูลกับเซิร์ฟเวอร์'
        }
      />
    </div>
  );
}
