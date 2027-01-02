import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/auth.ts';

const ACADEMIC_YEAR = 2570;
const BUCKET = 'recruitment-docs';
const ALLOWED_DOC_TYPES = new Set(['grade', 'conduct', 'consent', 'photo']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_CLASSROOMS = new Set(Array.from({ length: 14 }, (_, i) => `ม.4/${i + 1}`));
const APPLY_PORTAL_URL = 'https://swscofficial.com/apply/';
const ADMIN_RECRUITMENT_URL = 'https://swscofficial.com/admin/#/admin-recruitment';
const ADMIN_NOTIFY_EMAIL = 'swscsappha@sappha.ac.th';

function escapeEmailHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRecruitmentEmailHtml(opts: {
  badgeText: string;
  badgeBg: string;
  badgeColor: string;
  title: string;
  greeting: string;
  bodyHtml: string;
  noteText?: string;
  ctaLabel: string;
  ctaUrl: string;
}): string {
  const noteBlock = opts.noteText
    ? `<div style="margin:16px 0;padding:14px 16px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:8px;color:#991b1b;font-size:14px;line-height:1.6;">
        <div style="font-weight:700;margin-bottom:4px;">หมายเหตุจากคณะกรรมการสภานักเรียน:</div>
        <div style="white-space:pre-line;">${escapeEmailHtml(opts.noteText)}</div>
      </div>`
    : '';
  return `<!DOCTYPE html>
<html lang="th">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px 12px;background:#f5f3ff;font-family:'Prompt','Sarabun',Tahoma,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e9d5ff;box-shadow:0 8px 24px rgba(76,29,149,0.08);">
    <div style="background:linear-gradient(135deg,#3b0764,#6d28d9);padding:22px 24px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:0.6px;opacity:0.9;font-weight:600;">SWSC.OFFICIAL • ปีการศึกษา ${ACADEMIC_YEAR}</div>
      <div style="font-size:19px;font-weight:700;margin-top:4px;">ระบบรับสมัครคณะกรรมการสภานักเรียน</div>
    </div>
    <div style="padding:24px;">
      <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:${opts.badgeBg};color:${opts.badgeColor};font-size:12.5px;font-weight:700;margin-bottom:12px;">
        ${escapeEmailHtml(opts.badgeText)}
      </div>
      <h2 style="margin:0 0 12px;font-size:19px;color:#111827;line-height:1.4;">${escapeEmailHtml(opts.title)}</h2>
      <p style="margin:0 0 12px;font-size:14.5px;line-height:1.7;color:#374151;">${escapeEmailHtml(opts.greeting)}</p>
      <div style="font-size:14.5px;line-height:1.75;color:#374151;">${opts.bodyHtml}</div>
      ${noteBlock}
      <div style="margin-top:22px;text-align:center;">
        <a href="${escapeEmailHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 26px;background:#6d28d9;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14.5px;">
          ${escapeEmailHtml(opts.ctaLabel)}
        </a>
      </div>
    </div>
    <div style="padding:14px 24px;background:#faf5ff;border-top:1px solid #f3e8ff;font-size:12px;color:#6b7280;text-align:center;line-height:1.6;">
      อีเมลฉบับนี้ส่งอัตโนมัติจากระบบรับสมัครคณะกรรมการสภานักเรียน โรงเรียนสรรพวิทยาคม<br/>
      หากมีข้อสงสัยติดต่อ ${ADMIN_NOTIFY_EMAIL}
    </div>
  </div>
</body>
</html>`;
}

async function sendRecruitmentEmail(params: { to: string; subject: string; htmlBody: string }): Promise<{ sent: boolean; error?: string }> {
  const mailerUrl = (Deno.env.get('RECRUITMENT_MAILER_URL') || '').trim();
  const mailerSecret = (Deno.env.get('RECRUITMENT_MAILER_SECRET') || '').trim();
  const to = String(params.to || '').trim();
  if (!mailerUrl || !mailerSecret || !to || !to.includes('@')) {
    return { sent: false, error: 'ไม่ได้ตั้งค่าเมลหรือไม่มีอีเมลผู้รับ' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(mailerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        secret: mailerSecret,
        to,
        subject: params.subject,
        htmlBody: params.htmlBody,
      }),
    });
    const rawText = await res.text().catch(() => '');
    if (!res.ok) {
      console.warn('Recruitment mailer HTTP error:', res.status, rawText.slice(0, 300));
      return { sent: false, error: `HTTP ${res.status}` };
    }
    const trimmed = rawText.trim();
    if (trimmed.startsWith('<')) {
      console.warn('Recruitment mailer HTML error:', res.status, trimmed.slice(0, 200));
      return { sent: false, error: 'ระบบส่งเมลตอบกลับผิดพลาด (HTML)' };
    }
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          if (parsed.ok === false || parsed.success === false || parsed.status === 'error' || Boolean(parsed.error)) {
            const msg = String(parsed.error || parsed.message || 'ส่งอีเมลไม่สำเร็จ').slice(0, 200);
            console.warn('Recruitment mailer JSON error:', msg);
            return { sent: false, error: msg };
          }
        }
      } catch {
        // Non-JSON, non-HTML 2xx response — treat as accepted
      }
    }
    return { sent: true };
  } catch (err) {
    console.warn('Recruitment mailer exception:', err);
    return { sent: false, error: err instanceof Error ? err.message : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

async function broadcastRecruitmentChange(params: {
  senderId?: string;
  scope: 'member' | 'party' | 'settings' | 'all';
  action: string;
  partyId?: string | null;
  memberId?: string | null;
}): Promise<void> {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!supabaseUrl || !serviceKey) return;

  const payload = {
    eventId: crypto.randomUUID(),
    senderId: String(params.senderId || '').trim() || 'server',
    scope: params.scope,
    action: params.action,
    partyId: params.partyId ?? null,
    memberId: params.memberId ?? null,
    ts: Date.now(),
  };

  const runBroadcast = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [
            {
              topic: 'recruitment-live-2570',
              event: 'recruitment_changed',
              payload,
              private: false,
            },
          ],
        }),
      });
    } catch {
      // Non-blocking best-effort broadcast
    } finally {
      clearTimeout(timer);
    }
  };

  const promise = runBroadcast().catch(() => {});
  try {
    const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (rt && typeof rt.waitUntil === 'function') {
      rt.waitUntil(promise);
      return;
    }
  } catch {
    // Ignore missing EdgeRuntime
  }
  await promise;
}

function sanitizeSignatureData(raw: unknown): string | null {
  if (raw === '' || raw === null || raw === undefined) return '';
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('data:image/png;base64,') || trimmed.length > 350000) return null;
  return trimmed;
}

function isValidMemberStoragePath(path: unknown, partyId: string, memberId: string): boolean {
  if (typeof path !== 'string') return false;
  const clean = path.trim();
  if (!clean) return true; // empty string clears the path
  if (clean.includes('..') || clean.includes('\\')) return false;
  return clean.startsWith(`${ACADEMIC_YEAR}/${partyId}/${memberId}/`);
}

// Google Drive folder IDs for M4 student photos ("รวมรูปนักเรียน 2569" -> M4 -> 4.1..4.14)
const M4_DRIVE_FOLDERS: Record<string, string> = {
  'ม.4/1': '1WXOxEvDFU4LDkohvRULhssJW19arAgWl',
  'ม.4/2': '1YQmfXxwGyB6iicKPyYcD2FG9yxaU_1Cz',
  'ม.4/3': '10aSXTekBlEPUTlQyfBHxxGm4odmkxVc8',
  'ม.4/4': '16Fa1FP5Xc-fmkTy2T3qg3RMWP3ReTH_0',
  'ม.4/5': '1zuvU8ZDM8nrBi1lpChmKAl2TfTFzTt0-',
  'ม.4/6': '1QT28sjSqtonqoKfYePLnaaZbH41-pZ4U',
  'ม.4/7': '1rw6I4p3vmJJ_dLvq78UbwXjYoFvIv3R7',
  'ม.4/8': '1yZ_U5QS2GqERZT9rXoMhK6bTnaOgsFSh',
  'ม.4/9': '1iWice2bZq73M5yBytVz_Bn8vELl-OBtd',
  'ม.4/10': '1SrXE0nhiClVJOOQTAMqNaDHc-kZWNd7j',
  'ม.4/11': '1pnuQXP4Tpl9z4JPjV6wGhzgluZ8zF5d-',
  'ม.4/12': '1CwV8nQVhXfms-OjjGLdEesDjAYrHO4S0',
  'ม.4/13': '1RA5p1woRFKJQzZhyEfBbqRNzJHUrkT3l',
  'ม.4/14': '1NAD6sHGzOQsPC_CS4syaYS4ul1cNhof8',
};

const folderIndexCache = new Map<string, { at: number; files: Record<string, string> }>();

async function getDriveFolderIndex(folderId: string): Promise<Record<string, string>> {
  const cached = folderIndexCache.get(folderId);
  if (cached && Date.now() - cached.at < 15 * 60 * 1000) return cached.files;
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${folderId}#list`);
  if (!res.ok) return {};
  const html = await res.text();
  const re = /href="https:\/\/drive\.google\.com\/file\/d\/([^"?\/]+)[^"]*"[^>]*>.*?<div class="flip-entry-title">([^<]+)<\/div>/gs;
  const files: Record<string, string> = {};
  for (const m of html.matchAll(re)) {
    const fileId = m[1];
    const title = m[2].trim();
    const stem = title.replace(/\.[^.]+$/, '').trim().toLowerCase();
    if (stem) files[stem] = fileId;
  }
  folderIndexCache.set(folderId, { at: Date.now(), files });
  return files;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function normalizeThaiName(raw: string): string {
  return String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|น\.ส\.|นาง)\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function resolvePrefixByAge(prefix: string, birthDate?: string | null): string {
  const clean = String(prefix || '').trim();
  if (!clean || !birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return clean;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const nowStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [ny, nm, nd] = nowStr.split('-').map(Number);
  let age = ny - by;
  if (nm < bm || (nm === bm && nd < bd)) age -= 1;
  if (age >= 15) {
    if (clean === 'เด็กชาย' || clean === 'ด.ช.') return 'นาย';
    if (clean === 'เด็กหญิง' || clean === 'ด.ญ.') return 'นางสาว';
  }
  return clean;
}

function thaiToArabicDigits(raw: unknown): string {
  return String(raw ?? '').replace(/[๐-๙]/g, (ch) => String(ch.charCodeAt(0) - 0x0e50));
}

function extractFirstJsonObject(raw: string): string {
  let cleaned = String(raw || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = cleaned.indexOf('{');
  if (start === -1) return cleaned;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          return cleaned.slice(start, i + 1);
        }
      }
    }
  }
  return cleaned.slice(start);
}

function stripAiWarningTags(raw: unknown): string {
  return String(raw ?? '')
    .split(/\r?\n/)
    .filter((line) => !/^\[AI เตือน:[^\]]*\]$/.test(line.trim()))
    .join('\n')
    .replace(/\[AI เตือน:[^\]]*\]/g, '')
    .trim();
}

function doesNameMatch(expectedFullName: string, foundName: string, expectedStudentId: string, foundStudentId: string): boolean {
  const cleanExpId = thaiToArabicDigits(expectedStudentId).replace(/\D/g, '').trim();
  const cleanFoundId = thaiToArabicDigits(foundStudentId).replace(/\D/g, '').trim();
  if (cleanExpId && cleanFoundId && cleanExpId === cleanFoundId) return true;

  const exp = normalizeThaiName(expectedFullName);
  const fnd = normalizeThaiName(foundName);
  if (!exp || !fnd) return false;
  if (exp === fnd || fnd.includes(exp) || exp.includes(fnd)) return true;

  const expTokens = exp.split(' ').filter((t) => t.length >= 2);
  if (expTokens.length >= 2) {
    return expTokens.every((t) => fnd.includes(t));
  }
  return false;
}

interface DocVerifyResult {
  passed: boolean;
  status: 'verified' | 'warning' | 'rejected' | 'skipped';
  message: string;
  extracted?: {
    detected_doc_type?: string;
    student_name_found?: string;
    student_id_found?: string;
    gpax_found?: number | null;
    conduct_result_found?: string;
  };
}

