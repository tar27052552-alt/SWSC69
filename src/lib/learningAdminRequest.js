import { supabase } from '../supabaseClient';
import { fetchWithDeadline } from './requestDeadline';

const reads = new Set(['list', 'read_quiz', 'learner_overview', 'learner_roster', 'learner_detail', 'certificate_jobs', 'lookup_certificate']);

async function getValidAccessToken(forceRefresh = false) {
  let { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  const expiresMs = session?.expires_at ? session.expires_at * 1000 : 0;
  if (forceRefresh || !session?.access_token || (expiresMs && expiresMs < Date.now() + 60_000)) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data?.session?.access_token) {
      session = refreshed.data.session;
    }
  }
  if (!session?.access_token) throw new Error('เซสชันหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่');
  return session.access_token;
}

export async function adminRequest(body) {
  const send = async (token) => {
    const { response, text } = await fetchWithDeadline(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/learning-admin`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }, 30000, !reads.has(body.action));
    let data;
    try { data = JSON.parse(text); } catch { data = { error: text || 'โหลดข้อมูลไม่สำเร็จ' }; }
    return { response, data };
  };

  let token = await getValidAccessToken(false);
  let { response, data } = await send(token);
  if (response.status === 401) {
    token = await getValidAccessToken(true);
    ({ response, data } = await send(token));
  }
  if (!response.ok || data?.error) throw new Error(data?.error || 'โหลดข้อมูลไม่สำเร็จ');
  return data;
}
