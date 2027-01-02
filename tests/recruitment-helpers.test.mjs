/* global Buffer, Blob, Request, Response, setTimeout, clearTimeout */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import {
  MEMBER_STATUS_META,
  getReturnedDocKeys,
  isMemberSubmittedLocked,
} from '../src/apply/recruitmentConfig.js';
import {
  getSyncClientId,
  publishLocalRecruitmentSync,
  subscribeRecruitmentSync,
} from '../src/apply/recruitmentSync.js';

// Load recruitmentApi.js in Node by shimming Vite's extensionless imports & import.meta.env
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../supabaseClient' || specifier === './applySupabaseClient' || specifier === './recruitmentSync') {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('/src/supabaseClient.js') || url.endsWith('/src/apply/applySupabaseClient.js')) {
      return {
        shortCircuit: true,
        format: 'module',
        source: 'const client = { auth: { getSession: async () => ({ data: { session: null } }), refreshSession: async () => ({ data: { session: null } }) }, storage: { from: () => ({ uploadToSignedUrl: async () => ({ error: null }) }) } }; export const supabase = client; export const applySupabase = client;',
      };
    }
    if (url.endsWith('/src/apply/recruitmentApi.js')) {
      const source = fs.readFileSync(new URL(url), 'utf8').replaceAll(
        'import.meta.env',
        '({ VITE_SUPABASE_URL: "https://fixture.supabase.co", VITE_SUPABASE_ANON_KEY: "fixture-anon" })',
      );
      return { shortCircuit: true, format: 'module', source };
    }
    return nextLoad(url, context);
  },
});

const { normalizeUploadMime } = await import('../src/apply/recruitmentApi.js');

function createMockBroadcastChannelRegistry() {
  const channelsByName = new Map();
  class MockBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.closed = false;
      if (!channelsByName.has(name)) channelsByName.set(name, new Set());
      channelsByName.get(name).add(this);
    }
    postMessage(data) {
      if (this.closed) return;
      const peers = channelsByName.get(this.name);
      if (!peers) return;
      for (const peer of peers) {
        if (peer !== this && !peer.closed && typeof peer.onmessage === 'function') {
          peer.onmessage({ data: structuredClone(data) });
        }
      }
    }
    close() {
      this.closed = true;
      channelsByName.get(this.name)?.delete(this);
    }
  }
  return { MockBroadcastChannel };
}

function createMockSupabaseRealtime() {
  const listeners = new Map();
  let statusCb = null;
  const channel = {
    on(type, filter, handler) {
      const key = `${type}:${filter?.event || '*'}:${filter?.table || ''}`;
      listeners.set(key, handler);
      return channel;
    },
    subscribe(cb) {
      statusCb = cb;
      cb('SUBSCRIBED');
      return channel;
    },
    async unsubscribe() {},
  };
  return {
    client: {
      channel() { return channel; },
      async removeChannel() {},
    },
    emitBroadcast(payload) {
      const h = listeners.get('broadcast:recruitment_changed:');
      if (h) h({ payload });
    },
    setStatus(status) {
      if (statusCb) statusCb(status);
    },
  };
}

