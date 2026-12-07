import { supabase } from '../supabaseClient';
import { applySupabase } from './applySupabaseClient';

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/recruitment`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

async function getFreshAccessToken(authClient, forceRefresh = false) {
  let { data: { session } } = await authClient.auth.getSession();
  const isExpiringSoon = !session?.expires_at || (session.expires_at * 1000 - Date.now() < 60_000);
  if (forceRefresh || !session?.access_token || isExpiringSoon) {
    const { data: refreshed } = await authClient.auth.refreshSession();
    if (refreshed?.session?.access_token) {
      session = refreshed.session;
    }
  }
  return session?.access_token || null;
}

export async function callRecruitment(payload, { requireAuth = true, client = null } = {}) {
  const isAdminAction = String(payload?.action || '').startsWith('admin_');
  const authClient = client || (isAdminAction ? supabase : applySupabase);

  const runFetch = async (forceRefresh = false) => {
    const headers = {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
    };

    if (requireAuth) {
      const token = await getFreshAccessToken(authClient, forceRefresh);
      if (!token) {
        throw new Error(isAdminAction ? 'เซสชันแอดมินหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่' : 'กรุณาเข้าสู่ระบบด้วยอีเมลโรงเรียน (@sappha.ac.th)');
      }
      headers.Authorization = `Bearer ${token}`;
    } else {
      headers.Authorization = `Bearer ${ANON_KEY}`;
    }

    return fetch(FUNCTION_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  };

  let res = await runFetch(false);
  if (requireAuth && res.status === 401) {
    res = await runFetch(true);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `คำขอล้มเหลว (${res.status})`);
  }
  return data;
}

export async function uploadRecruitmentDoc({ memberId, docType, file, expectedGpax = null }) {
  const allowed = docType === 'photo'
    ? ['image/jpeg', 'image/png', 'image/webp']
    : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (!allowed.includes(file.type)) {
    throw new Error(
      docType === 'photo'
        ? 'รูปถ่ายชุดนักเรียนรองรับเฉพาะไฟล์ JPG, PNG หรือ WebP เท่านั้น'
        : 'รองรับเฉพาะไฟล์ JPG, PNG, WebP หรือ PDF เท่านั้น'
    );
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('ขนาดไฟล์ต้องไม่เกิน 10 MB');
  }

  const { path, token } = await callRecruitment({
    action: 'get_upload_url',
    memberId,
    docType,
    mimeType: file.type,
  });

  const { error } = await applySupabase.storage
    .from('recruitment-docs')
    .uploadToSignedUrl(path, token, file, { contentType: file.type });

  if (error) {
    throw new Error(error.message || 'อัปโหลดไฟล์ไม่สำเร็จ');
  }

  let verification = null;
  if (docType === 'grade' || docType === 'conduct') {
    const res = await callRecruitment({
      action: 'verify_doc',
      memberId,
      docType,
      path,
      expectedGpax,
    });
    verification = res?.verification || null;
  }

  return { path, verification };
}

export async function uploadAdminRecruitmentFile({ memberId, docType, file }) {
  const allowed = docType === 'photo'
    ? ['image/jpeg', 'image/png', 'image/webp']
    : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (!allowed.includes(file.type)) {
    throw new Error(
      docType === 'photo'
        ? 'รูปถ่ายชุดนักเรียนรองรับเฉพาะไฟล์ JPG, PNG หรือ WebP เท่านั้น'
        : 'รองรับเฉพาะไฟล์ JPG, PNG, WebP หรือ PDF เท่านั้น'
    );
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('ขนาดไฟล์ต้องไม่เกิน 10 MB');
  }

  const { path, token } = await callRecruitment({
    action: 'admin_get_upload_url',
    memberId,
    docType,
    mimeType: file.type,
  });

  const { error } = await supabase.storage
    .from('recruitment-docs')
    .uploadToSignedUrl(path, token, file, { contentType: file.type });

  if (error) {
    throw new Error(error.message || 'อัปโหลดไฟล์ไม่สำเร็จ');
  }

  return callRecruitment({
    action: 'admin_attach_member_file',
    memberId,
    docType,
    path,
  });
}
