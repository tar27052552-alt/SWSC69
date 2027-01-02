/* global process, Buffer, URL, console, setTimeout */
// Multi-context Playwright E2E test for Recruitment R1 ("ตีกลับแล้ว"), R2 (end-to-end doc review),
// and R3 (cross-device live synchronization without manual reloads).
// All Supabase HTTP & Realtime WebSocket requests are mocked locally; never touches live data.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PLAYWRIGHT_MODULE =
  process.env.PLAYWRIGHT_MODULE ||
  'C:/Users/papu/AppData/Roaming/npm/node_modules/playwright/index.mjs';
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { chromium } = await import(pathToFileURL(PLAYWRIGHT_MODULE).href);

const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/RkAAAAASUVORK5CYII=';
const PNG_1X1_BUF = Buffer.from(PNG_1X1_BASE64, 'base64');
const SIGNATURE_DATA_URL = `data:image/png;base64,${PNG_1X1_BASE64}`;

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 4175;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForHttpReady(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not respond at ${url} within ${timeoutMs}ms`);
}

function makeJwtSession({ userId, email }) {
  const exp = Math.floor(Date.now() / 1000) + 7200;
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const token = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({
    sub: userId,
    email,
    exp,
    aud: 'authenticated',
    role: 'authenticated',
  })}.fixture`;
  return {
    access_token: token,
    refresh_token: 'fixture-refresh',
    expires_at: exp,
    expires_in: 7200,
    token_type: 'bearer',
    user: {
      id: userId,
      email,
      identities: [],
      app_metadata: {},
      user_metadata: { full_name: email },
    },
  };
}