function loadRecruitmentEdgeHarness() {
  const indexPath = path.resolve('supabase/functions/recruitment/index.ts');
  const rawTs = fs.readFileSync(indexPath, 'utf8');
  const stripped = stripTypeScriptTypes(rawTs, { mode: 'strip' });
  const modified = stripped
    .replace(/import\s+\{[^}]*\}\s+from\s+['"][^'"]+['"];\s*/g, '')
    .replace(/Deno\.serve\(/, 'globalThis.__registerHandler(')
    + '\n;globalThis.__helpers = { thaiToArabicDigits, extractFirstJsonObject, stripAiWarningTags, sendRecruitmentEmail, broadcastRecruitmentChange, verifyDocumentWithGemini };';

  const envMap = new Map([
    ['SUPABASE_URL', 'https://mock.supabase.co'],
    ['SUPABASE_ANON_KEY', 'mock-anon-key'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'mock-service-key'],
    ['GEMINI_API_KEY', 'mock-gemini-key'],
    ['RECRUITMENT_MAILER_URL', 'https://mock-mailer.test/exec'],
    ['RECRUITMENT_MAILER_SECRET', 'mock-secret'],
  ]);

  const dbState = {
    settings: {
      academic_year: 2570,
      is_open: true,
      target_member_count: 29,
      min_gpax: 3.0,
      allowed_email_domain: 'sappha.ac.th',
      publish_approved_parties: false,
    },
    users: [
      { id: 'u-admin', auth_user_id: 'auth-admin', role: 'admin', dept_id: 3, banned: false },
    ],
    eligible: [
      { academic_year: 2570, student_id: '33001', prefix: 'นาย', full_name: 'สมชาย ใจดี', classroom: 'ม.4/1', student_no: 1 },
    ],
    parties: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        academic_year: 2570,
        party_name: 'พรรคทดลอง',
        status: 'submitted',
        leader_auth_user_id: 'auth-student',
        leader_email: '33001@sappha.ac.th',
        review_note: '',
      },
    ],
    members: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        party_id: '11111111-1111-4111-8111-111111111111',
        academic_year: 2570,
        auth_user_id: 'auth-student',
        email: '33001@sappha.ac.th',
        student_id: '33001',
        student_no: 1,
        prefix: 'นาย',
        full_name: 'สมชาย ใจดี',
        classroom: 'ม.4/1',
        position_key: 'president',
        position_label: 'ประธานคณะกรรมการสภานักเรียน',
        is_leader: true,
        gpax: 3.85,
        student_signature_data: 'data:image/png;base64,AAA',
        guardian_name: 'นายสมศักดิ์ ใจดี',
        guardian_phone: '0811111111',
        guardian_signature_data: 'data:image/png;base64,BBB',
        doc_grade_path: '2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/grade-old.png',
        doc_conduct_path: '2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/conduct-old.png',
        doc_consent_path: null,
        doc_grade_status: 'pending',
        doc_conduct_status: 'pending',
        doc_consent_status: 'pending',
        member_status: 'pending',
        member_submitted_at: new Date().toISOString(),
        review_note: '[AI เตือน: ปพ. อ่านไม่ชัด]',
        clause14_checks: { '1': 'pass', overall: 'fail' },
      },
    ],
    storageFiles: new Map([
      ['2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/grade-old.png', Buffer.from([1, 2, 3])],
      ['2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/grade-new.png', Buffer.from([4, 5, 6])],
      ['2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/conduct-old.png', Buffer.from([7, 8, 9])],
    ]),
    removedPaths: [],
  };

  function makeQueryBuilder(table) {
    const filters = [];
    let updatePatch = null;
    let insertRow = null;
    let isSingle = false;
    let isMaybeSingle = false;

    const getRows = () => {
      if (table === 'recruitment_settings') return [dbState.settings];
      if (table === 'users') return dbState.users;
      if (table === 'recruitment_eligible_students') return dbState.eligible;
      if (table === 'recruitment_parties') return dbState.parties;
      if (table === 'recruitment_members') return dbState.members;
      return [];
    };

    const matchRow = (row) => filters.every(([op, col, val]) => {
      if (op === 'eq') return row[col] === val;
      if (op === 'ilike') return String(row[col] || '').toLowerCase() === String(val || '').toLowerCase();
      if (op === 'in') return val.includes(row[col]);
      return true;
    });

    const exec = () => {
      const rows = getRows();
      if (updatePatch) {
        const updated = [];
        for (let i = 0; i < rows.length; i++) {
          if (matchRow(rows[i])) {
            rows[i] = { ...rows[i], ...updatePatch };
            updated.push(rows[i]);
          }
        }
        return { data: (isSingle || isMaybeSingle) ? (updated[0] || null) : updated, error: null };
      }
      if (insertRow) {
        rows.push(insertRow);
        return { data: (isSingle || isMaybeSingle) ? insertRow : [insertRow], error: null };
      }
      const matched = rows.filter(matchRow);
      return { data: (isSingle || isMaybeSingle) ? (matched[0] || null) : matched, error: null };
    };

    const builder = {
      select() { return builder; },
      eq(col, val) { filters.push(['eq', col, val]); return builder; },
      ilike(col, val) { filters.push(['ilike', col, val]); return builder; },
      in(col, val) { filters.push(['in', col, val]); return builder; },
      order() { return builder; },
      update(patch) { updatePatch = patch; return builder; },
      insert(row) { insertRow = row; return builder; },
      single() { isSingle = true; return Promise.resolve(exec()); },
      maybeSingle() { isMaybeSingle = true; return Promise.resolve(exec()); },
      then(resolve, reject) { return Promise.resolve(exec()).then(resolve, reject); },
    };
    return builder;
  }

  const mockAdmin = {
    from: (table) => makeQueryBuilder(table),
    storage: {
      from: () => ({
        async download(p) {
          const buf = dbState.storageFiles.get(p);
          if (!buf) return { data: null, error: new Error('not found') };
          return { data: new Blob([buf]), error: null };
        },
        async remove(paths) {
          dbState.removedPaths.push(...paths);
          for (const p of paths) dbState.storageFiles.delete(p);
          return { data: paths, error: null };
        },
        async createSignedUrl(p) {
          return { data: { signedUrl: `https://mock.supabase.co/signed/${p}` }, error: null };
        },
      }),
    },
  };

  let capturedHandler = null;
  let currentCallerId = 'auth-admin';
  let currentCallerEmail = 'admin@sappha.ac.th';
  const mocks = {
    mailer: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    gemini: async () => new Response(JSON.stringify({ outputs: [] }), { status: 200 }),
    broadcastCalls: [],
  };

  const context = {
    ...globalThis,
    console: { ...console, warn: () => {} },
    crypto: globalThis.crypto,
    fetch: async (url, init) => {
      const sUrl = String(url);
      if (sUrl.includes('mock-mailer.test')) return mocks.mailer(url, init);
      if (sUrl.includes('generativelanguage.googleapis.com')) return mocks.gemini(url, init);
      if (sUrl.includes('/realtime/v1/api/broadcast')) {
        mocks.broadcastCalls.push({ url: sUrl, headers: init?.headers, body: JSON.parse(init?.body || '{}') });
        return new Response(JSON.stringify({ ok: true }), { status: 202 });
      }
      throw new Error(`Unexpected fetch: ${sUrl}`);
    },
    AbortController: globalThis.AbortController,
    setTimeout,
    clearTimeout,
    Response,
    Request,
    Blob,
    Uint8Array,
    TextEncoder: globalThis.TextEncoder,
    btoa: globalThis.btoa,
    Deno: { env: { get: (k) => envMap.get(k) || '' } },
    corsHeaders: { 'Access-Control-Allow-Origin': '*' },
    getAdminClient: () => mockAdmin,
    jsonResponse: (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
    createClient: () => ({
      auth: {
        async getUser() {
          return { data: { user: { id: currentCallerId, email: currentCallerEmail } }, error: null };
        },
      },
    }),
    __registerHandler: (fn) => { capturedHandler = fn; },
  };

  vm.runInNewContext(modified, context);
  return {
    helpers: context.__helpers,
    dbState,
    mocks,
    async callEdge(body, callerId = 'auth-admin', callerEmail = 'admin@sappha.ac.th') {
      currentCallerId = callerId;
      currentCallerEmail = callerEmail;
      const req = new Request('https://mock.supabase.co/functions/v1/recruitment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify(body),
      });
      const res = await capturedHandler(req);
      return { status: res.status, data: await res.json() };
    },
  };
}