async function verifyDocumentWithGemini(params: {
  fileBytes: Uint8Array;
  mimeType: string;
  docType: 'grade' | 'conduct';
  expectedName: string;
  expectedStudentId: string;
  expectedGpax: number | null;
  minGpax: number;
}): Promise<DocVerifyResult> {
  const apiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    return { passed: true, status: 'skipped', message: '' };
  }

  const { fileBytes, mimeType, docType, expectedName, expectedStudentId, expectedGpax, minGpax } = params;
  const isPdf = mimeType === 'application/pdf';
  const promptText = docType === 'grade'
    ? `คุณคือระบบตรวจสอบเอกสารรับสมัครสภานักเรียน โรงเรียนสรรพวิทยาคม
ตรวจสอบไฟล์นี้ว่าเป็น "ใบแสดงผลการเรียน" จริงหรือไม่ (เช่น แบบรายงานประจำตัวนักเรียน / ปพ.6 / ปพ.1 / แคปหน้าจอระบบดูเกรดโรงเรียน SGS ที่แสดงตารางเกรดและ GPA/GPAX)
ห้ามผ่านหากเป็นรูปเซลฟี่ รูปทั่วไป รูปมีม ภาพว่าง หรือเอกสารอื่นที่ไม่ใช่ใบแสดงผลการเรียน
กรุณาดึงข้อมูลต่อไปนี้จากเอกสารอย่างแม่นยำ:
- readable: true ถ้าอ่านข้อความ/ตัวเลขหลักในเอกสารได้, false ถ้าภาพเบลอ มืด หรือแตกจนอ่านไม่ได้จริงๆ
- is_valid_doc_type: true ถ้าเป็นใบแสดงผลการเรียน (ปพ.6/ปพ.1/แบบรายงานประจำตัวนักเรียน/ระบบดูเกรด)
- detected_doc_type: ระบุสั้นๆ เป็นภาษาไทยว่าเอกสารนี้คืออะไร
- student_name_found: ชื่อ-นามสกุลนักเรียนที่ปรากฏในเอกสาร (ถ้าไม่พบให้เว้นว่าง "")
- student_id_found: เลขประจำตัวนักเรียนที่ปรากฏในเอกสาร เช่น 33000 (ถ้าไม่พบให้เว้นว่าง "")
- gpax_found: ตัวเลข "เกรดเฉลี่ยสะสมรวม (GPAX)" เท่านั้น หากเอกสารมีทั้งเกรดเฉลี่ยประจำภาคเรียน (GPA) และเกรดเฉลี่ยสะสมรวม (GPAX) ให้เลือกใช้ค่าเกรดเฉลี่ยสะสมรวม (GPAX) เสมอ ตอบเป็นข้อความตัวเลขอารบิก เช่น "3.97" (ถ้าอ่านไม่ได้ให้เว้นว่าง "")
- conduct_result_found: ผลการประเมินคุณลักษณะอันพึงประสงค์ถ้ามี (ถ้าไม่มีให้เว้นว่าง "")
- reason_th: อธิบายสั้นๆ 1 ประโยคเป็นภาษาไทย`
    : `คุณคือระบบตรวจสอบเอกสารรับสมัครสภานักเรียน โรงเรียนสรรพวิทยาคม
ตรวจสอบไฟล์นี้ว่าเป็น "หลักฐานคุณลักษณะอันพึงประสงค์ / ใบรับรองความประพฤติ" จริงหรือไม่ (ยอมรับทั้งใบรับรองจากฝ่ายปกครอง/ครูที่ปรึกษา, แบบรายงานประจำตัวนักเรียน/ปพ.6 ที่มีช่องผลการประเมินคุณลักษณะอันพึงประสงค์, หรือหน้าจอระบบโรงเรียนที่แสดงผลคุณลักษณะอันพึงประสงค์)
ห้ามผ่านหากเป็นรูปเซลฟี่ รูปทั่วไป รูปมีม ภาพว่าง หรือเอกสารที่ไม่เกี่ยวข้อง
กรุณาดึงข้อมูลต่อไปนี้จากเอกสารอย่างแม่นยำ:
- readable: true ถ้าอ่านข้อความในเอกสารได้, false ถ้าภาพเบลอ มืด หรือแตกจนอ่านไม่ได้จริงๆ
- is_valid_doc_type: true ถ้าเป็นใบรับรองความประพฤติหรือเอกสารแสดงผลคุณลักษณะอันพึงประสงค์
- detected_doc_type: ระบุสั้นๆ เป็นภาษาไทยว่าเอกสารนี้คืออะไร
- student_name_found: ชื่อ-นามสกุลนักเรียนที่ปรากฏในเอกสาร (ถ้าไม่พบให้เว้นว่าง "")
- student_id_found: เลขประจำตัวนักเรียนที่ปรากฏในเอกสาร (ถ้าไม่พบให้เว้นว่าง "")
- gpax_found: ""
- conduct_result_found: ผลการประเมินคุณลักษณะอันพึงประสงค์ เช่น "3 = ดีเยี่ยม" หรือ "ผ่าน" (ถ้าไม่พบให้เว้นว่าง "")
- reason_th: อธิบายสั้นๆ 1 ประโยคเป็นภาษาไทย`;

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-helium'];
  const fileBase64 = bytesToBase64(fileBytes);
  try {
    let payload: Record<string, unknown> | null = null;
    for (const modelName of modelsToTry) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: modelName,
            store: false,
            input: [
              { type: 'text', text: promptText },
              {
                type: isPdf ? 'document' : 'image',
                data: fileBase64,
                mime_type: mimeType,
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  readable: { type: 'boolean' },
                  is_valid_doc_type: { type: 'boolean' },
                  detected_doc_type: { type: 'string' },
                  student_name_found: { type: 'string' },
                  student_id_found: { type: 'string' },
                  gpax_found: { type: 'string' },
                  conduct_result_found: { type: 'string' },
                  reason_th: { type: 'string' },
                },
                required: ['readable', 'is_valid_doc_type', 'detected_doc_type', 'student_name_found', 'student_id_found', 'gpax_found', 'reason_th'],
              },
            },
          }),
        });

        if (res.ok) {
          payload = await res.json();
          break;
        }
        const errBody = await res.text().catch(() => '');
        console.warn(`Gemini verify HTTP error (${modelName}):`, res.status, errBody.slice(0, 400));
        // Retry next model on 503/429/404/500
        if (![429, 500, 502, 503, 504, 404].includes(res.status)) break;
      } catch (modelErr) {
        console.warn(`Gemini verify attempt failed (${modelName}):`, modelErr);
      } finally {
        clearTimeout(timer);
      }
    }

    if (!payload) {
      return {
        passed: true,
        status: 'warning',
        message: 'อัปโหลดเอกสารแล้ว (ระบบตรวจเอกสารอัตโนมัติไม่ว่างชั่วคราว — รอคณะกรรมการตรวจด้วยตนเอง)',
      };
    }
    const partsFromOutputs = Array.isArray(payload?.outputs) ? payload.outputs : [];
    const partsFromSteps = Array.isArray(payload?.steps)
      ? payload.steps.flatMap((s: { outputs?: unknown[]; content?: unknown[] }) =>
          Array.isArray(s?.outputs) ? s.outputs : Array.isArray(s?.content) ? s.content : [],
        )
      : [];
    const allParts = [...partsFromOutputs, ...partsFromSteps];
    const textOut = allParts
      .filter((o: { type?: string; text?: string }) => o?.type === 'text' && typeof o.text === 'string')
      .map((o: { text: string }) => o.text)
      .join('')
      .trim();

    if (!textOut) {
      return {
        passed: true,
        status: 'warning',
        message: 'อัปโหลดเอกสารแล้ว (ระบบ AI ไม่สามารถสรุปผลได้ — รอคณะกรรมการตรวจด้วยตนเอง)',
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(extractFirstJsonObject(textOut)) as Record<string, unknown>;
    } catch (parseErr) {
      console.warn('Gemini JSON parse error:', parseErr, textOut.slice(0, 300));
      return {
        passed: true,
        status: 'warning',
        message: 'อัปโหลดเอกสารแล้ว (ระบบ AI ตอบกลับไม่สมบูรณ์ — รอคณะกรรมการตรวจด้วยตนเอง)',
      };
    }
    const normalizedStudentIdFound = thaiToArabicDigits(parsed.student_id_found || '').trim();
    const rawGpaxStr = thaiToArabicDigits(parsed.gpax_found ?? '').replace(/[^\d.]/g, '').trim();
    const parsedGpaxNum = rawGpaxStr ? Number(rawGpaxStr) : null;
    const extracted = {
      detected_doc_type: String(parsed.detected_doc_type || '').trim(),
      student_name_found: String(parsed.student_name_found || '').trim(),
      student_id_found: normalizedStudentIdFound,
      gpax_found: parsedGpaxNum !== null && Number.isFinite(parsedGpaxNum) && parsedGpaxNum >= 0 && parsedGpaxNum <= 4 ? parsedGpaxNum : null,
      conduct_result_found: String(parsed.conduct_result_found || '').trim(),
    };

    if (parsed.readable === false) {
      return {
        passed: true,
        status: 'warning',
        message: 'ภาพเอกสารอาจไม่ชัดเจน ระบบ AI อ่านไม่ครบถ้วน — อัปโหลดไว้ให้คณะกรรมการตรวจด้วยตนเองแล้ว (แนะนำให้ถ่ายใหม่ให้คมชัด)',
        extracted,
      };
    }

    if (parsed.is_valid_doc_type === false) {
      const expectedLabel = docType === 'grade'
        ? 'ใบแสดงผลการเรียน (ปพ.6 / ปพ.1 / แบบรายงานประจำตัวนักเรียน)'
        : 'หลักฐานคุณลักษณะอันพึงประสงค์ / ใบรับรองความประพฤติ';
      const foundLabel = extracted.detected_doc_type ? ` (ระบบตรวจพบ: ${extracted.detected_doc_type})` : '';
      return {
        passed: false,
        status: 'rejected',
        message: `ไฟล์ที่อัปโหลดไม่ใช่${expectedLabel}${foundLabel} กรุณาเลือกไฟล์เอกสารที่ถูกต้อง`,
        extracted,
      };
    }

    // Check student name / student ID match
    if (expectedName && (extracted.student_name_found || extracted.student_id_found)) {
      if (!doesNameMatch(expectedName, extracted.student_name_found, expectedStudentId, extracted.student_id_found)) {
        return {
          passed: false,
          status: 'rejected',
          message: `ชื่อในเอกสารไม่ตรงกับผู้สมัคร (ผู้สมัคร: ${expectedName} แต่ในเอกสารพบ: ${extracted.student_name_found || extracted.student_id_found}) กรุณาอัปโหลดเอกสารของตนเอง`,
          extracted,
        };
      }
    } else if (docType === 'conduct' && expectedName && !extracted.student_name_found && !extracted.student_id_found) {
      return {
        passed: false,
        status: 'rejected',
        message: `ไม่พบชื่อของ "${expectedName}" ในเอกสารใบรับรอง กรุณาอัปโหลดไฟล์ที่เห็นชื่อ-นามสกุลผู้สมัครชัดเจน`,
        extracted,
      };
    }

    // Check GPAX on grade sheet
    if (docType === 'grade') {
      if (extracted.gpax_found === null) {
        return {
          passed: true,
          status: 'warning',
          message: 'อัปโหลด ปพ. แล้ว แต่ระบบ AI อ่านตัวเลข GPA ไม่ชัดเจน — รอคณะกรรมการตรวจด้วยตนเอง',
          extracted,
        };
      }
      if (extracted.gpax_found < minGpax) {
        return {
          passed: false,
          status: 'rejected',
          message: `เกรดเฉลี่ยในเอกสาร (${extracted.gpax_found.toFixed(2)}) ต่ำกว่าเกณฑ์ขั้นต่ำที่กำหนด (${minGpax.toFixed(2)})`,
          extracted,
        };
      }
      if (expectedGpax !== null && Math.abs(extracted.gpax_found - expectedGpax) > 0.015) {
        return {
          passed: false,
          status: 'rejected',
          message: `เกรดเฉลี่ยในเอกสาร (${extracted.gpax_found.toFixed(2)}) ไม่ตรงกับ GPAX ที่กรอกไว้ (${expectedGpax.toFixed(2)}) กรุณาแก้ไข GPAX ในขั้นที่ 1 ให้ตรงกับเอกสาร หรืออัปโหลดเอกสารที่ถูกต้อง`,
          extracted,
        };
      }
    }

    const okMsg = docType === 'grade' && extracted.gpax_found !== null
      ? `ตรวจเอกสารผ่านแล้ว — พบชื่อตรงกัน และ GPAX ${extracted.gpax_found.toFixed(2)} ตรงตามที่กรอก`
      : `ตรวจเอกสารผ่านแล้ว — พบชื่อผู้สมัครตรงตามรายชื่อ`;

    return { passed: true, status: 'verified', message: okMsg, extracted };
  } catch (err) {
    console.warn('Gemini verify exception:', err);
    return {
      passed: true,
      status: 'warning',
      message: 'อัปโหลดเอกสารแล้ว (ระบบตรวจเอกสารอัตโนมัติไม่ว่างชั่วคราว — รอคณะกรรมการตรวจด้วยตนเอง)',
    };
  }
}

async function resolveStudentPhoto(
  admin: ReturnType<typeof getAdminClient>,
  { studentId, classroom, photoPath }: { studentId: string; classroom: string; photoPath?: string | null },
) {
  // 1. Prefer explicitly uploaded school uniform photo in Supabase Storage (student fallback or admin replacement)
  const cleanPath = String(photoPath || '').trim();
  if (cleanPath && cleanPath.startsWith(`${ACADEMIC_YEAR}/`) && !cleanPath.includes('..')) {
    const { data: blob, error } = await admin.storage.from(BUCKET).download(cleanPath);
    if (!error && blob) {
      const arr = new Uint8Array(await blob.arrayBuffer());
      const ext = cleanPath.split('.').pop()?.toLowerCase() || '';
      const mimeType = blob.type && blob.type !== 'application/octet-stream'
        ? blob.type
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg';
      return { found: true, source: 'upload', path: cleanPath, mimeType, base64: bytesToBase64(arr) };
    }
  }

  // 2. Official student photo from school Google Drive folder (M4 / 4.x / <studentId>.JPG)
  const cleanId = String(studentId || '').trim().toLowerCase();
  let fileId: string | null = null;
  if (cleanId) {
    const primaryFolder = M4_DRIVE_FOLDERS[classroom];
    if (primaryFolder) {
      const idx = await getDriveFolderIndex(primaryFolder);
      fileId = idx[cleanId] || null;
    }
    // Fallback: search remaining M4 folders if student changed room or selected wrong room
    if (!fileId) {
      const others = Object.values(M4_DRIVE_FOLDERS).filter((id) => id !== primaryFolder);
      const indexes = await Promise.all(others.map((id) => getDriveFolderIndex(id)));
      for (const idx of indexes) {
        if (idx[cleanId]) {
          fileId = idx[cleanId];
          break;
        }
      }
    }
  }
  if (fileId) {
    const imgRes = await fetch(`https://drive.google.com/thumbnail?id=${fileId}&sz=w600`);
    if (imgRes.ok) {
      const arr = new Uint8Array(await imgRes.arrayBuffer());
      const mimeType = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0];
      return { found: true, source: 'drive', fileId, mimeType, base64: bytesToBase64(arr) };
    }
  }

  return { found: false };
}
const REQUIRED_POSITIONS = [
  { key: 'president', label: 'ประธานคณะกรรมการสภานักเรียน', maxSlots: 1 },
  { key: 'vp_admin', label: 'รองประธานฯ กลุ่มงานสำนักอำนวยการ', maxSlots: 1 },
  { key: 'vp_academic', label: 'รองประธานฯ กลุ่มงานวิชาการ', maxSlots: 1 },
  { key: 'vp_student', label: 'รองประธานฯ กลุ่มงานกิจการนักเรียน', maxSlots: 1 },
  { key: 'vp_general', label: 'รองประธานฯ กลุ่มงานบริหารทั่วไป', maxSlots: 1 },
  { key: 'secretary', label: 'เลขานุการ', maxSlots: 1 },
  { key: 'vice_secretary', label: 'รองเลขานุการ', maxSlots: 1 },
  { key: 'office', label: 'ฝ่ายสำนักงานคณะกรรมการสภานักเรียน', maxSlots: null },
  { key: 'academic', label: 'ฝ่ายวิชาการ', maxSlots: null },
  { key: 'finance', label: 'ฝ่ายการเงินและพัสดุ', maxSlots: null },
  { key: 'discipline', label: 'ฝ่ายปกครอง', maxSlots: null },
  { key: 'facilities', label: 'ฝ่ายอาคารสถานที่และศาสนพิธี', maxSlots: null },
  { key: 'recreation', label: 'ฝ่ายสันทนาการและเครือข่ายชุมชนสัมพันธ์', maxSlots: null },
  { key: 'reception', label: 'ฝ่ายปฏิคม', maxSlots: null },
  { key: 'pr', label: 'ฝ่ายประชาสัมพันธ์', maxSlots: null },
  { key: 'av', label: 'ฝ่ายโสตทัศนศึกษา', maxSlots: null },
];
const POSITION_MAP = Object.fromEntries(REQUIRED_POSITIONS.map((p) => [p.key, p]));
const POSITION_ORDER = Object.fromEntries(REQUIRED_POSITIONS.map((p, idx) => [p.key, idx]));