const port = await getFreePort();
const previewProc = spawn(
  process.execPath,
  [
    resolve('node_modules/vite/bin/vite.js'),
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
  ],
  {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

const base = `http://127.0.0.1:${port}/SWSC69/`;
let browser = null;

try {
  await waitForHttpReady(`${base}apply/`);

  browser = await chromium.launch({
    headless: true,
    executablePath: CHROMIUM_PATH,
  });

  const adminAId = '00000000-0000-4000-8000-0000000000a1';
  const adminBId = '00000000-0000-4000-8000-0000000000b2';
  const applicantId = '00000000-0000-4000-8000-0000000000c3';
  const partyId = '10000000-0000-4000-8000-000000000001';
  const memberId = '20000000-0000-4000-8000-000000000001';
  const applicantEmail = '69001@sappha.ac.th';
  const nowIso = new Date().toISOString();

  // Shared backend state across all 3 BrowserContexts
  const state = {
    settings: {
      academic_year: 2570,
      is_open: true,
      target_member_count: 29,
      min_gpax: 3.0,
      allowed_email_domain: 'sappha.ac.th',
      max_per_special_room: null,
      max_per_classroom: null,
      open_at: null,
      deadline_at: null,
      publish_approved_parties: false,
      consent_template_url: '',
      announcement_note: '',
      timeline: [],
    },
    parties: [
      {
        id: partyId,
        academic_year: 2570,
        party_name: 'พรรคทดสอบซิงก์',
        slogan: 'เพื่อนักเรียนทุกคน',
        ideology: 'โปร่งใส ตรวจสอบได้',
        policies: [{ title: 'นโยบายทดสอบ', detail: 'รายละเอียดนโยบาย' }],
        invite_code: 'SW70-TEST01',
        leader_auth_user_id: applicantId,
        leader_email: applicantEmail,
        status: 'submitted',
        party_number: null,
        review_note: '',
        submitted_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    members: [
      {
        id: memberId,
        party_id: partyId,
        academic_year: 2570,
        auth_user_id: applicantId,
        email: applicantEmail,
        student_id: '69001',
        student_no: 1,
        prefix: 'นาย',
        full_name: 'ทดสอบ สภานักเรียน',
        nickname: 'ต้น',
        classroom: 'ม.4/1',
        study_plan: 'วิทย์-คณิต',
        birth_date: '2010-05-10',
        nationality: 'ไทย',
        religion: 'พุทธ',
        experience: 'คณะกรรมการห้องเรียน',
        is_special_room: false,
        special_room_or_club: '',
        gpax: 3.75,
        phone: '0812345678',
        position_key: 'president',
        position_label: 'ประธานคณะกรรมการสภานักเรียน',
        is_leader: true,
        sort_order: 1,
        doc_grade_path: `2570/${partyId}/${memberId}/grade-initial.png`,
        doc_conduct_path: `2570/${partyId}/${memberId}/conduct-initial.png`,
        doc_consent_path: null,
        photo_path: null,
        doc_grade_status: 'pending',
        doc_conduct_status: 'pending',
        doc_consent_status: 'pending',
        member_status: 'pending',
        member_submitted_at: nowIso,
        review_note: '',
        clause14_checks: {},
        student_signature_data: SIGNATURE_DATA_URL,
        guardian_name: 'นายสมชาย ทดสอบ',
        guardian_relation: 'บิดา',
        guardian_phone: '0898765432',
        guardian_comment: 'อนุญาตและยินดีสนับสนุน',
        guardian_signature_data: SIGNATURE_DATA_URL,
        guardian_consent_signed_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    eligibleStudent: {
      academic_year: 2570,
      student_id: '69001',
      student_no: 1,
      prefix: 'นาย',
      full_name: 'ทดสอบ สภานักเรียน',
      classroom: 'ม.4/1',
      email: applicantEmail,
    },
    signedUrlShouldFail: false,
    simulateEmailError: false,
    docUrlFetchCount: 0,
    verifyDocCalls: [],
    uploadedPaths: new Set([
      `2570/${partyId}/${memberId}/grade-initial.png`,
      `2570/${partyId}/${memberId}/conduct-initial.png`,
    ]),
  };

  // Realtime WebSocket relay hub across all 3 BrowserContexts
  const wsConnections = new Set();

  function relayBroadcast({ senderId, scope, action, partyId: pId = null, memberId: mId = null }) {
    const payload = {
      eventId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      senderId: senderId || 'server',
      scope,
      action,
      partyId: pId,
      memberId: mId,
      ts: Date.now(),
    };
    for (const conn of wsConnections) {
      if (conn.closed) continue;
      const joinRef = conn.topics.get('realtime:recruitment-live-2570');
      if (joinRef === undefined) continue;
      try {
        conn.ws.send(
          JSON.stringify([
            joinRef,
            null,
            'realtime:recruitment-live-2570',
            'broadcast',
            {
              type: 'broadcast',
              event: 'recruitment_changed',
              payload,
            },
          ]),
        );
      } catch {
        // Ignore closed socket
      }
    }
  }

  function buildApplicantState() {
    const party = state.parties[0] || null;
    const partyMembers = party ? state.members.filter((m) => m.party_id === party.id) : [];
    const myMember = partyMembers.find((m) => m.id === memberId) || null;
    return {
      settings: state.settings,
      eligible: true,
      eligibleStudent: state.eligibleStudent,
      party,
      members: partyMembers,
      myMember,
    };
  }

  async function installContextMocks(ctx, { role, session, storageKey, isApplicant = false }) {
    await ctx.addInitScript(
      ({ key, sess, email, acceptPdpa }) => {
        localStorage.setItem(key, JSON.stringify(sess));
        if (acceptPdpa) {
          localStorage.setItem(`swsc_pdpa_accepted_2570_${email}`, new Date().toISOString());
        }
      },
      {
        key: storageKey,
        sess: session,
        email: session.user.email,
        acceptPdpa: isApplicant,
      },
    );

    await ctx.routeWebSocket('**/realtime/v1/websocket*', (ws) => {
      const conn = { ws, topics: new Map(), closed: false };
      wsConnections.add(conn);

      ws.onMessage((raw) => {
        if (typeof raw !== 'string') return;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          return;
        }
        if (!Array.isArray(parsed) || parsed.length < 4) return;
        const [joinRef, ref, topic, event] = parsed;
        if (event === 'phx_join') {
          conn.topics.set(topic, joinRef ?? null);
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        } else if (event === 'heartbeat') {
          ws.send(JSON.stringify([joinRef, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]));
        } else if (event === 'phx_leave') {
          conn.topics.delete(topic);
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        }
      });

      ws.onClose(() => {
        conn.closed = true;
        wsConnections.delete(conn);
      });
    });

    await ctx.route('**/*.supabase.co/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;

      if (path.includes('/auth/v1/')) {
        return route.fulfill({
          json: path.endsWith('/user') ? session.user : session,
        });
      }

      if (path.includes('/rpc/get_my_council_profile')) {
        return route.fulfill({
          json: [
            {
              id: session.user.id,
              name: role === 'adminA' ? 'แอดมินเอ' : 'แอดมินบี',
              nickname: role,
              student_id: '99999',
              dept_id: 3,
              role: 'admin',
              avatar: 'A',
              avatar_color: '#673ab7',
            },
          ],
        });
      }

      if (path.includes('/realtime/v1/api/broadcast')) {
        return route.fulfill({ status: 202, json: { ok: true } });
      }

      if (path.includes('/storage/v1/object/upload/sign/recruitment-docs/')) {
        const storagePath = decodeURIComponent(path.split('/storage/v1/object/upload/sign/recruitment-docs/')[1] || '');
        state.uploadedPaths.add(storagePath);
        return route.fulfill({
          status: 200,
          json: { Key: `recruitment-docs/${storagePath}`, Id: storagePath },
        });
      }

      if (path.includes('/storage/v1/object/sign/recruitment-docs/') || path.includes('/storage/v1/object/recruitment-docs/')) {
        return route.fulfill({
          status: 200,
          contentType: 'image/png',
          body: PNG_1X1_BUF,
          headers: { 'access-control-allow-origin': '*' },
        });
      }

      if (path.endsWith('/functions/v1/recruitment')) {
        const body = req.postDataJSON() || {};
        const action = String(body.action || '');
        const senderId = String(body.clientSyncId || 'server');

        if (action === 'public_overview') {
          return route.fulfill({ json: { settings: state.settings, approvedParties: [] } });
        }

        if (action === 'admin_overview') {
          return route.fulfill({
            json: { settings: state.settings, parties: state.parties, members: state.members },
          });
        }

        if (action === 'admin_get_student_photo' || action === 'get_student_photo') {
          return route.fulfill({
            json: { found: true, base64: PNG_1X1_BASE64, mimeType: 'image/png' },
          });
        }

        if (action === 'admin_get_doc_url' || action === 'get_doc_url') {
          if (action === 'admin_get_doc_url') state.docUrlFetchCount += 1;
          if (action === 'admin_get_doc_url' && state.signedUrlShouldFail) {
            return route.fulfill({
              status: 500,
              json: { error: 'ไม่สามารถสร้างลิงก์พรีวิวเอกสารได้ (จำลองข้อผิดพลาด)' },
            });
          }
          const docPath = String(body.path || '');
          return route.fulfill({
            json: {
              signedUrl: `${url.origin}/storage/v1/object/sign/recruitment-docs/${docPath}?token=fixture`,
            },
          });
        }

        if (action === 'admin_update_settings') {
          state.settings = {
            ...state.settings,
            announcement_note:
              typeof body.announcement_note === 'string'
                ? body.announcement_note
                : state.settings.announcement_note,
          };
          relayBroadcast({ senderId, scope: 'settings', action });
          return route.fulfill({ json: { settings: state.settings } });
        }

        if (action === 'admin_review_member') {
          const idx = state.members.findIndex((m) => m.id === body.memberId);
          if (idx === -1) return route.fulfill({ status: 404, json: { error: 'ไม่พบสมาชิก' } });

          const prev = state.members[idx];
          const next = { ...prev, updated_at: new Date().toISOString() };
          for (const f of ['doc_grade_status', 'doc_conduct_status', 'doc_consent_status', 'member_status']) {
            if (body[f]) next[f] = body[f];
          }
          const isRevision =
            next.member_status === 'revision_requested' ||
            next.doc_grade_status === 'revision_requested' ||
            next.doc_conduct_status === 'revision_requested' ||
            next.doc_consent_status === 'revision_requested';
          if (isRevision) {
            next.member_status = 'revision_requested';
            next.member_submitted_at = null;
          }
          if (typeof body.review_note === 'string') {
            next.review_note = body.review_note.replace(/\[AI เตือน:[^\]]*\]/g, '').trim();
          }
          if (body.clause14_checks && typeof body.clause14_checks === 'object') {
            next.clause14_checks = { ...body.clause14_checks };
          }
          if (next.member_status === 'approved' && !isRevision) {
            if (next.doc_grade_status === 'revision_requested') next.doc_grade_status = 'approved';
            if (next.doc_conduct_status === 'revision_requested') next.doc_conduct_status = 'approved';
            if (next.doc_consent_status === 'revision_requested') next.doc_consent_status = 'approved';
          }
          state.members[idx] = next;

          const pIdx = state.parties.findIndex((p) => p.id === next.party_id);
          let responseParty = pIdx !== -1 ? state.parties[pIdx] : null;
          let partyWasUnlocked = false;
          if (isRevision && responseParty && (responseParty.status === 'submitted' || responseParty.status === 'approved')) {
            responseParty = {
              ...responseParty,
              status: 'revision_requested',
              updated_at: new Date().toISOString(),
            };
            state.parties[pIdx] = responseParty;
            partyWasUnlocked = true;
          }

          relayBroadcast({
            senderId,
            scope: partyWasUnlocked ? 'all' : 'member',
            action,
            partyId: next.party_id,
            memberId: next.id,
          });

          const emailSent = !state.simulateEmailError;
          return route.fulfill({
            json: {
              member: next,
              party: responseParty,
              email_sent: emailSent,
              email_to: next.email,
              email_error: emailSent ? null : 'ระบบส่งเมลตอบกลับผิดพลาด (HTML)',
            },
          });
        }

        if (action === 'my_state') {
          return route.fulfill({ json: buildApplicantState() });
        }

        if (action === 'upsert_member') {
          const idx = state.members.findIndex((m) => m.id === (body.memberId || memberId));
          if (idx !== -1) {
            const prev = state.members[idx];
            state.members[idx] = {
              ...prev,
              nickname: body.nickname !== undefined ? body.nickname : prev.nickname,
              study_plan: body.study_plan !== undefined ? body.study_plan : prev.study_plan,
              gpax: body.gpax !== undefined && body.gpax !== '' ? Number(body.gpax) : prev.gpax,
              phone: body.phone !== undefined ? body.phone : prev.phone,
              experience: body.experience !== undefined ? body.experience : prev.experience,
              updated_at: new Date().toISOString(),
            };
            relayBroadcast({
              senderId,
              scope: 'member',
              action,
              partyId: prev.party_id,
              memberId: prev.id,
            });
          }
          return route.fulfill({ json: buildApplicantState() });
        }

        if (action === 'get_upload_url') {
          const docType = String(body.docType || 'grade');
          const pathOut = `2570/${partyId}/${memberId}/${docType}-${Date.now()}.png`;
          return route.fulfill({
            json: {
              path: pathOut,
              token: 'fixture-upload-token',
              signedUrl: `${url.origin}/storage/v1/object/upload/sign/recruitment-docs/${pathOut}?token=fixture-upload-token`,
            },
          });
        }

        if (action === 'verify_doc') {
          const docType = String(body.docType || 'grade');
          const docPath = String(body.path || '');
          const idx = state.members.findIndex((m) => m.id === (body.memberId || memberId));
          state.verifyDocCalls.push({ docType, docPath, expectedGpax: body.expectedGpax });
          if (idx !== -1) {
            const docField = docType === 'grade' ? 'doc_grade_path' : docType === 'conduct' ? 'doc_conduct_path' : 'doc_consent_path';
            const statusField = docType === 'grade' ? 'doc_grade_status' : docType === 'conduct' ? 'doc_conduct_status' : 'doc_consent_status';
            const prev = state.members[idx];
            state.members[idx] = {
              ...prev,
              [docField]: docPath,
              [statusField]: 'pending',
              review_note: String(prev.review_note || '').replace(/\[AI เตือน:[^\]]*\]/g, '').trim(),
              updated_at: new Date().toISOString(),
            };
            relayBroadcast({
              senderId,
              scope: 'member',
              action,
              partyId: prev.party_id,
              memberId: prev.id,
            });
          }
          return route.fulfill({
            json: {
              verification: {
                passed: true,
                status: 'warning',
                message: 'AI อ่านเอกสารไม่ชัดเจนบางส่วน แต่บันทึกไฟล์แล้ว (รอตรวจโดยคณะกรรมการฯ)',
              },
              state: buildApplicantState(),
            },
          });
        }

        if (action === 'submit_member') {
          const idx = state.members.findIndex((m) => m.id === memberId);
          if (idx !== -1) {
            const prev = state.members[idx];
            const cleanedChecks = { ...(prev.clause14_checks || {}) };
            delete cleanedChecks.overall;
            state.members[idx] = {
              ...prev,
              member_submitted_at: new Date().toISOString(),
              member_status: 'pending',
              review_note: '',
              doc_grade_status: prev.doc_grade_status === 'revision_requested' ? 'pending' : prev.doc_grade_status,
              doc_conduct_status: prev.doc_conduct_status === 'revision_requested' ? 'pending' : prev.doc_conduct_status,
              doc_consent_status: prev.doc_consent_status === 'revision_requested' ? 'pending' : prev.doc_consent_status,
              clause14_checks: cleanedChecks,
              updated_at: new Date().toISOString(),
            };
            relayBroadcast({
              senderId,
              scope: 'member',
              action: 'member_resubmitted',
              partyId: prev.party_id,
              memberId: prev.id,
            });
          }
          return route.fulfill({ json: buildApplicantState() });
        }

        return route.fulfill({ status: 404, json: { error: `Unhandled mocked action: ${action}` } });
      }

      return route.fulfill({ json: [] });
    });

    await ctx.route('**/script.google.com/**', (r) => r.fulfill({ json: { success: true, data: [] } }));
    await ctx.route('**/cdn.onesignal.com/**', (r) => r.abort());
    await ctx.route('**/accounts.google.com/**', (r) => r.abort());
  }

  const ctxAdminA = await browser.newContext();
  const ctxAdminB = await browser.newContext();
  const ctxApplicant = await browser.newContext();

  await installContextMocks(ctxAdminA, {
    role: 'adminA',
    session: makeJwtSession({ userId: adminAId, email: 'admin-a@example.test' }),
    storageKey: 'sb-pzlcxctnnhjqpbhwcxqx-auth-token',
  });
  await installContextMocks(ctxAdminB, {
    role: 'adminB',
    session: makeJwtSession({ userId: adminBId, email: 'admin-b@example.test' }),
    storageKey: 'sb-pzlcxctnnhjqpbhwcxqx-auth-token',
  });
  await installContextMocks(ctxApplicant, {
    role: 'applicant',
    session: makeJwtSession({ userId: applicantId, email: applicantEmail }),
    storageKey: 'swsc-apply-auth-token',
    isApplicant: true,
  });

  const pageA = await ctxAdminA.newPage();
  const pageB = await ctxAdminB.newPage();
  const pageC = await ctxApplicant.newPage();

  const pageErrors = [];
  for (const [label, pg] of [['AdminA', pageA], ['AdminB', pageB], ['ApplicantC', pageC]]) {
    pg.on('pageerror', (err) => pageErrors.push(`${label}: ${err.message}`));
  }

  // ── Step 0: Open all 3 sessions concurrently and verify Realtime subscription ──
  await Promise.all([
    pageA.goto(`${base}admin/#/admin-recruitment`),
    pageB.goto(`${base}admin/#/admin-recruitment`),
    pageC.goto(`${base}apply/`),
  ]);

  await Promise.all([
    pageA.locator('[data-testid="admin-sync-status"].is-live').waitFor(),
    pageB.locator('[data-testid="admin-sync-status"].is-live').waitFor(),
    pageC.locator('[data-testid="applicant-sync-status"].is-live').waitFor(),
  ]);

  await pageA.locator('.rec-party-item', { hasText: 'พรรคทดสอบซิงก์' }).click();
  await pageB.locator('.rec-party-item', { hasText: 'พรรคทดสอบซิงก์' }).click();
  await pageA.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' }).waitFor();
  await pageB.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' }).waitFor();
  await pageC.getByText('ยืนยันและส่งใบสมัครส่วนตัวเรียบร้อยแล้ว (ล็อกการแก้ไข)').waitFor();

  // ── Step 1: Signed Doc Preview Error/Retry (Admin B) & No-Flicker Preview (Admin A) ──
  state.signedUrlShouldFail = true;
  await pageB.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' }).getByRole('button', { name: 'ตรวจเอกสาร' }).click();
  const modalB = pageB.locator('.rec-modal-split');
  await modalB.waitFor();
  await modalB.getByRole('button', { name: 'ลองโหลดลิงก์เอกสารอีกครั้ง' }).waitFor();
  assert.equal(await modalB.getByText('ยังไม่ได้อัปโหลด').count(), 0);

  state.signedUrlShouldFail = false;
  await modalB.getByRole('button', { name: 'ลองโหลดลิงก์เอกสารอีกครั้ง' }).click();
  const previewImgB = modalB.locator('.rec-doc-preview-frame img');
  await previewImgB.waitFor();
  assert.equal(await previewImgB.evaluate((el) => el.complete && el.naturalWidth > 0), true);
  await modalB.getByRole('button', { name: 'ปิด' }).click();

  // Open Admin A Review Modal and verify preview loads cleanly + record fetch count
  await pageA.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' }).getByRole('button', { name: 'ตรวจเอกสาร' }).click();
  const modalA = pageA.locator('.rec-modal-split');
  await modalA.waitFor();
  const previewImgA = modalA.locator('.rec-doc-preview-frame img');
  await previewImgA.waitFor();
  assert.equal(await previewImgA.evaluate((el) => el.complete && el.naturalWidth > 0), true);
  const fetchCountAfterOpenA = state.docUrlFetchCount;

  // ── Step 2: Admin A Clicks "ตีกลับ" + Simulated Email Failure Warning (R1 + R2 + R3) ──
  state.simulateEmailError = true;
  await modalA.getByRole('button', { name: 'ตีกลับ (ปลดล็อก & ส่งเมล)' }).click();
  const revisionDialogA = pageA.locator('.rec-modal-backdrop .rec-modal').filter({ hasText: 'ตีกลับเพื่อแก้ไข' });
  await revisionDialogA.waitFor();
  const modalBox = await revisionDialogA.boundingBox();
  assert(modalBox && modalBox.width > 300 && modalBox.y >= 0, 'Revision modal should be visibly centered');

  await revisionDialogA.getByLabel('ใบแสดงผลการเรียน (ปพ.6)').check();
  const reasonText = 'กรุณาอัปโหลด ปพ.6 ที่เห็นเกรดเฉลี่ยสะสมชัดเจน';
  await revisionDialogA.locator('textarea').fill(reasonText);
  await revisionDialogA.getByRole('button', { name: 'ยืนยันตีกลับ & ส่งอีเมลแจ้งน้อง' }).click();

  // Assert Admin A surfaces warning notice for GAS email failure
  await pageA.locator('.rec-notice-warning').filter({ hasText: 'ส่งอีเมลไม่สำเร็จ' }).waitFor();

  // Assert Admin A did NOT refetch signed URLs unnecessarily on status change (no flicker)
  assert.equal(state.docUrlFetchCount, fetchCountAfterOpenA, 'Signed URLs must not refetch on status edit');

  // Assert R1 in Admin A Review Modal (header, returned banner, doc tab, footer)
  assert.equal(await modalA.getByTestId('review-modal-status').innerText(), 'ตีกลับแล้ว');
  await modalA.getByTestId('review-modal-returned-banner').filter({ hasText: reasonText }).waitFor();
  await modalA.getByRole('button', { name: /↩ ใบเกรด \(ปพ\.6\) • ตีกลับแล้ว/ }).waitFor();

  // Assert R1 + R2 (party unlock) in Admin A party table & Tab 2
  await modalA.getByRole('button', { name: 'ปิด' }).click();
  const rowA = pageA.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' });
  await rowA.locator('[data-status="revision_requested"]', { hasText: 'ตีกลับแล้ว' }).waitFor();
  await rowA.locator('[data-doc-status="revision_requested"]', { hasText: '↩ ใบเกรด (ปพ.6) (ตีกลับแล้ว)' }).waitFor();
  await pageA.locator('.rec-card', { hasText: 'พรรคทดสอบซิงก์' }).locator('span', { hasText: 'ตีกลับแล้ว (ส่งกลับให้แก้ไข)' }).first().waitFor();

  await pageA.getByRole('button', { name: /2\. ค้นหานักเรียนทั้งหมด/ }).click();
  const tab2RowA = pageA.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' });
  await tab2RowA.locator('[data-status="revision_requested"]', { hasText: 'ตีกลับแล้ว' }).waitFor();
  await tab2RowA.locator('[data-doc-status="revision_requested"]', { hasText: '↩ ใบเกรด (ปพ.6) (ตีกลับแล้ว)' }).waitFor();
  await tab2RowA.getByText(reasonText).waitFor();

  // Re-open Review Modal on Admin A (Tab 1) so we verify open modal stays open across incoming syncs in Step 4
  await pageA.getByRole('button', { name: /1\. ตรวจพรรคผู้สมัคร/ }).click();
  await pageA.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' }).getByRole('button', { name: 'ตรวจเอกสาร' }).click();
  await modalA.waitFor();

  // Assert R3 Automatic Live Sync on Admin B (NO reload!)
  const rowB = pageB.locator('tr', { hasText: 'ทดสอบ สภานักเรียน' });
  await rowB.locator('[data-status="revision_requested"]', { hasText: 'ตีกลับแล้ว' }).waitFor();
  await rowB.getByText(reasonText).waitFor();
  await pageB.locator('.rec-card', { hasText: 'พรรคทดสอบซิงก์' }).locator('span', { hasText: 'ตีกลับแล้ว (ส่งกลับให้แก้ไข)' }).first().waitFor();

  // Assert R1 + R3 Automatic Live Sync on Applicant C (NO reload!)
  const bannerC = pageC.getByTestId('applicant-revision-banner');
  await bannerC.waitFor();
  await bannerC.getByText('ตีกลับแล้ว', { exact: true }).first().waitFor();
  await bannerC.getByText(reasonText).waitFor();
  await bannerC.getByText('ใบแสดงผลการเรียน ปพ.6 (GPAX ≥ 3.00)').waitFor();

  // Verify Party Roster tab on Applicant C shows explicit "ปลดล็อกให้แก้ไข" + "ตีกลับแล้ว"
  await pageC.getByRole('button', { name: /สมาชิกพรรค/ }).click();
  const rosterRowC = pageC.locator('.apply-members-desktop-table tr', { hasText: 'ทดสอบ สภานักเรียน' });
  await rosterRowC.getByText('ปลดล็อกให้แก้ไข').waitFor();
  await rosterRowC.getByText('ตีกลับแล้ว', { exact: true }).waitFor();
  await rosterRowC.getByText('↩ ใบเกรด (ปพ.6) (ตีกลับแล้ว)').waitFor();
  await pageC.getByRole('button', { name: /ใบสมัครของฉัน/ }).click();

  // ── Step 3: Dirty Draft Preservation During Live Sync (R3) ──
  const nicknameFieldC = pageC.locator('.form-field', { hasText: 'ชื่อเล่น' }).locator('input');
  await nicknameFieldC.fill('ต้นกล้า-ยังไม่บันทึก');
  // Trigger a settings broadcast from Admin B while Applicant C has unsaved draft
  await pageB.getByRole('button', { name: /3\. ตั้งค่าระบบ/ }).click();
  await pageB.locator('textarea, input').first().waitFor();
  const announceInput = pageB.locator('input[placeholder*="ประกาศ"]');
  if (await announceInput.count()) {
    await announceInput.fill('ประกาศทดสอบซิงก์สด');
  }
  await pageB.getByRole('button', { name: 'บันทึกการตั้งค่าทั้งหมด' }).click();
  await pageB.locator('.rec-notice-success').waitFor();
  await pageB.getByRole('button', { name: /1\. ตรวจพรรคผู้สมัคร/ }).click();

  await pageC.waitForTimeout(450);
  assert.equal(await nicknameFieldC.inputValue(), 'ต้นกล้า-ยังไม่บันทึก', 'Unsaved draft must survive silent live sync');

  // ── Step 4: Applicant C Quick-Jumps to Step 3, Re-uploads Grade Doc & Re-submits (R2 + R3) ──
  await bannerC.getByRole('button', { name: 'ไปอัปโหลดใหม่ขั้นที่ 3' }).click();
  const gradeBoxC = pageC.locator('.doc-box', { hasText: 'ใบแสดงผลการเรียน ปพ.6' });
  await gradeBoxC.waitFor();
  assert.equal(await gradeBoxC.evaluate((el) => el.classList.contains('is-returned')), true);
  await gradeBoxC.getByText('ตีกลับแล้ว', { exact: true }).waitFor();

  const gradeFileInput = gradeBoxC.locator('input[type="file"]').first();
  await gradeFileInput.setInputFiles({
    name: 'grade-reupload.png',
    mimeType: 'image/png',
    buffer: PNG_1X1_BUF,
  });

  // Dismiss AI warning modal (must NOT pollute review_note!)
  const alertDialogC = pageC.getByRole('alertdialog');
  await alertDialogC.waitFor();
  await alertDialogC.getByRole('button', { name: 'ตกลง' }).click();

  // Verify input.value was cleared for same-filename re-upload and review_note was not polluted
  assert.equal(await gradeFileInput.inputValue(), '', 'File input value must reset after upload');
  assert.equal(state.verifyDocCalls.length, 1);
  assert.equal(
    String(state.members[0].review_note || '').includes('[AI เตือน:'),
    false,
    'AI warning must not pollute recruitment_members.review_note',
  );
  await gradeBoxC.getByText('รอตรวจ', { exact: true }).waitFor();

  // Go to Step 4, verify "ตีกลับแล้ว" still visible prior to re-submit, then re-submit
  await pageC.getByRole('tab', { name: /ตรวจสอบและส่ง/ }).click();
  await pageC.locator('.apply-card', { hasText: 'ขั้นที่ 4' }).getByText('ตีกลับแล้ว', { exact: true }).waitFor();
  await pageC.getByRole('button', { name: 'ยืนยันและส่งใบสมัครของฉัน' }).click();
  const confirmModalC = pageC.getByRole('dialog', { name: /ยืนยันการส่งใบสมัคร/ });
  await confirmModalC.waitFor();
  await confirmModalC.locator('input[type="checkbox"]').check();
  await confirmModalC.getByRole('button', { name: 'ยืนยันและส่งใบสมัครทันที' }).click();

  // Dismiss submit confirmation alert and verify locked state on Applicant C
  const postSubmitAlert = pageC.getByRole('alertdialog');
  await postSubmitAlert.waitFor();
  await postSubmitAlert.getByRole('button', { name: 'ตกลง' }).click();
  await pageC.getByText('ยืนยันและส่งใบสมัครส่วนตัวเรียบร้อยแล้ว (ล็อกการแก้ไข)').waitFor();
  assert.equal(await pageC.getByTestId('applicant-revision-banner').count(), 0);
  assert.equal(state.members[0].review_note, '', 'Re-submit must clear stale review_note');
  assert.equal(state.members[0].clause14_checks.overall, undefined, 'Re-submit must clear stale clause14 overall');

  // Assert Admin A (still-open Review Modal!) & Admin B automatically sync back to "รอตรวจ" without reload
  assert.equal(await modalA.isVisible(), true, 'Open Review Modal must remain open across incoming sync');
  await modalA.locator('[data-testid="review-modal-status"][data-status="pending"]', { hasText: 'รอตรวจ' }).waitFor();
  assert.equal(await modalA.getByTestId('review-modal-returned-banner').count(), 0);
  await rowB.locator('[data-status="pending"]', { hasText: 'รอตรวจ' }).waitFor();
  assert.equal(await rowB.getByText(reasonText).count(), 0);

  // ── Step 5: Admin A Approves ("ผ่านครบทั้งหมด") with Confirmed Email & Syncs to B + C ──
  state.simulateEmailError = false;
  await modalA.getByRole('button', { name: 'ผ่านครบทั้งหมด' }).click();
  await pageA.locator('.rec-notice-success').filter({ hasText: applicantEmail }).waitFor();
  await modalA.locator('[data-testid="review-modal-status"][data-status="approved"]', { hasText: 'ผ่าน' }).waitFor();

  await rowB.locator('[data-status="approved"]', { hasText: 'ผ่าน' }).waitFor();
  await pageC.getByRole('tab', { name: /ข้อมูลส่วนตัว/ }).click();
  await pageC.locator('.apply-card', { hasText: 'ขั้นที่ 1' }).getByText('ผ่าน', { exact: true }).waitFor();

  assert.equal(pageErrors.length, 0, `Uncaught page errors:\n${pageErrors.join('\n')}`);

  console.log(
    'PASS: R1 ("ตีกลับแล้ว" across Admin table/Tab2/modal & Applicant banner/roster/steps), R2 (signed-URL retry/no-flicker, email warning/success, AI clean verify, re-upload reset & re-submit cleanup, party unlock), R3 (3-context live sync via Realtime WebSocket without reload, dirty draft & open modal preserved)',
  );
} finally {
  if (browser) await browser.close().catch(() => {});
  previewProc.kill();
}