test('recruitmentConfig status metadata and returned-doc helpers', () => {
  assert.equal(MEMBER_STATUS_META.revision_requested.label, 'ตีกลับแล้ว');
  assert.equal(MEMBER_STATUS_META.revision_requested.tone, 'rose');
  assert.deepEqual(
    getReturnedDocKeys({
      doc_grade_status: 'revision_requested',
      doc_conduct_status: 'approved',
      doc_consent_status: 'revision_requested',
    }),
    ['grade', 'consent'],
  );
  assert.deepEqual(getReturnedDocKeys(null), []);
  assert.equal(isMemberSubmittedLocked({ member_submitted_at: '2027-01-01T00:00:00Z', member_status: 'pending' }), true);
  assert.equal(isMemberSubmittedLocked({ member_submitted_at: '2027-01-01T00:00:00Z', member_status: 'revision_requested' }), false);
});

test('normalizeUploadMime handles .JPG, empty file.type, and image/jpg', () => {
  assert.equal(normalizeUploadMime({ name: 'grade.JPG', type: '' }), 'image/jpeg');
  assert.equal(normalizeUploadMime({ name: 'grade.JPEG', type: '' }), 'image/jpeg');
  assert.equal(normalizeUploadMime({ name: 'conduct.PNG', type: '' }), 'image/png');
  assert.equal(normalizeUploadMime({ name: 'card.webp', type: '' }), 'image/webp');
  assert.equal(normalizeUploadMime({ name: 'transcript.PDF', type: '' }), 'application/pdf');
  assert.equal(normalizeUploadMime({ name: 'photo.jpg', type: 'image/jpg' }), 'image/jpeg');
  assert.equal(normalizeUploadMime({ name: 'unknown.xyz', type: '' }), '');
  assert.equal(normalizeUploadMime({ name: 'noext', type: '' }), '');
});