function sortMembersByManualOrder<T extends { position_key?: string | null; is_leader?: boolean | null; sort_order?: number | null; created_at?: string | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const posA = POSITION_ORDER[String(a.position_key || '')] ?? 999;
    const posB = POSITION_ORDER[String(b.position_key || '')] ?? 999;
    if (posA !== posB) return posA - posB;
    const leaderDiff = Number(Boolean(b.is_leader)) - Number(Boolean(a.is_leader));
    if (leaderDiff !== 0) return leaderDiff;
    const sortA = Number(a.sort_order ?? 9999);
    const sortB = Number(b.sort_order ?? 9999);
    if (sortA !== sortB) return sortA - sortB;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

function fail(error: string, status = 400) {
  return jsonResponse({ error }, status);
}

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return 'SW70-' + Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function cleanEmail(email: unknown) {
  return String(email || '').trim().toLowerCase();
}

function isSchoolEmail(email: string, domain: string) {
  const suffix = `@${domain.toLowerCase()}`;
  return email.endsWith(suffix) && email.length > suffix.length && !email.includes(' ');
}

function extractStudentIdFromEmail(email: string): string {
  const local = email.split('@')[0] || '';
  const m = local.match(/^(\d{4,10})$/);
  return m ? m[1] : '';
}

async function lookupEligibleM4(
  admin: ReturnType<typeof getAdminClient>,
  studentId: string,
) {
  const cleanId = String(studentId || '').trim();
  if (!cleanId) return null;
  const { data, error } = await admin
    .from('recruitment_eligible_students')
    .select('student_id, prefix, full_name, classroom, student_no')
    .eq('academic_year', ACADEMIC_YEAR)
    .eq('student_id', cleanId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

async function lookupEligibleApplicant(
  admin: ReturnType<typeof getAdminClient>,
  email: string,
  fallbackStudentId = '',
) {
  const clean = cleanEmail(email);
  // Strictly enforce real school email matching official M.4 student roster ONLY
  const sid = extractStudentIdFromEmail(clean) || fallbackStudentId.trim();
  if (sid) {
    const m4 = await lookupEligibleM4(admin, sid);
    if (m4) return { eligible: true, student: m4 };
  }
  return { eligible: false, student: null };
}

function isUuid(v: unknown) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
}

async function getCallerUser(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) throw new Error('Missing Supabase Auth environment');
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

async function getSettings(admin: ReturnType<typeof getAdminClient>) {
  const { data, error } = await admin
    .from('recruitment_settings')
    .select('*')
    .eq('academic_year', ACADEMIC_YEAR)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;
  const { data: created, error: insErr } = await admin
    .from('recruitment_settings')
    .insert({ academic_year: ACADEMIC_YEAR })
    .select('*')
    .single();
  if (insErr) throw insErr;
  return created;
}

async function requireCouncilAdmin(admin: ReturnType<typeof getAdminClient>, authUserId: string) {
  const { data, error } = await admin
    .from('users')
    .select('id,role,dept_id,banned')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.banned === true) return null;
  const isAllowed = data.role === 'admin' || data.role === 'president' || Number(data.dept_id) === 3;
  if (!isAllowed) return null;
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    const clientSyncId = String(body?.clientSyncId || '').trim() || 'server';
    const admin = getAdminClient();
    const settings = await getSettings(admin);
    const domain = String(settings.allowed_email_domain || 'sappha.ac.th').toLowerCase();

    // ── 1. PUBLIC OVERVIEW (No auth required) ──
    if (action === 'public_overview') {
      let approvedParties: unknown[] = [];
      if (settings.publish_approved_parties) {
        const { data: parties, error: pErr } = await admin
          .from('recruitment_parties')
          .select('id, party_name, slogan, ideology, policies, party_number, approved_at:reviewed_at')
          .eq('academic_year', ACADEMIC_YEAR)
          .eq('status', 'approved')
          .order('party_number', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true });
        if (pErr) throw pErr;
        if (parties && parties.length > 0) {
          const ids = parties.map((p) => p.id);
          const { data: members } = await admin
            .from('recruitment_members')
            .select('party_id, prefix, full_name, classroom, position_key, position_label, is_leader, sort_order')
            .in('party_id', ids)
            .order('sort_order', { ascending: true })
            .order('is_leader', { ascending: false })
            .order('created_at', { ascending: true });
          const byParty: Record<string, unknown[]> = {};
          for (const m of members || []) {
            byParty[m.party_id] = byParty[m.party_id] || [];
            byParty[m.party_id].push(m);
          }
          approvedParties = parties.map((p) => ({
            ...p,
            members: sortMembersByManualOrder((byParty[p.id] || []) as Array<{ position_key?: string | null; is_leader?: boolean | null; sort_order?: number | null; created_at?: string | null }>),
          }));
        }
      }
      return jsonResponse({ settings, approvedParties });
    }

    // ── AUTHENTICATED CALLER REQUIRED BELOW ──
    const callerUser = await getCallerUser(req);
    if (!callerUser) return fail('กรุณาเข้าสู่ระบบก่อนดำเนินการ', 401);

    // ── 2. ADMIN (คณะกรรมการสภานักเรียน) ACTIONS ──
    if (action.startsWith('admin_')) {
      const councilAdmin = await requireCouncilAdmin(admin, callerUser.id);
      if (!councilAdmin) return fail('เฉพาะผู้ดูแลระบบ (คณะกรรมการสภานักเรียน) เท่านั้น', 403);

      if (action === 'admin_overview') {
        const { data: parties, error: pErr } = await admin
          .from('recruitment_parties')
          .select('*')
          .eq('academic_year', ACADEMIC_YEAR)
          .order('created_at', { ascending: false });
        if (pErr) throw pErr;
        const { data: members, error: mErr } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('academic_year', ACADEMIC_YEAR)
          .order('sort_order', { ascending: true })
          .order('is_leader', { ascending: false })
          .order('created_at', { ascending: true });
        if (mErr) throw mErr;

        // Auto-upgrade any existing applicant aged >= 15 from เด็กชาย/เด็กหญิง -> นาย/นางสาว
        const upgradedMembers = await Promise.all(
          (members || []).map(async (m) => {
            const nextPrefix = resolvePrefixByAge(String(m.prefix || ''), m.birth_date);
            if (nextPrefix && nextPrefix !== m.prefix) {
              await admin
                .from('recruitment_members')
                .update({ prefix: nextPrefix, updated_at: new Date().toISOString() })
                .eq('id', m.id);
              if (m.student_id) {
                await admin
                  .from('recruitment_eligible_students')
                  .update({ prefix: nextPrefix })
                  .eq('academic_year', ACADEMIC_YEAR)
                  .eq('student_id', m.student_id);
              }
              return { ...m, prefix: nextPrefix };
            }
            return m;
          }),
        );

        return jsonResponse({ settings, parties: parties || [], members: sortMembersByManualOrder(upgradedMembers) });
      }

      if (action === 'admin_update_settings') {
        const patch: Record<string, unknown> = {
          allow_council_test: false,
          updated_at: new Date().toISOString(),
        };
        if (typeof body.is_open === 'boolean') patch.is_open = body.is_open;
        if (body.target_member_count !== undefined) {
          const n = Number(body.target_member_count);
          if (!Number.isInteger(n) || n < 1 || n > 50) return fail('จำนวนสมาชิกต้องอยู่ระหว่าง 1-50 คน');
          patch.target_member_count = n;
        }
        if (body.min_gpax !== undefined) {
          const g = Number(body.min_gpax);
          if (!Number.isFinite(g) || g < 0 || g > 4) return fail('GPAX ขั้นต่ำไม่ถูกต้อง');
          patch.min_gpax = Number(g.toFixed(2));
        }
        if (body.max_per_special_room !== undefined) {
          patch.max_per_special_room = body.max_per_special_room === '' || body.max_per_special_room === null
            ? null
            : Math.max(1, Number(body.max_per_special_room));
        }
        if (body.max_per_classroom !== undefined) {
          patch.max_per_classroom = body.max_per_classroom === '' || body.max_per_classroom === null
            ? null
            : Math.max(1, Number(body.max_per_classroom));
        }
        if (body.open_at !== undefined) {
          patch.open_at = body.open_at ? new Date(body.open_at).toISOString() : null;
        }
        if (body.deadline_at !== undefined) {
          patch.deadline_at = body.deadline_at ? new Date(body.deadline_at).toISOString() : null;
        }
        if (typeof body.publish_approved_parties === 'boolean') {
          patch.publish_approved_parties = body.publish_approved_parties;
        }
        if (typeof body.consent_template_url === 'string') {
          patch.consent_template_url = body.consent_template_url.trim().slice(0, 1000);
        }
        if (typeof body.announcement_note === 'string') {
          patch.announcement_note = body.announcement_note.trim().slice(0, 2000);
        }
        if (Array.isArray(body.timeline)) {
          patch.timeline = body.timeline.slice(0, 12);
        }
        const { data: updated, error } = await admin
          .from('recruitment_settings')
          .update(patch)
          .eq('academic_year', ACADEMIC_YEAR)
          .select('*')
          .single();
        if (error) throw error;
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'settings',
          action: 'admin_update_settings',
          partyId: null,
          memberId: null,
        });
        return jsonResponse({ settings: updated });
      }

      if (action === 'admin_review_member') {
        if (!isUuid(body.memberId)) return fail('รหัสสมาชิกไม่ถูกต้อง');
        const { data: existingMember, error: exErr } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('id', body.memberId)
          .eq('academic_year', ACADEMIC_YEAR)
          .maybeSingle();
        if (exErr) throw exErr;
        if (!existingMember) return fail('ไม่พบข้อมูลผู้สมัคร', 404);

        const allowed = new Set(['pending', 'approved', 'revision_requested']);
        const nowIso = new Date().toISOString();
        const patch: Record<string, unknown> = { updated_at: nowIso };
        if (allowed.has(body.doc_grade_status)) patch.doc_grade_status = body.doc_grade_status;
        if (allowed.has(body.doc_conduct_status)) patch.doc_conduct_status = body.doc_conduct_status;
        if (allowed.has(body.doc_consent_status)) patch.doc_consent_status = body.doc_consent_status;
        if (allowed.has(body.member_status)) patch.member_status = body.member_status;

        const isRevision = patch.member_status === 'revision_requested'
          || patch.doc_grade_status === 'revision_requested'
          || patch.doc_conduct_status === 'revision_requested'
          || patch.doc_consent_status === 'revision_requested';
        if (isRevision) {
          patch.member_status = 'revision_requested';
          patch.member_submitted_at = null;
        }

        if (typeof body.review_note === 'string') {
          patch.review_note = stripAiWarningTags(body.review_note).slice(0, 1000);
        }

        if (body.clause14_checks && typeof body.clause14_checks === 'object' && !Array.isArray(body.clause14_checks)) {
          const validKeys = new Set(['1', '2', '3', '4', '5', '6', '7', '8', 'overall']);
          const validVals = new Set(['pass', 'fail', '']);
          const cleanChecks: Record<string, string> = {};
          for (const [k, v] of Object.entries(body.clause14_checks as Record<string, unknown>)) {
            const val = String(v || '');
            if (validKeys.has(k) && validVals.has(val)) {
              if (val) cleanChecks[k] = val;
            }
          }
          patch.clause14_checks = cleanChecks;
        }

        const isApproved = patch.member_status === 'approved' && !isRevision;
        if (isApproved) {
          if (patch.review_note === undefined && existingMember.review_note) {
            const cleanedNote = stripAiWarningTags(existingMember.review_note).slice(0, 1000);
            if (cleanedNote !== existingMember.review_note) {
              patch.review_note = cleanedNote;
            }
          }
          const hasGrade = Boolean(existingMember.doc_grade_path);
          const hasConduct = Boolean(existingMember.doc_conduct_path);
          const hasConsent = Boolean(existingMember.doc_consent_path)
            || Boolean(existingMember.guardian_signature_data && String(existingMember.guardian_name || '').trim() && String(existingMember.guardian_phone || '').trim());

          const effGrade = String(patch.doc_grade_status ?? existingMember.doc_grade_status ?? 'pending');
          const effConduct = String(patch.doc_conduct_status ?? existingMember.doc_conduct_status ?? 'pending');
          const effConsent = String(patch.doc_consent_status ?? existingMember.doc_consent_status ?? 'pending');
          if (effGrade === 'revision_requested') patch.doc_grade_status = hasGrade ? 'approved' : 'pending';
          if (effConduct === 'revision_requested') patch.doc_conduct_status = hasConduct ? 'approved' : 'pending';
          if (effConsent === 'revision_requested') patch.doc_consent_status = hasConsent ? 'approved' : 'pending';
        }

        const { data: updated, error } = await admin
          .from('recruitment_members')
          .update(patch)
          .eq('id', body.memberId)
          .select('*')
          .single();
        if (error) throw error;

        const { data: currentParty, error: partyFetchErr } = await admin
          .from('recruitment_parties')
          .select('*')
          .eq('id', updated.party_id)
          .maybeSingle();
        if (partyFetchErr) throw partyFetchErr;

        let responseParty = currentParty || null;
        let partyWasUnlocked = false;
        if (isRevision && currentParty && (currentParty.status === 'submitted' || currentParty.status === 'approved')) {
          const { data: unlockedParty, error: partyUpdErr } = await admin
            .from('recruitment_parties')
            .update({
              status: 'revision_requested',
              updated_at: nowIso,
            })
            .eq('id', currentParty.id)
            .select('*')
            .single();
          if (partyUpdErr) throw partyUpdErr;
          responseParty = unlockedParty;
          partyWasUnlocked = true;
        }

        let emailResult: { sent: boolean; error?: string } = { sent: false };
        if (updated?.email && (isRevision || isApproved)) {
          const memberDisplayName = `${updated.prefix || ''}${updated.full_name || ''}`.trim() || updated.email;
          if (isRevision) {
            const flaggedDocs: string[] = [];
            if (patch.doc_grade_status === 'revision_requested' || updated.doc_grade_status === 'revision_requested') {
              flaggedDocs.push('ใบแสดงผลการเรียน (ปพ.6)');
            }
            if (patch.doc_conduct_status === 'revision_requested' || updated.doc_conduct_status === 'revision_requested') {
              flaggedDocs.push('หลักฐานคุณลักษณะอันพึงประสงค์');
            }
            if (patch.doc_consent_status === 'revision_requested' || updated.doc_consent_status === 'revision_requested') {
              flaggedDocs.push('หนังสือ/คำยินยอมผู้ปกครอง');
            }
            const docsHtml = flaggedDocs.length > 0
              ? `<p style="margin:10px 0 0;"><strong>รายการเอกสารที่ต้องแก้ไข:</strong></p><ul style="margin:6px 0 0;padding-left:20px;">${flaggedDocs.map((d) => `<li>${escapeEmailHtml(d)}</li>`).join('')}</ul>`
              : '';
            emailResult = await sendRecruitmentEmail({
              to: updated.email,
              subject: '[SWSC] แจ้งตีกลับเอกสารรับสมัครสภานักเรียนเพื่อแก้ไข',
              htmlBody: buildRecruitmentEmailHtml({
                badgeText: 'ต้องแก้ไขเอกสาร',
                badgeBg: '#fee2e2',
                badgeColor: '#b91c1c',
                title: 'คณะกรรมการสภานักเรียนขอให้แก้ไขข้อมูล/เอกสารใบสมัคร',
                greeting: `เรียน ${memberDisplayName}`,
                bodyHtml: `<p style="margin:0;">ใบสมัครของคุณถูกปลดล็อกเพื่อให้แก้ไขข้อมูลหรืออัปโหลดเอกสารเพิ่มเติมเรียบร้อยแล้ว กรุณาเข้าสู่ระบบเพื่อตรวจสอบรายละเอียดด้านล่าง แก้ไขให้ครบถ้วน และกดยืนยันส่งใบสมัครใหม่อีกครั้ง</p>${docsHtml}`,
                noteText: String(updated.review_note || 'กรุณาตรวจสอบรายละเอียดเอกสารในระบบ'),
                ctaLabel: 'เปิดระบบเพื่อแก้ไขใบสมัคร',
                ctaUrl: APPLY_PORTAL_URL,
              }),
            });
          } else if (isApproved) {
            emailResult = await sendRecruitmentEmail({
              to: updated.email,
              subject: '[SWSC] เอกสารใบสมัครสภานักเรียนของคุณผ่านการตรวจสอบแล้ว',
              htmlBody: buildRecruitmentEmailHtml({
                badgeText: 'ผ่านการตรวจสอบแล้ว',
                badgeBg: '#dcfce7',
                badgeColor: '#15803d',
                title: 'เอกสารใบสมัครของคุณผ่านการตรวจสอบเรียบร้อยแล้ว',
                greeting: `เรียน ${memberDisplayName}`,
                bodyHtml: `<p style="margin:0;">คณะกรรมการสภานักเรียนได้ตรวจสอบข้อมูลและเอกสารประกอบการสมัครของคุณครบถ้วนแล้ว สถานะปัจจุบันคือ <strong>ผ่านการตรวจสอบ</strong></p>`,
                ctaLabel: 'ดูสถานะใบสมัครในระบบ',
                ctaUrl: APPLY_PORTAL_URL,
              }),
            });
          }
        }
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: partyWasUnlocked ? 'all' : 'member',
          action: 'admin_review_member',
          partyId: updated.party_id,
          memberId: updated.id,
        });
        return jsonResponse({
          member: updated,
          party: responseParty,
          email_sent: emailResult.sent,
          email_to: updated?.email || '',
          email_error: emailResult.error || null,
        });
      }

      if (action === 'admin_bulk_approve_members') {
        if (!isUuid(body.partyId)) return fail('รหัสพรรคไม่ถูกต้อง');
        const nowIso = new Date().toISOString();
        const allPassChecks = {
          '1': 'pass', '2': 'pass', '3': 'pass', '4': 'pass',
          '5': 'pass', '6': 'pass', '7': 'pass', '8': 'pass',
          overall: 'pass',
        };
        const { data: prevMembers } = await admin
          .from('recruitment_members')
          .select('id, member_status')
          .eq('party_id', body.partyId)
          .eq('academic_year', ACADEMIC_YEAR);
        const alreadyApproved = new Set((prevMembers || []).filter((m) => m.member_status === 'approved').map((m) => m.id));

        const { data: updated, error } = await admin
          .from('recruitment_members')
          .update({
            doc_grade_status: 'approved',
            doc_conduct_status: 'approved',
            doc_consent_status: 'approved',
            member_status: 'approved',
            clause14_checks: allPassChecks,
            updated_at: nowIso,
          })
          .eq('party_id', body.partyId)
          .eq('academic_year', ACADEMIC_YEAR)
          .select('*');
        if (error) throw error;

        const newlyApproved = (updated || []).filter((m) => m.email && !alreadyApproved.has(m.id));
        const emailSummary = {
          attempted: newlyApproved.length,
          sent: 0,
          failed: 0,
          errors: [] as Array<{ email: string; error: string }>,
        };
        if (newlyApproved.length > 0) {
          const emailResults = await Promise.allSettled(
            newlyApproved.map((m) => {
              const memberDisplayName = `${m.prefix || ''}${m.full_name || ''}`.trim() || m.email;
              return sendRecruitmentEmail({
                to: m.email,
                subject: '[SWSC] เอกสารใบสมัครสภานักเรียนของคุณผ่านการตรวจสอบแล้ว',
                htmlBody: buildRecruitmentEmailHtml({
                  badgeText: 'ผ่านการตรวจสอบแล้ว',
                  badgeBg: '#dcfce7',
                  badgeColor: '#15803d',
                  title: 'เอกสารใบสมัครของคุณผ่านการตรวจสอบเรียบร้อยแล้ว',
                  greeting: `เรียน ${memberDisplayName}`,
                  bodyHtml: `<p style="margin:0;">คณะกรรมการสภานักเรียนได้ตรวจสอบข้อมูลและเอกสารประกอบการสมัครของคุณครบถ้วนแล้ว สถานะปัจจุบันคือ <strong>ผ่านการตรวจสอบ</strong></p>`,
                  ctaLabel: 'ดูสถานะใบสมัครในระบบ',
                  ctaUrl: APPLY_PORTAL_URL,
                }),
              });
            }),
          );
          emailResults.forEach((res, idx) => {
            const recipientEmail = String(newlyApproved[idx]?.email || '');
            if (res.status === 'fulfilled' && res.value.sent) {
              emailSummary.sent += 1;
            } else {
              emailSummary.failed += 1;
              const errMsg = res.status === 'fulfilled'
                ? (res.value.error || 'ส่งอีเมลไม่สำเร็จ')
                : (res.reason instanceof Error ? res.reason.message : 'ส่งอีเมลไม่สำเร็จ');
              emailSummary.errors.push({ email: recipientEmail, error: errMsg });
            }
          });
        }
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'member',
          action: 'admin_bulk_approve_members',
          partyId: body.partyId,
          memberId: null,
        });
        return jsonResponse({ members: updated || [], email_summary: emailSummary });
      }

      if (action === 'admin_review_party') {
        if (!isUuid(body.partyId)) return fail('รหัสพรรคไม่ถูกต้อง');
        const allowed = new Set(['draft', 'submitted', 'revision_requested', 'approved', 'rejected']);
        if (!allowed.has(body.status)) return fail('สถานะพรรคไม่ถูกต้อง');
        const patch: Record<string, unknown> = {
          status: body.status,
          review_note: typeof body.review_note === 'string' ? body.review_note.trim().slice(0, 2000) : '',
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (body.party_number !== undefined) {
          patch.party_number = body.party_number === '' || body.party_number === null
            ? null
            : Math.max(1, Number(body.party_number));
        }
        const { data: updated, error } = await admin
          .from('recruitment_parties')
          .update(patch)
          .eq('id', body.partyId)
          .select('*')
          .single();
        if (error) throw error;

        const emailSummary = {
          attempted: 0,
          sent: 0,
          failed: 0,
          errors: [] as Array<{ email: string; error: string }>,
        };

        if (updated && ['approved', 'revision_requested', 'rejected'].includes(updated.status)) {
          const partyLabel = updated.party_name || 'พรรคของคุณ';
          if (updated.status === 'approved') {
            const numText = updated.party_number ? ` (หมายเลขพรรค ${updated.party_number})` : '';
            const { data: partyMembers } = await admin
              .from('recruitment_members')
              .select('email, prefix, full_name')
              .eq('party_id', updated.id);
            const recipients = Array.from(
              new Map(
                [
                  ...(partyMembers || []),
                  ...(updated.leader_email ? [{ email: updated.leader_email, prefix: '', full_name: `หัวหน้าพรรค ${partyLabel}` }] : []),
                ]
                  .filter((r) => r.email)
                  .map((r) => [String(r.email).toLowerCase(), r]),
              ).values(),
            );
            emailSummary.attempted = recipients.length;
            const emailResults = await Promise.allSettled(
              recipients.map((r) => {
                const displayName = `${r.prefix || ''}${r.full_name || ''}`.trim() || r.email;
                return sendRecruitmentEmail({
                  to: r.email,
                  subject: `[SWSC] ยินดีด้วย! พรรค "${partyLabel}" ได้รับการอนุมัติสมัครรับเลือกตั้งแล้ว`,
                  htmlBody: buildRecruitmentEmailHtml({
                    badgeText: 'พรรคได้รับการอนุมัติแล้ว',
                    badgeBg: '#dcfce7',
                    badgeColor: '#15803d',
                    title: `พรรค "${partyLabel}"${numText} ผ่านการรับรองการสมัครแล้ว`,
                    greeting: `เรียน ${displayName}`,
                    bodyHtml: updated.party_number
                      ? `<p style="margin:0;">คณะกรรมการสภานักเรียนได้ตรวจสอบและอนุมัติใบสมัครของพรรค <strong>${escapeEmailHtml(partyLabel)}${escapeEmailHtml(numText)}</strong> เรียบร้อยแล้ว ขอให้ติดตามกำหนดการหาเสียงและวันเลือกตั้งในระบบ</p>`
                      : `<p style="margin:0;">คณะกรรมการสภานักเรียนได้ตรวจสอบและอนุมัติใบสมัครของพรรค <strong>${escapeEmailHtml(partyLabel)}</strong> เรียบร้อยแล้ว ขอให้ติดตามกำหนดการจับสลากหมายเลขพรรค การหาเสียง และวันเลือกตั้งได้ในระบบ</p>`,
                    ctaLabel: 'ดูรายละเอียดในระบบรับสมัคร',
                    ctaUrl: APPLY_PORTAL_URL,
                  }),
                });
              }),
            );
            emailResults.forEach((res, idx) => {
              const recipientEmail = String(recipients[idx]?.email || '');
              if (res.status === 'fulfilled' && res.value.sent) {
                emailSummary.sent += 1;
              } else {
                emailSummary.failed += 1;
                const errMsg = res.status === 'fulfilled'
                  ? (res.value.error || 'ส่งอีเมลไม่สำเร็จ')
                  : (res.reason instanceof Error ? res.reason.message : 'ส่งอีเมลไม่สำเร็จ');
                emailSummary.errors.push({ email: recipientEmail, error: errMsg });
              }
            });
          } else if (updated.leader_email) {
            const isRev = updated.status === 'revision_requested';
            emailSummary.attempted = 1;
            const res = await sendRecruitmentEmail({
              to: updated.leader_email,
              subject: isRev
                ? `[SWSC] แจ้งตีกลับใบสมัครพรรค "${partyLabel}" เพื่อแก้ไข`
                : `[SWSC] แจ้งผลการพิจารณาใบสมัครพรรค "${partyLabel}"`,
              htmlBody: buildRecruitmentEmailHtml({
                badgeText: isRev ? 'ต้องแก้ไขใบสมัครพรรค' : 'ไม่ผ่านการพิจารณา',
                badgeBg: '#fee2e2',
                badgeColor: '#b91c1c',
                title: isRev
                  ? `พรรค "${partyLabel}" ถูกส่งกลับเพื่อแก้ไขข้อมูล/เอกสาร`
                  : `แจ้งผลการพิจารณาใบสมัครพรรค "${partyLabel}"`,
                greeting: `เรียน หัวหน้าพรรค ${partyLabel}`,
                bodyHtml: isRev
                  ? `<p style="margin:0;">คณะกรรมการสภานักเรียนได้ตรวจสอบใบสมัครพรรคของคุณแล้ว และขอให้แก้ไขข้อมูลหรือเอกสารตามหมายเหตุด้านล่าง จากนั้นกดส่งใบสมัครพรรคใหม่อีกครั้ง</p>`
                  : `<p style="margin:0;">คณะกรรมการสภานักเรียนได้พิจารณาใบสมัครของพรรค <strong>${escapeEmailHtml(partyLabel)}</strong> แล้ว ไม่สามารถอนุมัติได้ตามหมายเหตุด้านล่าง</p>`,
                noteText: String(updated.review_note || 'กรุณาตรวจสอบรายละเอียดในระบบ'),
                ctaLabel: 'เปิดระบบรับสมัคร',
                ctaUrl: APPLY_PORTAL_URL,
              }),
            });
            if (res.sent) {
              emailSummary.sent = 1;
            } else {
              emailSummary.failed = 1;
              emailSummary.errors.push({ email: String(updated.leader_email), error: res.error || 'ส่งอีเมลไม่สำเร็จ' });
            }
          }
        }
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'party',
          action: 'admin_review_party',
          partyId: body.partyId,
          memberId: null,
        });
        return jsonResponse({ party: updated, email_summary: emailSummary });
      }

      if (action === 'admin_delete_party') {
        if (!isUuid(body.partyId)) return fail('รหัสพรรคไม่ถูกต้อง');
        const { data: partyMembers } = await admin
          .from('recruitment_members')
          .select('doc_grade_path, doc_conduct_path, doc_consent_path, photo_path')
          .eq('party_id', body.partyId);
        const storagePaths = (partyMembers || [])
          .flatMap((m) => [m.doc_grade_path, m.doc_conduct_path, m.doc_consent_path, m.photo_path])
          .filter((p): p is string => typeof p === 'string' && p.startsWith(`${ACADEMIC_YEAR}/${body.partyId}/`));
        if (storagePaths.length > 0) {
          await admin.storage.from(BUCKET).remove(storagePaths).catch(() => {});
        }
        const { error } = await admin
          .from('recruitment_parties')
          .delete()
          .eq('id', body.partyId)
          .eq('academic_year', ACADEMIC_YEAR);
        if (error) throw error;
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'all',
          action: 'admin_delete_party',
          partyId: body.partyId,
          memberId: null,
        });
        return jsonResponse({ deleted: true, partyId: body.partyId });
      }

      if (action === 'admin_get_doc_url') {
        const path = String(body.path || '').trim();
        if (!path || path.includes('..') || path.includes('\\') || !path.startsWith(`${ACADEMIC_YEAR}/`)) {
          return fail('เส้นทางไฟล์ไม่ถูกต้อง');
        }
        const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
        if (error) throw error;
        return jsonResponse({ signedUrl: data.signedUrl });
      }

      if (action === 'admin_get_student_photo') {
        const photo = await resolveStudentPhoto(admin, {
          studentId: String(body.student_id || ''),
          classroom: String(body.classroom || ''),
          photoPath: body.photo_path ? String(body.photo_path) : null,
        });
        return jsonResponse(photo);
      }

      if (action === 'admin_update_member') {
        const memberId = String(body.memberId || '').trim();
        if (!isUuid(memberId)) return fail('รหัสสมาชิกไม่ถูกต้อง');
        const { data: existing, error: fetchErr } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('id', memberId)
          .eq('academic_year', ACADEMIC_YEAR)
          .maybeSingle();
        if (fetchErr) throw fetchErr;
        if (!existing) return fail('ไม่พบข้อมูลผู้สมัคร', 404);

        const patch: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };

        if (body.prefix !== undefined) {
          const cleanPrefix = String(body.prefix || '').trim().slice(0, 30);
          if (cleanPrefix) patch.prefix = cleanPrefix;
        }
        if (body.full_name !== undefined) {
          const cleanFullName = String(body.full_name || '').trim().slice(0, 160);
          if (!cleanFullName) return fail('กรุณาระบุชื่อ-นามสกุลผู้สมัคร');
          patch.full_name = cleanFullName;
        }
        if (body.nickname !== undefined) patch.nickname = String(body.nickname || '').trim().slice(0, 60);
        if (body.study_plan !== undefined) patch.study_plan = String(body.study_plan || '').trim().slice(0, 120);
        if (body.nationality !== undefined) patch.nationality = String(body.nationality || 'ไทย').trim().slice(0, 60);
        if (body.religion !== undefined) patch.religion = String(body.religion || 'พุทธ').trim().slice(0, 60);
        if (body.phone !== undefined) patch.phone = String(body.phone || '').trim().slice(0, 30);
        if (body.experience !== undefined) patch.experience = String(body.experience || '').trim().slice(0, 2000);
        if (body.is_special_room !== undefined) patch.is_special_room = Boolean(body.is_special_room);
        if (body.special_room_or_club !== undefined) patch.special_room_or_club = String(body.special_room_or_club || '').trim().slice(0, 120);
        if (body.guardian_name !== undefined) patch.guardian_name = String(body.guardian_name || '').trim().slice(0, 160);
        if (body.guardian_relation !== undefined) patch.guardian_relation = String(body.guardian_relation || '').trim().slice(0, 60);
        if (body.guardian_phone !== undefined) patch.guardian_phone = String(body.guardian_phone || '').trim().slice(0, 30);
        if (body.guardian_comment !== undefined) patch.guardian_comment = String(body.guardian_comment || '').trim().slice(0, 500);

        if (body.birth_date !== undefined) {
          const b = String(body.birth_date || '').trim();
          if (b && !/^\d{4}-\d{2}-\d{2}$/.test(b)) return fail('รูปแบบวันเกิดไม่ถูกต้อง (YYYY-MM-DD)');
          patch.birth_date = b || null;
        }
        if (body.gpax !== undefined) {
          const raw = body.gpax === '' || body.gpax === null ? null : Number(body.gpax);
          if (raw !== null && (!Number.isFinite(raw) || raw < 0 || raw > 4)) {
            return fail('เกรดเฉลี่ยสะสม (GPAX) ต้องอยู่ระหว่าง 0.00 - 4.00');
          }
          patch.gpax = raw !== null ? Number(raw.toFixed(2)) : null;
        }
        if (body.position_key !== undefined) {
          const posKey = String(body.position_key || '').trim();
          if (!POSITION_MAP[posKey]) return fail('ตำแหน่งในพรรคไม่ถูกต้อง');
          patch.position_key = posKey;
          patch.position_label = POSITION_MAP[posKey].label;
        }

        const { data: updated, error: updErr } = await admin
          .from('recruitment_members')
          .update(patch)
          .eq('id', memberId)
          .select('*')
          .single();
        if (updErr) throw updErr;

        // Keep official M.4 eligible roster synced when admin corrects prefix/full_name
        if ((patch.prefix !== undefined || patch.full_name !== undefined) && existing.student_id) {
          const rosterPatch: Record<string, unknown> = {};
          if (patch.prefix !== undefined) rosterPatch.prefix = patch.prefix;
          if (patch.full_name !== undefined) rosterPatch.full_name = patch.full_name;
          await admin
            .from('recruitment_eligible_students')
            .update(rosterPatch)
            .eq('academic_year', ACADEMIC_YEAR)
            .eq('student_id', existing.student_id);
        }

        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'member',
          action: 'admin_update_member',
          partyId: updated.party_id,
          memberId: updated.id,
        });

        return jsonResponse({ member: updated });
      }

      if (action === 'admin_get_upload_url') {
        const memberId = String(body.memberId || '').trim();
        const docType = String(body.docType || '').trim();
        const mimeType = String(body.mimeType || '').trim();
        if (!isUuid(memberId) || !ALLOWED_DOC_TYPES.has(docType)) return fail('ประเภทเอกสารไม่ถูกต้อง');
        if (docType === 'photo') {
          if (!ALLOWED_PHOTO_MIME_TYPES.has(mimeType)) return fail('รูปถ่ายชุดนักเรียนรองรับเฉพาะไฟล์ JPG, PNG หรือ WebP เท่านั้น');
        } else if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          return fail('รองรับเฉพาะไฟล์ JPG, PNG, WebP หรือ PDF เท่านั้น');
        }

        const { data: target, error: targetErr } = await admin
          .from('recruitment_members')
          .select('id, party_id')
          .eq('id', memberId)
          .eq('academic_year', ACADEMIC_YEAR)
          .maybeSingle();
        if (targetErr) throw targetErr;
        if (!target) return fail('ไม่พบข้อมูลผู้สมัคร', 404);

        const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
        const path = `${ACADEMIC_YEAR}/${target.party_id}/${target.id}/${docType}-${Date.now()}.${ext}`;
        const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
        if (error) throw error;
        return jsonResponse({ path, token: data.token, signedUrl: data.signedUrl });
      }

      if (action === 'admin_attach_member_file') {
        const memberId = String(body.memberId || '').trim();
        const docType = String(body.docType || '').trim();
        const path = String(body.path || '').trim();
        if (!isUuid(memberId) || !ALLOWED_DOC_TYPES.has(docType)) return fail('ประเภทเอกสารไม่ถูกต้อง');

        const { data: target, error: targetErr } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('id', memberId)
          .eq('academic_year', ACADEMIC_YEAR)
          .maybeSingle();
        if (targetErr) throw targetErr;
        if (!target) return fail('ไม่พบข้อมูลผู้สมัคร', 404);
        if (!path || !isValidMemberStoragePath(path, target.party_id, target.id)) {
          return fail('เส้นทางไฟล์ไม่ถูกต้อง', 403);
        }

        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        let prevPath: string | null = null;
        if (docType === 'photo') {
          prevPath = target.photo_path;
          patch.photo_path = path;
        } else if (docType === 'grade') {
          prevPath = target.doc_grade_path;
          patch.doc_grade_path = path;
          patch.doc_grade_status = 'pending';
        } else if (docType === 'conduct') {
          prevPath = target.doc_conduct_path;
          patch.doc_conduct_path = path;
          patch.doc_conduct_status = 'pending';
        } else if (docType === 'consent') {
          prevPath = target.doc_consent_path;
          patch.doc_consent_path = path;
          patch.doc_consent_status = 'pending';
        }

        const { data: updated, error: updErr } = await admin
          .from('recruitment_members')
          .update(patch)
          .eq('id', memberId)
          .select('*')
          .single();
        if (updErr) throw updErr;

        if (prevPath && prevPath !== path && isValidMemberStoragePath(prevPath, target.party_id, target.id)) {
          await admin.storage.from(BUCKET).remove([prevPath]).catch(() => {});
        }

        let photo = null;
        let signedUrl: string | null = null;
        if (docType === 'photo') {
          photo = await resolveStudentPhoto(admin, {
            studentId: String(updated.student_id || ''),
            classroom: String(updated.classroom || ''),
            photoPath: path,
          });
        } else {
          const { data: urlData } = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
          signedUrl = urlData?.signedUrl || null;
        }

        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'member',
          action: 'admin_attach_member_file',
          partyId: updated.party_id,
          memberId: updated.id,
        });

        return jsonResponse({ member: updated, photo, signedUrl });
      }

      return fail('ไม่พบคำสั่งหลังบ้านที่ร้องขอ', 404);
    }

    // ── 3. STUDENT ACTIONS (Strict @sappha.ac.th + Official M.4 Roster enforcement!) ──
    const userEmail = cleanEmail(callerUser.email);
    if (!isSchoolEmail(userEmail, domain)) {
      return fail(`กรุณาเข้าสู่ระบบด้วยอีเมลโรงเรียน (@${domain}) เท่านั้น`, 403);
    }

    const eligibility = await lookupEligibleApplicant(admin, userEmail);
    const eligibleStudent = eligibility.student;

    if (!eligibility.eligible || !eligibleStudent) {
      if (action === 'my_state') {
        return jsonResponse({
          settings,
          me: { email: userEmail, authUserId: callerUser.id },
          eligible: false,
          eligibilityError: 'บัญชีนี้ไม่อยู่ในรายชื่อนักเรียนชั้นมัธยมศึกษาปีที่ 4 โรงเรียนสรรพวิทยาคม (เฉพาะนักเรียน ม.4 เท่านั้นที่มีสิทธิลงสมัครรับเลือกตั้ง)',
          eligibleStudent: null,
          party: null,
          myMember: null,
          members: [],
        });
      }
      return fail('ไม่มีสิทธิลงสมัครรับเลือกตั้ง — เฉพาะนักเรียนชั้นมัธยมศึกษาปีที่ 4 ตามรายชื่อโรงเรียนเท่านั้น', 403);
    }

    // Auto-link any pre-added member record matching this school email
    const { data: existingMember } = await admin
      .from('recruitment_members')
      .select('*')
      .eq('academic_year', ACADEMIC_YEAR)
      .ilike('email', userEmail)
      .maybeSingle();

    if (existingMember && !existingMember.auth_user_id) {
      await admin
        .from('recruitment_members')
        .update({ auth_user_id: callerUser.id, updated_at: new Date().toISOString() })
        .eq('id', existingMember.id);
      existingMember.auth_user_id = callerUser.id;
    }

    const loadMyState = async () => {
      const { data: myMember } = await admin
        .from('recruitment_members')
        .select('*')
        .eq('academic_year', ACADEMIC_YEAR)
        .ilike('email', userEmail)
        .maybeSingle();

      if (!myMember) {
        return {
          settings,
          me: { email: userEmail, authUserId: callerUser.id },
          eligible: true,
          eligibleStudent,
          party: null,
          myMember: null,
          members: [],
        };
      }

      const { data: party } = await admin
        .from('recruitment_parties')
        .select('*')
        .eq('id', myMember.party_id)
        .maybeSingle();

      const { data: members } = await admin
        .from('recruitment_members')
        .select('*')
        .eq('party_id', myMember.party_id)
        .order('sort_order', { ascending: true })
        .order('is_leader', { ascending: false })
        .order('created_at', { ascending: true });

      return {
        settings,
        me: { email: userEmail, authUserId: callerUser.id },
        eligible: true,
        eligibleStudent,
        party: party || null,
        myMember,
        members: sortMembersByManualOrder(members || []),
      };
    };

    if (action === 'my_state') {
      return jsonResponse(await loadMyState());
    }

    const checkRegistrationOpen = () => {
      if (!settings.is_open) return 'ระบบปิดรับสมัครแล้วในขณะนี้';
      if (settings.open_at && new Date(settings.open_at).getTime() > Date.now()) {
        const openDateText = new Date(settings.open_at).toLocaleDateString('th-TH', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Asia/Bangkok',
        });
        return `ยังไม่ถึงกำหนดเปิดรับสมัคร (เปิดรับสมัครวันที่ ${openDateText})`;
      }
      if (settings.deadline_at && new Date(settings.deadline_at).getTime() < Date.now()) {
        return 'เลยกำหนดเวลาปิดรับสมัครแล้ว';
      }
      return null;
    };

    if (action === 'create_party') {
      const closedMsg = checkRegistrationOpen();
      if (closedMsg) return fail(closedMsg, 403);
      if (existingMember) return fail('อีเมลนี้สังกัดพรรคอยู่แล้ว (1 คน สมัครได้เพียง 1 พรรค)', 409);

      const partyName = String(body.party_name || '').trim();
      if (!partyName || partyName.length > 160) return fail('กรุณาระบุชื่อพรรค (ไม่เกิน 160 ตัวอักษร)');
      const slogan = String(body.slogan || '').trim().slice(0, 300);
      const ideology = String(body.ideology || '').trim().slice(0, 2000);
      const policies = Array.isArray(body.policies)
        ? body.policies
            .map((p: Record<string, unknown>) => ({
              title: String(p?.title || '').trim().slice(0, 200),
              detail: String(p?.detail || '').trim().slice(0, 1000),
            }))
            .filter((p: { title: string }) => p.title)
            .slice(0, 20)
        : [];

      const inviteCode = generateInviteCode();
      const { data: party, error: pErr } = await admin
        .from('recruitment_parties')
        .insert({
          academic_year: ACADEMIC_YEAR,
          party_name: partyName,
          slogan,
          ideology,
          policies,
          invite_code: inviteCode,
          leader_auth_user_id: callerUser.id,
          leader_email: userEmail,
          status: 'draft',
        })
        .select('*')
        .single();
      if (pErr) throw pErr;

      // Strictly lock leader identity fields from official M.4 roster
      const { data: createdLeader, error: mErr } = await admin.from('recruitment_members').insert({
        party_id: party.id,
        academic_year: ACADEMIC_YEAR,
        auth_user_id: callerUser.id,
        email: userEmail,
        student_id: eligibleStudent.student_id,
        student_no: eligibleStudent.student_no ?? null,
        prefix: eligibleStudent.prefix || 'นาย',
        full_name: eligibleStudent.full_name,
        classroom: eligibleStudent.classroom,
        position_key: 'president',
        position_label: POSITION_MAP.president.label,
        is_leader: true,
      }).select('id').single();
      if (mErr) {
        await admin.from('recruitment_parties').delete().eq('id', party.id);
        throw mErr;
      }
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'party',
        action: 'create_party',
        partyId: party.id,
        memberId: createdLeader?.id || null,
      });
      return jsonResponse(await loadMyState(), 201);
    }

    if (action === 'join_party') {
      const closedMsg = checkRegistrationOpen();
      if (closedMsg) return fail(closedMsg, 403);
      if (existingMember) return fail('อีเมลนี้สังกัดพรรคอยู่แล้ว (1 คน สมัครได้เพียง 1 พรรค)', 409);

      const code = String(body.invite_code || '').trim().toUpperCase();
      if (!code) return fail('กรุณากรอกรหัสเชิญเข้าร่วมพรรค');

      const { data: party } = await admin
        .from('recruitment_parties')
        .select('*')
        .eq('academic_year', ACADEMIC_YEAR)
        .eq('invite_code', code)
        .maybeSingle();
      if (!party) return fail('ไม่พบพรรคตามรหัสเชิญนี้ กรุณาตรวจสอบรหัสอีกครั้ง', 404);
      if (!['draft', 'revision_requested'].includes(party.status)) {
        return fail('พรรคนี้ส่งใบสมัครแล้ว ไม่สามารถเข้าร่วมเพิ่มได้ในขณะนี้', 409);
      }

      const { count } = await admin
        .from('recruitment_members')
        .select('id', { count: 'exact', head: true })
        .eq('party_id', party.id);
      if ((count || 0) >= Number(settings.target_member_count || 29)) {
        return fail(`พรรคนี้มีสมาชิกครบ ${settings.target_member_count} คนแล้ว`, 409);
      }

      const posKey = POSITION_MAP[String(body.position_key || '')] ? String(body.position_key) : 'academic';

      const { data: joinedMember, error: mErr } = await admin.from('recruitment_members').insert({
        party_id: party.id,
        academic_year: ACADEMIC_YEAR,
        auth_user_id: callerUser.id,
        email: userEmail,
        student_id: eligibleStudent.student_id,
        student_no: eligibleStudent.student_no ?? null,
        prefix: eligibleStudent.prefix || 'นาย',
        full_name: eligibleStudent.full_name,
        classroom: eligibleStudent.classroom,
        position_key: posKey,
        position_label: POSITION_MAP[posKey].label,
        is_leader: false,
      }).select('id').single();
      if (mErr) throw mErr;
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'member',
        action: 'join_party',
        partyId: party.id,
        memberId: joinedMember?.id || null,
      });
      return jsonResponse(await loadMyState(), 201);
    }

    // All remaining student actions require belonging to a party
    if (!existingMember) return fail('คุณยังไม่ได้สังกัดพรรคใด', 404);
    const { data: myParty } = await admin
      .from('recruitment_parties')
      .select('*')
      .eq('id', existingMember.party_id)
      .single();

    const isLeader = existingMember.is_leader || myParty.leader_auth_user_id === callerUser.id;
    const isPartyEditable = ['draft', 'revision_requested'].includes(myParty.status);
    const isMemberLocked = (m: { member_submitted_at?: string | null; member_status?: string | null } | null) =>
      Boolean(m?.member_submitted_at) && m?.member_status !== 'revision_requested';

    if (action === 'update_party') {
      if (!isLeader) return fail('เฉพาะหัวหน้าพรรคเท่านั้นที่แก้ไขข้อมูลพรรคได้', 403);
      if (!isPartyEditable) return fail('ไม่สามารถแก้ไขข้อมูลพรรคหลังส่งใบสมัครแล้วได้', 409);
      const partyName = String(body.party_name || '').trim();
      if (!partyName || partyName.length > 160) return fail('กรุณาระบุชื่อพรรค');
      const policies = Array.isArray(body.policies)
        ? body.policies
            .map((p: Record<string, unknown>) => ({
              title: String(p?.title || '').trim().slice(0, 200),
              detail: String(p?.detail || '').trim().slice(0, 1000),
            }))
            .filter((p: { title: string }) => p.title)
            .slice(0, 20)
        : myParty.policies;

      const { error } = await admin
        .from('recruitment_parties')
        .update({
          party_name: partyName,
          slogan: String(body.slogan || '').trim().slice(0, 300),
          ideology: String(body.ideology || '').trim().slice(0, 2000),
          policies,
          updated_at: new Date().toISOString(),
        })
        .eq('id', myParty.id);
      if (error) throw error;
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'party',
        action: 'update_party',
        partyId: myParty.id,
        memberId: null,
      });
      return jsonResponse(await loadMyState());
    }

    if (action === 'delete_party') {
      if (!isLeader) return fail('เฉพาะหัวหน้าพรรคเท่านั้นที่ลบพรรคได้', 403);
      if (!isPartyEditable) return fail('ไม่สามารถลบพรรคหลังส่งใบสมัครให้ คณะกรรมการสภานักเรียน แล้วได้', 409);

      // Collect any uploaded storage paths of party members for best-effort cleanup
      const { data: partyMembers } = await admin
        .from('recruitment_members')
        .select('doc_grade_path, doc_conduct_path, doc_consent_path, photo_path')
        .eq('party_id', myParty.id);
      const storagePaths = (partyMembers || [])
        .flatMap((m) => [m.doc_grade_path, m.doc_conduct_path, m.doc_consent_path, m.photo_path])
        .filter((p): p is string => typeof p === 'string' && p.startsWith(`${ACADEMIC_YEAR}/${myParty.id}/`));
      if (storagePaths.length > 0) {
        await admin.storage.from(BUCKET).remove(storagePaths).catch(() => {});
      }

      // Cascade delete removes the party and all recruitment_members rows
      const { error } = await admin
        .from('recruitment_parties')
        .delete()
        .eq('id', myParty.id);
      if (error) throw error;
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'all',
        action: 'delete_party',
        partyId: myParty.id,
        memberId: null,
      });
      return jsonResponse(await loadMyState());
    }

    if (action === 'upsert_member') {
      if (!isPartyEditable) return fail('ไม่สามารถแก้ไขข้อมูลหลังส่งใบสมัครแล้วได้ (รอผลตรวจจาก คณะกรรมการสภานักเรียน)', 409);
      const targetId = body.memberId ? String(body.memberId) : existingMember.id;
      const isSelf = targetId === existingMember.id;
      if (!isSelf) return fail('สมาชิกแต่ละคนต้องกรอกและแก้ไขข้อมูลใบสมัครด้วยบัญชีของตนเองเท่านั้น', 403);

      const posKey = POSITION_MAP[String(body.position_key || '')] ? String(body.position_key) : '';
      const gpaxVal = body.gpax === '' || body.gpax === null || body.gpax === undefined ? null : Number(body.gpax);
      if (gpaxVal !== null && (!Number.isFinite(gpaxVal) || gpaxVal < 0 || gpaxVal > 4)) {
        return fail('เกรดเฉลี่ยสะสม (GPAX) ต้องอยู่ระหว่าง 0.00 - 4.00');
      }

      if (targetId) {
        if (!isUuid(targetId)) return fail('รหัสสมาชิกไม่ถูกต้อง');
        const { data: target } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('id', targetId)
          .eq('party_id', myParty.id)
          .maybeSingle();
        if (!target) return fail('ไม่พบสมาชิกในพรรคนี้', 404);
        if (isMemberLocked(target)) {
          return fail('ใบสมัครนี้ถูกยืนยันส่งและล็อกแล้ว ไม่สามารถแก้ไขได้ (ยกเว้น คณะกรรมการสภานักเรียน ส่งตีกลับให้แก้ไข)', 409);
        }
        const resolvedPosKey = posKey || (POSITION_MAP[target.position_key] ? target.position_key : 'academic');

        // Official identity fields (student_id, prefix, full_name, classroom, student_no) are strictly locked to roster
        let lockedIdentity = null as null | { student_id: string; prefix: string; full_name: string; classroom: string; student_no?: number | null };
        if (target.id === existingMember.id) {
          lockedIdentity = eligibleStudent;
        } else {
          const targetLookup = await lookupEligibleApplicant(admin, target.email, target.student_id || '');
          lockedIdentity = targetLookup.student;
        }

        const birthDateVal = body.birth_date ? String(body.birth_date).trim().slice(0, 10) : null;
        const validBirthDate = birthDateVal && /^\d{4}-\d{2}-\d{2}$/.test(birthDateVal) ? birthDateVal : null;
        const resolvedPrefix = resolvePrefixByAge(lockedIdentity?.prefix || target.prefix || 'นาย', validBirthDate || target.birth_date);
        const patch: Record<string, unknown> = {
          student_id: lockedIdentity?.student_id || target.student_id,
          student_no: lockedIdentity?.student_no ?? target.student_no ?? null,
          prefix: resolvedPrefix,
          full_name: lockedIdentity?.full_name || target.full_name,
          classroom: lockedIdentity?.classroom || target.classroom,
          nickname: String(body.nickname || '').trim().slice(0, 60),
          study_plan: String(body.study_plan || '').trim().slice(0, 120),
          birth_date: validBirthDate,
          nationality: String(body.nationality || 'ไทย').trim().slice(0, 60),
          religion: String(body.religion || 'พุทธ').trim().slice(0, 60),
          experience: String(body.experience || '').trim().slice(0, 2000),
          is_special_room: Boolean(body.is_special_room),
          special_room_or_club: String(body.special_room_or_club || '').trim().slice(0, 120),
          gpax: gpaxVal !== null ? Number(gpaxVal.toFixed(2)) : null,
          phone: String(body.phone || '').trim().slice(0, 30),
          position_key: resolvedPosKey,
          position_label: POSITION_MAP[resolvedPosKey].label,
          updated_at: new Date().toISOString(),
        };

        if (body.student_signature_data !== undefined) {
          const cleanSig = sanitizeSignatureData(body.student_signature_data);
          if (cleanSig === null) return fail('ไฟล์ลายเซ็นนักเรียนไม่ถูกต้องหรือขนาดใหญ่เกินไป');
          patch.student_signature_data = cleanSig;
        }
        if (body.guardian_name !== undefined) {
          patch.guardian_name = String(body.guardian_name || '').trim().slice(0, 160);
        }
        if (body.guardian_relation !== undefined) {
          patch.guardian_relation = String(body.guardian_relation || '').trim().slice(0, 60);
        }
        if (body.guardian_phone !== undefined) {
          patch.guardian_phone = String(body.guardian_phone || '').trim().slice(0, 30);
        }
        if (body.guardian_comment !== undefined) {
          patch.guardian_comment = String(body.guardian_comment || '').trim().slice(0, 500);
        }
        if (body.guardian_signature_data !== undefined) {
          const cleanGSig = sanitizeSignatureData(body.guardian_signature_data);
          if (cleanGSig === null) return fail('ไฟล์ลายเซ็นผู้ปกครองไม่ถูกต้องหรือขนาดใหญ่เกินไป');
          patch.guardian_signature_data = cleanGSig;
        }

        const nextGName = String(patch.guardian_name ?? target.guardian_name ?? '').trim();
        const nextGPhone = String(patch.guardian_phone ?? target.guardian_phone ?? '').trim();
        const nextGSig = String(patch.guardian_signature_data ?? target.guardian_signature_data ?? '').trim();
        if (nextGName && nextGPhone && nextGSig) {
          if (!target.guardian_consent_signed_at || nextGSig !== (target.guardian_signature_data || '')) {
            patch.guardian_consent_signed_at = new Date().toISOString();
            patch.doc_consent_status = 'pending';
          }
        } else if (body.guardian_signature_data === '') {
          patch.guardian_consent_signed_at = null;
        }
        const prevPathsToRemove: string[] = [];
        if (typeof body.doc_grade_path === 'string') {
          if (!isValidMemberStoragePath(body.doc_grade_path, myParty.id, target.id)) {
            return fail('เส้นทางไฟล์ใบแสดงผลการเรียนไม่ถูกต้อง', 403);
          }
          const nextPath = body.doc_grade_path.trim() || null;
          if (nextPath !== (target.doc_grade_path || null)) {
            if (target.doc_grade_path && isValidMemberStoragePath(target.doc_grade_path, myParty.id, target.id)) {
              prevPathsToRemove.push(target.doc_grade_path);
            }
            patch.doc_grade_status = 'pending';
          }
          patch.doc_grade_path = nextPath;
        }
        if (typeof body.doc_conduct_path === 'string') {
          if (!isValidMemberStoragePath(body.doc_conduct_path, myParty.id, target.id)) {
            return fail('เส้นทางไฟล์หลักฐานคุณลักษณะฯ ไม่ถูกต้อง', 403);
          }
          const nextPath = body.doc_conduct_path.trim() || null;
          if (nextPath !== (target.doc_conduct_path || null)) {
            if (target.doc_conduct_path && isValidMemberStoragePath(target.doc_conduct_path, myParty.id, target.id)) {
              prevPathsToRemove.push(target.doc_conduct_path);
            }
            patch.doc_conduct_status = 'pending';
          }
          patch.doc_conduct_path = nextPath;
        }
        if (typeof body.doc_consent_path === 'string') {
          if (!isValidMemberStoragePath(body.doc_consent_path, myParty.id, target.id)) {
            return fail('เส้นทางไฟล์หนังสือยินยอมผู้ปกครองไม่ถูกต้อง', 403);
          }
          const nextPath = body.doc_consent_path.trim() || null;
          if (nextPath !== (target.doc_consent_path || null)) {
            if (target.doc_consent_path && isValidMemberStoragePath(target.doc_consent_path, myParty.id, target.id)) {
              prevPathsToRemove.push(target.doc_consent_path);
            }
            patch.doc_consent_status = 'pending';
          }
          patch.doc_consent_path = nextPath;
        }
        if (target.review_note && String(target.review_note).includes('[AI เตือน:')) {
          patch.review_note = stripAiWarningTags(target.review_note);
        }

        const { error } = await admin.from('recruitment_members').update(patch).eq('id', target.id);
        if (error) {
          if (error.code === '23505') return fail('เลขประจำตัวนักเรียนหรืออีเมลนี้ถูกใช้ในพรรคอื่นแล้ว', 409);
          throw error;
        }
        if (prevPathsToRemove.length > 0) {
          await admin.storage.from(BUCKET).remove(prevPathsToRemove).catch(() => {});
        }
        if (
          lockedIdentity?.student_id &&
          resolvedPrefix !== (lockedIdentity.prefix || '') &&
          ['นาย', 'นางสาว'].includes(resolvedPrefix)
        ) {
          await admin
            .from('recruitment_eligible_students')
            .update({ prefix: resolvedPrefix })
            .eq('academic_year', ACADEMIC_YEAR)
            .eq('student_id', lockedIdentity.student_id);
        }
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'member',
          action: 'upsert_member',
          partyId: myParty.id,
          memberId: target.id,
        });
        return jsonResponse(await loadMyState());
      } else {
        // Leader pre-adding a new member by @sappha.ac.th email
        if (!isLeader) return fail('เฉพาะหัวหน้าพรรคเท่านั้นที่เพิ่มสมาชิกใหม่ได้', 403);
        const newPosKey = posKey || 'academic';
        const closedMsg = checkRegistrationOpen();
        if (closedMsg && myParty.status === 'draft') return fail(closedMsg, 403);

        const { count } = await admin
          .from('recruitment_members')
          .select('id', { count: 'exact', head: true })
          .eq('party_id', myParty.id);
        if ((count || 0) >= Number(settings.target_member_count || 29)) {
          return fail(`พรรคมีสมาชิกครบ ${settings.target_member_count} คนแล้ว`, 409);
        }

        const newEmail = cleanEmail(body.email);
        if (!isSchoolEmail(newEmail, domain)) {
          return fail(`กรุณากรอกอีเมลโรงเรียน (@${domain}) ของสมาชิกให้ถูกต้อง`);
        }
        const preAddCheck = await lookupEligibleApplicant(
          admin,
          newEmail,
          String(body.student_id || '').trim(),
        );
        const preAddEligible = preAddCheck.student;
        if (!preAddCheck.eligible || !preAddEligible) {
          return fail('อีเมลหรือเลขประจำตัวนักเรียนนี้ไม่อยู่ในรายชื่อนักเรียนชั้น ม.4 ไม่สามารถเพิ่มเข้าพรรคได้', 403);
        }
        const birthDateVal = body.birth_date ? String(body.birth_date).trim().slice(0, 10) : null;
        const { data: insertedMember, error } = await admin.from('recruitment_members').insert({
          party_id: myParty.id,
          academic_year: ACADEMIC_YEAR,
          email: newEmail,
          student_id: preAddEligible.student_id,
          student_no: preAddEligible.student_no ?? null,
          prefix: preAddEligible.prefix || 'นาย',
          full_name: preAddEligible.full_name,
          nickname: String(body.nickname || '').trim().slice(0, 60),
          classroom: preAddEligible.classroom,
          study_plan: String(body.study_plan || '').trim().slice(0, 120),
          birth_date: birthDateVal && /^\d{4}-\d{2}-\d{2}$/.test(birthDateVal) ? birthDateVal : null,
          nationality: String(body.nationality || 'ไทย').trim().slice(0, 60),
          religion: String(body.religion || 'พุทธ').trim().slice(0, 60),
          experience: String(body.experience || '').trim().slice(0, 2000),
          is_special_room: Boolean(body.is_special_room),
          special_room_or_club: String(body.special_room_or_club || '').trim().slice(0, 120),
          gpax: gpaxVal !== null ? Number(gpaxVal.toFixed(2)) : null,
          phone: String(body.phone || '').trim().slice(0, 30),
          position_key: newPosKey,
          position_label: POSITION_MAP[newPosKey].label,
          is_leader: false,
        }).select('id').single();
        if (error) {
          if (error.code === '23505') return fail('อีเมลหรือเลขประจำตัวนักเรียนนี้สังกัดพรรคอื่นอยู่แล้ว', 409);
          throw error;
        }
        await broadcastRecruitmentChange({
          senderId: clientSyncId,
          scope: 'member',
          action: 'upsert_member',
          partyId: myParty.id,
          memberId: insertedMember?.id || null,
        });
        return jsonResponse(await loadMyState(), 201);
      }
    }

    if (action === 'remove_member') {
      if (!isPartyEditable) return fail('ไม่สามารถลบสมาชิกหลังส่งใบสมัครแล้วได้', 409);
      const targetId = String(body.memberId || '');
      if (!isUuid(targetId)) return fail('รหัสสมาชิกไม่ถูกต้อง');
      const isSelf = targetId === existingMember.id;
      if (!isSelf && !isLeader) return fail('ไม่มีสิทธิ์ลบสมาชิกคนอื่น', 403);
      if (isSelf && isLeader) return fail('หัวหน้าพรรคไม่สามารถออกจากพรรคเองได้ (หากต้องการยกเลิกพรรค ให้ลบสมาชิกอื่นออกก่อน)', 400);

      const { error } = await admin
        .from('recruitment_members')
        .delete()
        .eq('id', targetId)
        .eq('party_id', myParty.id);
      if (error) throw error;
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'member',
        action: 'remove_member',
        partyId: myParty.id,
        memberId: targetId,
      });
      return jsonResponse(await loadMyState());
    }

    if (action === 'get_upload_url') {
      if (!isPartyEditable) return fail('ไม่สามารถอัปโหลดเอกสารหลังส่งใบสมัครแล้วได้', 409);
      const targetId = String(body.memberId || existingMember.id);
      const docType = String(body.docType || '');
      const mimeType = String(body.mimeType || '');
      if (docType === 'photo') return fail('การอัปโหลดรูปถ่าย 1.5 นิ้วดำเนินการโดยแอดมินสภานักเรียนเท่านั้น', 403);
      if (!isUuid(targetId) || !ALLOWED_DOC_TYPES.has(docType)) return fail('ประเภทเอกสารไม่ถูกต้อง');
      if (!ALLOWED_MIME_TYPES.has(mimeType)) return fail('รองรับเฉพาะไฟล์ JPG, PNG, WebP หรือ PDF เท่านั้น');
      if (targetId !== existingMember.id) return fail('สมาชิกแต่ละคนต้องอัปโหลดเอกสารด้วยบัญชีของตนเองเท่านั้น', 403);

      const { data: target } = await admin
        .from('recruitment_members')
        .select('id, member_submitted_at, member_status')
        .eq('id', targetId)
        .eq('party_id', myParty.id)
        .maybeSingle();
      if (!target) return fail('ไม่พบสมาชิกในพรรคนี้', 404);
      if (isMemberLocked(target)) {
        return fail('ใบสมัครนี้ถูกยืนยันส่งและล็อกแล้ว ไม่สามารถอัปโหลดเอกสารเพิ่มได้', 409);
      }

      const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      const path = `${ACADEMIC_YEAR}/${myParty.id}/${targetId}/${docType}-${Date.now()}.${ext}`;
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return jsonResponse({ path, token: data.token, signedUrl: data.signedUrl });
    }

    if (action === 'verify_doc') {
      if (!isPartyEditable) return fail('ไม่สามารถตรวจสอบเอกสารหลังส่งใบสมัครแล้วได้', 409);
      const targetId = String(body.memberId || existingMember.id);
      const docType = String(body.docType || '');
      const path = String(body.path || '').trim();
      if (!isUuid(targetId) || !['grade', 'conduct', 'consent'].includes(docType)) {
        return fail('ประเภทเอกสารสำหรับตรวจสอบไม่ถูกต้อง');
      }
      if (targetId !== existingMember.id) {
        return fail('สมาชิกแต่ละคนต้องตรวจสอบและอัปโหลดเอกสารด้วยบัญชีของตนเองเท่านั้น', 403);
      }
      if (!path || !isValidMemberStoragePath(path, myParty.id, targetId)) {
        return fail('เส้นทางไฟล์ไม่ถูกต้อง', 403);
      }

      const { data: target } = await admin
        .from('recruitment_members')
        .select('id, full_name, student_id, gpax, member_submitted_at, member_status, review_note, doc_grade_path, doc_conduct_path, doc_consent_path')
        .eq('id', targetId)
        .eq('party_id', myParty.id)
        .maybeSingle();
      if (!target) return fail('ไม่พบสมาชิกในพรรคนี้', 404);
      if (isMemberLocked(target)) {
        return fail('ใบสมัครนี้ถูกยืนยันส่งและล็อกแล้ว', 409);
      }

      const rawGpax = body.expectedGpax !== undefined && body.expectedGpax !== null && body.expectedGpax !== ''
        ? Number(body.expectedGpax)
        : (target.gpax !== null && target.gpax !== undefined ? Number(target.gpax) : null);
      const expectedGpax = rawGpax !== null && Number.isFinite(rawGpax) ? rawGpax : null;

      if (docType === 'grade' && expectedGpax === null) {
        await admin.storage.from(BUCKET).remove([path]).catch(() => {});
        return fail('กรุณากรอกและบันทึกเกรดเฉลี่ยสะสม (GPAX) ในขั้นที่ 1 ก่อนอัปโหลดใบแสดงผลการเรียน (ปพ.6)', 422);
      }

      const { data: blob, error: dlErr } = await admin.storage.from(BUCKET).download(path);
      if (dlErr || !blob) {
        return fail('ไม่พบไฟล์ที่อัปโหลดในระบบ กรุณาลองอัปโหลดใหม่อีกครั้ง', 404);
      }
      const rawBuf = await blob.arrayBuffer();
      if (rawBuf.byteLength === 0) {
        await admin.storage.from(BUCKET).remove([path]).catch(() => {});
        return fail('ไฟล์ที่อัปโหลดว่างเปล่า (0 ไบต์) กรุณาเลือกไฟล์ใหม่อีกครั้ง', 422);
      }
      if (rawBuf.byteLength > 10 * 1024 * 1024) {
        await admin.storage.from(BUCKET).remove([path]).catch(() => {});
        return fail('ไฟล์มีขนาดใหญ่เกิน 10 MB กรุณาลดขนาดไฟล์แล้วอัปโหลดใหม่', 422);
      }
      const fileBytes = new Uint8Array(rawBuf);
      const ext = path.split('.').pop()?.toLowerCase() || '';
      const mimeType = ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

      const result: DocVerifyResult = docType === 'consent'
        ? {
            passed: true,
            status: 'verified',
            message: 'อัปโหลดหนังสือยินยอมผู้ปกครองเรียบร้อยแล้ว',
          }
        : await verifyDocumentWithGemini({
            fileBytes,
            mimeType,
            docType: docType as 'grade' | 'conduct',
            expectedName: String(target.full_name || ''),
            expectedStudentId: String(target.student_id || ''),
            expectedGpax,
            minGpax: Number(settings.min_gpax ?? 3.0),
          });

      if (!result.passed) {
        await admin.storage.from(BUCKET).remove([path]).catch(() => {});
        return jsonResponse({ error: result.message, verification: result }, 422);
      }

      const docField = docType === 'grade'
        ? 'doc_grade_path'
        : docType === 'conduct'
        ? 'doc_conduct_path'
        : 'doc_consent_path';
      const docStatusField = docType === 'grade'
        ? 'doc_grade_status'
        : docType === 'conduct'
        ? 'doc_conduct_status'
        : 'doc_consent_status';
      const prevPath = docType === 'grade'
        ? target.doc_grade_path
        : docType === 'conduct'
        ? target.doc_conduct_path
        : target.doc_consent_path;

      const docPatch: Record<string, unknown> = {
        [docField]: path,
        [docStatusField]: 'pending',
        updated_at: new Date().toISOString(),
      };
      if (target.review_note && String(target.review_note).includes('[AI เตือน:')) {
        docPatch.review_note = stripAiWarningTags(target.review_note);
      }

      const { error: updErr } = await admin
        .from('recruitment_members')
        .update(docPatch)
        .eq('id', target.id);
      if (updErr) {
        await admin.storage.from(BUCKET).remove([path]).catch(() => {});
        throw updErr;
      }

      if (prevPath && prevPath !== path && isValidMemberStoragePath(prevPath, myParty.id, target.id)) {
        await admin.storage.from(BUCKET).remove([prevPath]).catch(() => {});
      }

      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'member',
        action: 'verify_doc',
        partyId: myParty.id,
        memberId: target.id,
      });

      return jsonResponse({ verification: result, state: await loadMyState() });
    }

    if (action === 'get_doc_url') {
      const targetId = String(body.memberId || existingMember.id);
      const path = String(body.path || '').trim();
      if (!isUuid(targetId) || !path || !isValidMemberStoragePath(path, myParty.id, targetId)) {
        return fail('ไม่มีสิทธิ์เข้าถึงเอกสารนี้', 403);
      }
      if (targetId !== existingMember.id && !isLeader) {
        return fail('ดูเอกสารได้เฉพาะของตนเองหรือหัวหน้าพรรคเท่านั้น', 403);
      }
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, 180);
      if (error) throw error;
      return jsonResponse({ signedUrl: data.signedUrl });
    }

    if (action === 'reorder_members') {
      if (!isLeader) return fail('เฉพาะหัวหน้าพรรคเท่านั้นที่จัดลำดับสมาชิกได้', 403);
      if (!isPartyEditable) return fail('ไม่สามารถจัดลำดับสมาชิกหลังส่งใบสมัครแล้วได้', 409);
      const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map((id: unknown) => String(id || '')) : [];
      if (orderedIds.length === 0 || orderedIds.some((id: string) => !isUuid(id))) {
        return fail('รายการลำดับสมาชิกไม่ถูกต้อง');
      }
      const { data: partyMembers, error: pmErr } = await admin
        .from('recruitment_members')
        .select('id')
        .eq('party_id', myParty.id);
      if (pmErr) throw pmErr;
      const validIds = new Set((partyMembers || []).map((m) => m.id));
      for (const id of orderedIds) {
        if (!validIds.has(id)) return fail('พบสมาชิกที่ไม่ได้สังกัดพรรคนี้ในรายการจัดลำดับ', 403);
      }
      const nowIso = new Date().toISOString();
      await Promise.all(
        orderedIds.map((id: string, idx: number) =>
          admin
            .from('recruitment_members')
            .update({ sort_order: idx + 1, updated_at: nowIso })
            .eq('id', id)
            .eq('party_id', myParty.id),
        ),
      );
      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'member',
        action: 'reorder_members',
        partyId: myParty.id,
        memberId: null,
      });
      return jsonResponse(await loadMyState());
    }

    if (action === 'get_student_photo') {
      const targetId = body.memberId ? String(body.memberId) : existingMember.id;
      if (!isUuid(targetId)) return fail('รหัสสมาชิกไม่ถูกต้อง');
      let target = existingMember;
      if (targetId !== existingMember.id) {
        if (!isLeader) return fail('ไม่มีสิทธิ์ดึงรูปของสมาชิกคนอื่น', 403);
        const { data } = await admin
          .from('recruitment_members')
          .select('*')
          .eq('id', targetId)
          .eq('party_id', myParty.id)
          .maybeSingle();
        if (!data) return fail('ไม่พบสมาชิกในพรรคนี้', 404);
        target = data;
      }
      const safePhotoPath = target.photo_path && isValidMemberStoragePath(target.photo_path, myParty.id, target.id)
        ? target.photo_path
        : null;
      const photo = await resolveStudentPhoto(admin, {
        studentId: String(target.student_id || ''),
        classroom: String(target.classroom || ''),
        photoPath: safePhotoPath,
      });
      return jsonResponse(photo);
    }

    if (action === 'submit_member') {
      if (!isPartyEditable) return fail('พรรคนี้ส่งใบสมัครไปแล้ว ไม่สามารถแก้ไขหรือส่งซ้ำได้', 409);
      if (myParty.status === 'draft') {
        const closedMsg = checkRegistrationOpen();
        if (closedMsg) return fail(closedMsg, 403);
      }
      if (isMemberLocked(existingMember)) {
        return fail('คุณยืนยันและส่งใบสมัครส่วนตัวไปแล้ว', 409);
      }
      const minGpax = Number(settings.min_gpax ?? 3.0);
      const missing: string[] = [];
      if (!String(existingMember.full_name || '').trim() || !String(existingMember.student_id || '').trim() || !ALLOWED_CLASSROOMS.has(String(existingMember.classroom || '').trim())) {
        missing.push('ข้อมูลประจำตัวนักเรียน ม.4');
      }
      if (!POSITION_MAP[existingMember.position_key]) missing.push('ตำแหน่งในพรรค');
      if (existingMember.gpax === null || existingMember.gpax === undefined || Number(existingMember.gpax) < minGpax) {
        missing.push(`GPAX ≥ ${minGpax.toFixed(2)}`);
      }
      if (!existingMember.student_signature_data) missing.push('ลายเซ็นนักเรียนผู้สมัคร');
      const hasConsent = Boolean(existingMember.doc_consent_path)
        || Boolean(existingMember.guardian_signature_data && String(existingMember.guardian_name || '').trim() && String(existingMember.guardian_phone || '').trim());
      if (!hasConsent) missing.push('คำยินยอมและลายเซ็นผู้ปกครอง');
      if (!existingMember.doc_grade_path) missing.push('ใบแสดงผลการเรียน (ปพ.6)');
      if (!existingMember.doc_conduct_path) missing.push('หลักฐานคุณลักษณะอันพึงประสงค์');
      if (missing.length > 0) {
        return fail(`กรุณากรอกข้อมูลและแนบเอกสารให้ครบก่อนกดส่ง: ${missing.join(', ')}`);
      }

      const nowIso = new Date().toISOString();
      const isResubmit = existingMember.member_status === 'revision_requested';
      const submitPatch: Record<string, unknown> = {
        member_submitted_at: nowIso,
        member_status: 'pending',
        review_note: '',
        updated_at: nowIso,
      };
      if (existingMember.doc_grade_status === 'revision_requested') submitPatch.doc_grade_status = 'pending';
      if (existingMember.doc_conduct_status === 'revision_requested') submitPatch.doc_conduct_status = 'pending';
      if (existingMember.doc_consent_status === 'revision_requested') submitPatch.doc_consent_status = 'pending';
      if (isResubmit && existingMember.clause14_checks && typeof existingMember.clause14_checks === 'object' && !Array.isArray(existingMember.clause14_checks)) {
        const cleanedChecks = { ...(existingMember.clause14_checks as Record<string, unknown>) };
        delete cleanedChecks.overall;
        submitPatch.clause14_checks = cleanedChecks;
      }

      const { error: smErr } = await admin
        .from('recruitment_members')
        .update(submitPatch)
        .eq('id', existingMember.id);
      if (smErr) throw smErr;

      const memberDisplayName = `${existingMember.prefix || ''}${existingMember.full_name || ''}`.trim() || userEmail;
      const emailTasks: Array<Promise<{ sent: boolean; error?: string }>> = [
        sendRecruitmentEmail({
          to: userEmail,
          subject: isResubmit
            ? `[SWSC] ยืนยันการส่งใบสมัครที่แก้ไขใหม่ — พรรค "${myParty.party_name}"`
            : `[SWSC] ยืนยันการส่งใบสมัครส่วนตัว — พรรค "${myParty.party_name}"`,
          htmlBody: buildRecruitmentEmailHtml({
            badgeText: isResubmit ? 'ส่งแก้ไขใบสมัครแล้ว' : 'ส่งใบสมัครส่วนตัวแล้ว',
            badgeBg: '#ede9fe',
            badgeColor: '#5b21b6',
            title: isResubmit
              ? 'ระบบได้รับใบสมัครที่แก้ไขใหม่ของคุณเรียบร้อยแล้ว'
              : 'ระบบได้รับใบสมัครส่วนตัวของคุณเรียบร้อยแล้ว',
            greeting: `เรียน ${memberDisplayName}`,
            bodyHtml: `<p style="margin:0 0 8px;">คุณได้ยืนยันและส่งใบสมัครส่วนตัวเข้าสังกัดพรรค <strong>${escapeEmailHtml(myParty.party_name)}</strong> ในตำแหน่ง <strong>${escapeEmailHtml(existingMember.position_label || existingMember.position_key)}</strong> เรียบร้อยแล้ว</p><p style="margin:0;">ขั้นตอนถัดไป: รอให้สมาชิกครบ ${Number(settings.target_member_count || 29)} คน และให้หัวหน้าพรรคกดส่งใบสมัครพรรครวมให้คณะกรรมการสภานักเรียนตรวจสอบ</p>`,
            ctaLabel: 'ตรวจสอบสถานะในระบบ',
            ctaUrl: APPLY_PORTAL_URL,
          }),
        }),
      ];
      if (isResubmit) {
        emailTasks.push(
          sendRecruitmentEmail({
            to: ADMIN_NOTIFY_EMAIL,
            subject: `[SWSC Admin] ผู้สมัครส่งใบสมัครแก้ไขใหม่แล้ว: ${memberDisplayName} (พรรค "${myParty.party_name}")`,
            htmlBody: buildRecruitmentEmailHtml({
              badgeText: 'ส่งแก้ไขใบสมัครแล้ว',
              badgeBg: '#ede9fe',
              badgeColor: '#5b21b6',
              title: `${memberDisplayName} ส่งใบสมัครที่แก้ไขกลับมาแล้ว`,
              greeting: 'เรียน คณะกรรมการสภานักเรียน',
              bodyHtml: `<p style="margin:0 0 8px;"><strong>ผู้สมัคร:</strong> ${escapeEmailHtml(memberDisplayName)} (${escapeEmailHtml(userEmail)})<br/><strong>พรรค:</strong> ${escapeEmailHtml(myParty.party_name)}<br/><strong>ตำแหน่ง:</strong> ${escapeEmailHtml(existingMember.position_label || existingMember.position_key)}</p><p style="margin:0;">สถานะสมาชิกถูกรีเซ็ตกลับเป็น <strong>รอตรวจ</strong> แล้ว สามารถเข้าตรวจสอบเอกสารในระบบผู้ดูแลได้ทันที</p>`,
              ctaLabel: 'เปิดหน้า Admin ตรวจใบสมัคร',
              ctaUrl: ADMIN_RECRUITMENT_URL,
            }),
          }),
        );
      }
      await Promise.allSettled(emailTasks);

      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'member',
        action: isResubmit ? 'member_resubmitted' : 'submit_member',
        partyId: myParty.id,
        memberId: existingMember.id,
      });

      return jsonResponse(await loadMyState());
    }

    if (action === 'submit_party') {
      if (!isLeader) return fail('เฉพาะหัวหน้าพรรคเท่านั้นที่กดยืนยันส่งใบสมัครพรรคได้', 403);
      if (!isPartyEditable) return fail('พรรคนี้ส่งใบสมัครไปแล้ว', 409);
      if (myParty.status === 'draft') {
        const closedMsg = checkRegistrationOpen();
        if (closedMsg) return fail(closedMsg, 403);
      }

      if (!String(myParty.party_name || '').trim()) {
        return fail('กรุณากรอกชื่อพรรคก่อนส่งใบสมัคร');
      }

      const { data: members, error: mErr } = await admin
        .from('recruitment_members')
        .select('*')
        .eq('party_id', myParty.id);
      if (mErr) throw mErr;
      const list = members || [];
      const targetCount = Number(settings.target_member_count || 29);
      const minGpax = Number(settings.min_gpax ?? 3.0);

      if (list.length !== targetCount) {
        return fail(`ต้องมีสมาชิกครบ ${targetCount} คนก่อนส่งใบสมัคร (ปัจจุบัน ${list.length} คน)`);
      }

      const posCounts: Record<string, number> = {};
      const classrooms = new Set<string>();
      const classroomCounts: Record<string, number> = {};
      const specialCounts: Record<string, number> = {};
      let specialTotal = 0;

      for (const m of list) {
        posCounts[m.position_key] = (posCounts[m.position_key] || 0) + 1;
        if (!String(m.full_name || '').trim() || !String(m.student_id || '').trim() || !ALLOWED_CLASSROOMS.has(String(m.classroom || '').trim())) {
          return fail(`สมาชิก ${m.email} ยังกรอกข้อมูลส่วนตัวหรือห้องเรียน ม.4 ไม่ครบถ้วน`);
        }
        if (m.gpax === null || Number(m.gpax) < minGpax) {
          return fail(`สมาชิก ${m.full_name || m.email} มี GPAX ต่ำกว่าเกณฑ์ (${minGpax.toFixed(2)})`);
        }
        const hasConsent = Boolean(m.doc_consent_path)
          || Boolean(m.guardian_signature_data && String(m.guardian_name || '').trim() && String(m.guardian_phone || '').trim());
        if (!m.doc_grade_path || !m.doc_conduct_path || !hasConsent) {
          return fail(`สมาชิก ${m.full_name || m.email} ยังส่งเอกสารหรือเซ็นหนังสือยินยอมผู้ปกครองไม่ครบทั้ง 3 รายการ`);
        }
        if (!m.student_signature_data) {
          return fail(`สมาชิก ${m.full_name || m.email} ยังไม่ได้ลงลายเซ็นผู้สมัคร`);
        }
        if (!isMemberLocked(m)) {
          return fail(`สมาชิก ${m.full_name || m.email} ยังไม่ได้กด "ยืนยันและส่งใบสมัครของฉัน" ในขั้นที่ 4`);
        }
        classrooms.add(m.classroom);
        classroomCounts[m.classroom] = (classroomCounts[m.classroom] || 0) + 1;
        if (m.is_special_room) {
          specialTotal += 1;
          const tag = String(m.special_room_or_club || '').trim() || m.classroom;
          specialCounts[tag] = (specialCounts[tag] || 0) + 1;
        }
      }

      for (const p of REQUIRED_POSITIONS) {
        const c = posCounts[p.key] || 0;
        if (c < 1) return fail(`ยังไม่มีผู้ดำรงตำแหน่ง "${p.label}"`);
        if (p.maxSlots && c > p.maxSlots) return fail(`ตำแหน่ง "${p.label}" มีผู้ดำรงตำแหน่งเกิน ${p.maxSlots} คน`);
      }

      if (classrooms.size <= 1) {
        return fail('สมาชิกพรรคทุกคนมาจากห้องเรียนเดียวกันทั้งหมด (ขัดระเบียบข้อ 22)');
      }
      if (specialTotal === list.length) {
        return fail('สมาชิกพรรคทุกคนมาจากห้องเรียนพิเศษทั้งหมด (ขัดระเบียบข้อ 21(8) และข้อ 22)');
      }
      if (settings.max_per_special_room) {
        const cap = Number(settings.max_per_special_room);
        const over = Object.entries(specialCounts).find(([, c]) => c > cap);
        if (over) return fail(`สมาชิกจากห้องเรียนพิเศษ/ชมรม "${over[0]}" เกินโควต้า (${over[1]}/${cap} คน)`);
      }
      if (settings.max_per_classroom) {
        const cap = Number(settings.max_per_classroom);
        const over = Object.entries(classroomCounts).find(([, c]) => c > cap);
        if (over) return fail(`สมาชิกจากห้อง ${over[0]} เกินโควต้า (${over[1]}/${cap} คน)`);
      }

      const { error: uErr } = await admin
        .from('recruitment_parties')
        .update({
          status: 'submitted',
          review_note: '',
          submitted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', myParty.id);
      if (uErr) throw uErr;

      const leaderDisplayName = `${existingMember.prefix || ''}${existingMember.full_name || ''}`.trim() || userEmail;
      await sendRecruitmentEmail({
        to: ADMIN_NOTIFY_EMAIL,
        subject: `[SWSC Admin] มีพรรคใหม่ส่งใบสมัครแล้ว: "${myParty.party_name}" (${list.length} คน)`,
        htmlBody: buildRecruitmentEmailHtml({
          badgeText: 'มีใบสมัครพรรคใหม่รอตรวจ',
          badgeBg: '#fef3c7',
          badgeColor: '#92400e',
          title: `พรรค "${myParty.party_name}" กดส่งใบสมัครเข้ามาแล้ว`,
          greeting: 'เรียน คณะกรรมการสภานักเรียน',
          bodyHtml: `<p style="margin:0 0 8px;"><strong>ชื่อพรรค:</strong> ${escapeEmailHtml(myParty.party_name)}<br/><strong>หัวหน้าพรรค:</strong> ${escapeEmailHtml(leaderDisplayName)} (${escapeEmailHtml(userEmail)})<br/><strong>จำนวนสมาชิก:</strong> ${list.length} คน (ยืนยันครบทุกคนแล้ว)</p><p style="margin:0;">สามารถเข้าหน้าผู้ดูแลระบบเพื่อตรวจสอบเอกสารและคุณสมบัติของสมาชิกทั้งหมดได้ทันที</p>`,
          ctaLabel: 'เปิดหน้า Admin ตรวจใบสมัคร',
          ctaUrl: ADMIN_RECRUITMENT_URL,
        }),
      });

      await broadcastRecruitmentChange({
        senderId: clientSyncId,
        scope: 'party',
        action: 'submit_party',
        partyId: myParty.id,
        memberId: null,
      });

      return jsonResponse(await loadMyState());
    }

    return fail('ไม่พบคำสั่งที่ร้องขอ', 404);
  } catch (err) {
    console.error('recruitment function error:', err);
    return fail(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในระบบ', 500);
  }
});