test('recruitmentSync deduplicates >50 events, suppresses self-echo, and coalesces bursts with single-flight queue', async () => {
  const prevBc = globalThis.BroadcastChannel;
  const { MockBroadcastChannel } = createMockBroadcastChannelRegistry();
  globalThis.BroadcastChannel = MockBroadcastChannel;
  const rt = createMockSupabaseRealtime();
  const syncCalls = [];
  let releaseFirst = null;

  const unsubscribe = subscribeRecruitmentSync(rt.client, {
    onSync: async (payload) => {
      syncCalls.push(payload);
      if (syncCalls.length === 1) {
        await new Promise((r) => { releaseFirst = r; });
      }
    },
  });

  try {
    const selfId = getSyncClientId();
    assert.ok(selfId.length > 8);

    // 1. Self-echo suppression via Realtime & BroadcastChannel
    rt.emitBroadcast({ eventId: 'self-1', senderId: selfId, scope: 'member' });
    publishLocalRecruitmentSync({ scope: 'party' });
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 0);

    // 2. Burst coalescing + single-flight queue
    rt.emitBroadcast({ eventId: 'burst-1', senderId: 'other-1', scope: 'member' });
    rt.emitBroadcast({ eventId: 'burst-2', senderId: 'other-2', scope: 'party' });
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 1);
    assert.equal(syncCalls[0].scope, 'all');

    // While first onSync is still in-flight, emit two more events -> must queue, not overlap
    rt.emitBroadcast({ eventId: 'inflight-1', senderId: 'other-1', scope: 'member' });
    rt.emitBroadcast({ eventId: 'inflight-2', senderId: 'other-2', scope: 'member' });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(syncCalls.length, 1);

    releaseFirst();
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 2);
    assert.equal(syncCalls[1].scope, 'member');

    // 3. Deduplication across >50 events (last 50 remembered, older evicted)
    for (let i = 1; i <= 55; i++) {
      rt.emitBroadcast({ eventId: `dedup-${i}`, senderId: 'other-1', scope: 'settings' });
    }
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 3);

    // Re-emitting any of the last 50 (dedup-6..dedup-55) must be suppressed
    rt.emitBroadcast({ eventId: 'dedup-6', senderId: 'other-1', scope: 'settings' });
    rt.emitBroadcast({ eventId: 'dedup-55', senderId: 'other-1', scope: 'settings' });
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 3);

    // Re-emitting dedup-1 (evicted after 50 newer events) is accepted again
    rt.emitBroadcast({ eventId: 'dedup-1', senderId: 'other-1', scope: 'settings' });
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(syncCalls.length, 4);
  } finally {
    unsubscribe();
    globalThis.BroadcastChannel = prevBc;
  }
});

test('Edge Function helpers: Thai numerals, noisy JSON extraction, AI tag stripping, and mailer validation', async () => {
  const { helpers } = loadRecruitmentEdgeHarness();
  const norm = (v) => JSON.parse(JSON.stringify(v));

  assert.equal(helpers.thaiToArabicDigits('๓.๘๕'), '3.85');
  assert.equal(helpers.thaiToArabicDigits('๓๓๐๐๑'), '33001');
  assert.equal(helpers.thaiToArabicDigits('ม.๔/๑ รหัส ๓๓๐๐๑'), 'ม.4/1 รหัส 33001');

  const parsedFenced = JSON.parse(
    helpers.extractFirstJsonObject('ผลวิเคราะห์:\n```json\n{"readable":true,"reason_th":"พบ {GPAX} \\"๓.๘๕\\""}\n```\nจบ'),
  );
  assert.equal(parsedFenced.readable, true);
  assert.equal(parsedFenced.reason_th, 'พบ {GPAX} "๓.๘๕"');

  assert.equal(
    helpers.stripAiWarningTags('เหตุผลแอดมิน\n[AI เตือน: ปพ. อ่านไม่ชัด รอตรวจซ้ำ]\nบรรทัดสอง'),
    'เหตุผลแอดมิน\nบรรทัดสอง',
  );

  // sendRecruitmentEmail edge responses
  const cases = [
    { res: () => new Response('<!DOCTYPE html><html>err</html>', { status: 200 }), expected: { sent: false, error: 'ระบบส่งเมลตอบกลับผิดพลาด (HTML)' } },
    { res: () => new Response(JSON.stringify({ ok: false }), { status: 200 }), expected: { sent: false, error: 'ส่งอีเมลไม่สำเร็จ' } },
    { res: () => new Response(JSON.stringify({ success: false, message: 'Quota' }), { status: 200 }), expected: { sent: false, error: 'Quota' } },
    { res: () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }), expected: { sent: true } },
    { res: () => new Response('', { status: 200 }), expected: { sent: true } },
    { res: () => new Response('fail', { status: 500 }), expected: { sent: false, error: 'HTTP 500' } },
  ];
  for (const c of cases) {
    // Swap global mailer mock via fetch inside harness
    const harness = loadRecruitmentEdgeHarness();
    harness.mocks.mailer = async () => c.res();
    const out = norm(await harness.helpers.sendRecruitmentEmail({ to: 'a@sappha.ac.th', subject: 's', htmlBody: 'b' }));
    assert.deepEqual(out, c.expected);
  }
});

test('Edge Function end-to-end transitions: Gemini Thai numerals + fallback, party unlock, verify_doc cleanup, and submit_member reset', async () => {
  const { helpers, dbState, mocks, callEdge } = loadRecruitmentEdgeHarness();

  // Model fallback on 503 + Thai numerals in fenced JSON
  let modelCalls = 0;
  mocks.gemini = async () => {
    modelCalls += 1;
    if (modelCalls === 1) return new Response('Service Unavailable', { status: 503 });
    return new Response(JSON.stringify({
      outputs: [{
        type: 'text',
        text: '```json\n{"readable":true,"is_valid_doc_type":true,"detected_doc_type":"ปพ.6","student_name_found":"สมชาย ใจดี","student_id_found":"๓๓๐๐๑","gpax_found":"๓.๘๕","conduct_result_found":"","reason_th":"ผ่าน"}\n```',
      }],
    }), { status: 200 });
  };
  const vRes = await helpers.verifyDocumentWithGemini({
    fileBytes: new Uint8Array([1, 2, 3]),
    mimeType: 'image/png',
    docType: 'grade',
    expectedName: 'สมชาย ใจดี',
    expectedStudentId: '33001',
    expectedGpax: 3.85,
    minGpax: 3.0,
  });
  assert.equal(modelCalls, 2);
  assert.equal(vRes.passed, true);
  assert.equal(vRes.status, 'verified');
  assert.equal(vRes.extracted.student_id_found, '33001');
  assert.equal(vRes.extracted.gpax_found, 3.85);

  // admin_review_member rejects member on 'submitted' party -> unlocks party
  const revRes = await callEdge({
    action: 'admin_review_member',
    memberId: '22222222-2222-4222-8222-222222222222',
    member_status: 'revision_requested',
    doc_grade_status: 'revision_requested',
    doc_conduct_status: 'approved',
    review_note: 'ภาพ ปพ.6 เบลอ',
    clause14_checks: { '1': 'pass', '6': 'fail', overall: 'fail' },
    clientSyncId: 'admin-sync-1',
  });
  assert.equal(revRes.status, 200);
  assert.equal(revRes.data.member.member_status, 'revision_requested');
  assert.equal(revRes.data.member.member_submitted_at, null);
  assert.equal(revRes.data.party.status, 'revision_requested');
  assert.equal(mocks.broadcastCalls.at(-1).body.messages[0].payload.scope, 'all');

  // verify_doc warning does not pollute review_note and deletes previous Storage file
  mocks.gemini = async () => new Response(JSON.stringify({
    outputs: [{ type: 'text', text: '{"readable":false,"is_valid_doc_type":true,"detected_doc_type":"ปพ.6","student_name_found":"","student_id_found":"","gpax_found":"","reason_th":"เบลอ"}' }],
  }), { status: 200 });
  dbState.members[0].review_note = 'ภาพ ปพ.6 เบลอ\n[AI เตือน: เก่า]';
  const verRes = await callEdge({
    action: 'verify_doc',
    memberId: '22222222-2222-4222-8222-222222222222',
    docType: 'grade',
    path: '2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/grade-new.png',
    expectedGpax: 3.85,
    clientSyncId: 'student-sync-1',
  }, 'auth-student', '33001@sappha.ac.th');
  assert.equal(verRes.status, 200);
  assert.equal(verRes.data.verification.status, 'warning');
  assert.equal(verRes.data.state.myMember.doc_grade_status, 'pending');
  assert.equal(verRes.data.state.myMember.review_note, 'ภาพ ปพ.6 เบลอ');
  assert.ok(dbState.removedPaths.includes('2570/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/grade-old.png'));

  // submit_member re-submit clears review_note, resets remaining revision_requested doc statuses, and clears clause14_checks.overall
  dbState.members[0].doc_consent_status = 'revision_requested';
  const subRes = await callEdge({
    action: 'submit_member',
    clientSyncId: 'student-sync-1',
  }, 'auth-student', '33001@sappha.ac.th');
  assert.equal(subRes.status, 200);
  assert.equal(subRes.data.myMember.member_status, 'pending');
  assert.equal(subRes.data.myMember.review_note, '');
  assert.equal(subRes.data.myMember.doc_grade_status, 'pending');
  assert.equal(subRes.data.myMember.doc_conduct_status, 'approved');
  assert.equal(subRes.data.myMember.doc_consent_status, 'pending');
  assert.equal(subRes.data.myMember.clause14_checks.overall, undefined);
  assert.equal(subRes.data.myMember.clause14_checks['1'], 'pass');
  assert.equal(mocks.broadcastCalls.at(-1).body.messages[0].payload.action, 'member_resubmitted');
});
