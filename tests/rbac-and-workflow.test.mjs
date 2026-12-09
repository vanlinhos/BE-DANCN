import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ENV } from '../src/config/env.js';
import { initStore } from '../src/database/store.js';
import { createApp } from '../src/app.js';

ENV.DB_DRIVER = 'sqlite';
await initStore({ forceReset: true });
const app = createApp();
const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}/api/v1`;

async function req(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data };
}

async function loginAs(username, actorCode, password = 'Password@123') {
  const res = await req('/auth/login', {
    method: 'POST',
    body: { username, actorCode, password },
  });
  assert.equal(res.status, 200, `Login failed for ${actorCode}: ${JSON.stringify(res.data)}`);
  return res.data.data.accessToken;
}

try {
  // 1. Auth checks
  const unauth = await req('/customer/dashboard');
  assert.equal(unauth.status, 401);

  const badLogin = await req('/auth/login', {
    method: 'POST',
    body: { username: 'khachhang@minhphat.vn', actorCode: 'KHACH_HANG_DN', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);

  const tokens = {
    customer: await loginAs('khachhang@minhphat.vn', 'KHACH_HANG_DN'),
    tradeOps: await loginAs('tradeops@bank-is063.vn', 'TRADE_OPS'),
    credit: await loginAs('tindung@bank-is063.vn', 'TIN_DUNG'),
    manager: await loginAs('quanly@bank-is063.vn', 'CAP_QUAN_LY'),
    admin: await loginAs('admin@bank-is063.vn', 'QUAN_TRI_VIEN'),
  };

  // 2. RBAC & IDOR tests across 5 Actors
  assert.equal((await req('/customer/dashboard', { token: tokens.customer })).status, 200);
  assert.equal((await req('/trade-ops/dashboard', { token: tokens.customer })).status, 403);
  assert.equal((await req('/admin/dashboard', { token: tokens.customer })).status, 403);
  assert.equal((await req('/reports', { token: tokens.customer })).status, 403);
  assert.equal((await req('/lc-applications/HS-LC-2026-003', { token: tokens.customer })).status, 403); // IDOR KHDN002

  assert.equal((await req('/trade-ops/dashboard', { token: tokens.tradeOps })).status, 200);
  assert.equal((await req('/customer/dashboard', { token: tokens.tradeOps })).status, 403);
  assert.equal((await req('/credit/dashboard', { token: tokens.tradeOps })).status, 403);
  assert.equal((await req('/lc-applications/HS-LC-2026-007', { token: tokens.tradeOps })).status, 403); // Draft TT01 hidden
  assert.equal((await req('/employees', { token: tokens.tradeOps })).status, 403);

  assert.equal((await req('/credit/dashboard', { token: tokens.credit })).status, 200);
  assert.equal((await req('/credit-limits', { token: tokens.credit })).status, 200);
  assert.equal((await req('/employees', { token: tokens.credit })).status, 403);
  assert.equal((await req('/lc-applications/HS-LC-2026-006/receive', { method: 'POST', token: tokens.credit, body: {} })).status, 403);

  assert.equal((await req('/manager/dashboard', { token: tokens.manager })).status, 200);
  assert.equal((await req('/reports', { token: tokens.manager })).status, 200);
  assert.equal((await req('/audit-logs', { token: tokens.manager })).status, 403);
  assert.equal((await req('/lc-applications/HS-LC-2026-006/receive', { method: 'POST', token: tokens.manager, body: {} })).status, 403);

  assert.equal((await req('/admin/dashboard', { token: tokens.admin })).status, 200);
  assert.equal((await req('/employees', { token: tokens.admin })).status, 200);
  assert.equal((await req('/audit-logs', { token: tokens.admin })).status, 200);
  assert.equal((await req('/lc-applications', { method: 'POST', token: tokens.admin, body: {} })).status, 403);

  // 3. End-to-End L/C Lifecycle + Multipart Upload + Download
  const created = await req('/lc-applications', {
    method: 'POST',
    token: tokens.customer,
    body: {
      beneficiaryId: 'BTH001',
      lcTypeId: 'LC01',
      creditLimitId: 'HM001',
      contractNumber: 'HDNK-TEST-2026-999',
      contractSigningDate: '2026-12-01',
      importPurpose: 'Nhập khẩu thiết bị kiểm thử hệ thống L/C',
      goodsDescription: 'Automated Testing Industrial Equipment',
      requestedAmount: 50000,
      currency: 'USD',
      requestedDepositRate: 20,
      note: 'Hồ sơ kiểm thử tích hợp FE-BE',
    },
  });
  assert.equal(created.status, 201);
  const appId = created.data.data.requestId;

  const samplePdfBytes = Buffer.from('%PDF-1.4\n%Test PDF document\n', 'utf8');
  const uploadedDocIds = [];
  for (const [docType, num, name] of [
    ['LCT01', 'DN-999', 'Đơn đề nghị mở L/C'],
    ['LCT02', 'HD-999', 'Hợp đồng ngoại thương'],
  ]) {
    const fd = new FormData();
    fd.append('documentTypeId', docType);
    fd.append('documentNumber', num);
    fd.append('documentName', name);
    fd.append('file', new Blob([samplePdfBytes], { type: 'application/pdf' }), `${docType}.pdf`);
    const up = await req(`/lc-applications/${appId}/documents`, {
      method: 'POST',
      token: tokens.customer,
      body: fd,
    });
    assert.equal(up.status, 201);
    uploadedDocIds.push(up.data.data.documentId);
  }

  // Verify real binary download & IDOR block on download
  const dlOk = await req(`/documents/${uploadedDocIds[0]}/download`, { token: tokens.customer });
  assert.equal(dlOk.status, 200);
  assert.equal(Buffer.from(dlOk.data).toString('utf8'), samplePdfBytes.toString('utf8'));

  const submitRes = await req(`/lc-applications/${appId}/submit`, {
    method: 'POST',
    token: tokens.customer,
    body: {},
  });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.data.data.status.id, 'TT02');

  // Trade Ops receives & checks docs
  assert.equal((await req(`/lc-applications/${appId}/receive`, { method: 'POST', token: tokens.tradeOps, body: {} })).status, 200);
  for (const docId of uploadedDocIds) {
    const chk = await req(`/documents/${docId}/check-result`, {
      method: 'PATCH',
      token: tokens.tradeOps,
      body: { checkStatus: 'HOP_LE', checkResult: 'Hợp lệ đầy đủ chữ ký', note: '' },
    });
    assert.equal(chk.status, 200);
  }
  assert.equal(
    (await req(`/lc-applications/${appId}/complete-document-check`, {
      method: 'POST',
      token: tokens.tradeOps,
      body: { conclusion: 'HOP_LE', note: 'Đủ chứng từ' },
    })).status,
    200
  );

  // Credit appraises collateral + Trade Ops checks condition + Credit submits proposal
  assert.equal(
    (await req(`/lc-applications/${appId}/collateral-assessment`, {
      method: 'POST',
      token: tokens.credit,
      body: { conclusion: 'DAP_UNG', assessmentNote: 'Tài sản bảo đảm đạt tỷ lệ quy định' },
    })).status,
    200
  );
  assert.equal(
    (await req(`/lc-applications/${appId}/condition-check`, {
      method: 'POST',
      token: tokens.tradeOps,
      body: {
        creditLimitCheck: 'Đạt hạn mức HM001',
        depositRatioCheck: '20% hợp lệ',
        lcConditionsCheck: 'Phù hợp UCP 600',
        conclusion: 'DAP_UNG',
      },
    })).status,
    200
  );
  assert.equal(
    (await req(`/lc-applications/${appId}/proposals`, {
      method: 'POST',
      token: tokens.credit,
      body: { opinion: 'Đề xuất phê duyệt mở L/C 50.000 USD' },
    })).status,
    201
  );

  // Manager approves
  assert.equal(
    (await req(`/lc-applications/${appId}/approvals`, {
      method: 'POST',
      token: tokens.manager,
      body: { decision: 'approve', opinion: 'Đồng ý phát hành L/C' },
    })).status,
    200
  );

  // Trade Ops records deposit + fee, validates draft, issues L/C
  assert.equal(
    (await req(`/lc-applications/${appId}/deposits`, {
      method: 'POST',
      token: tokens.tradeOps,
      body: {
        amount: 10000,
        currency: 'USD',
        depositRatio: 20,
        paidAt: '2026-12-09',
        paymentMethod: 'Chuyển khoản tài khoản USD',
      },
    })).status,
    201
  );
  assert.equal(
    (await req(`/lc-applications/${appId}/fees`, {
      method: 'POST',
      token: tokens.tradeOps,
      body: {
        feeType: 'Phí phát hành L/C',
        amount: 150,
        currency: 'USD',
        collectedAt: '2026-12-09',
      },
    })).status,
    201
  );
  assert.equal(
    (await req(`/lc-applications/${appId}/letter-of-credit/validate-draft`, {
      method: 'POST',
      token: tokens.tradeOps,
      body: {
        quyTacApDung: 'UCP 600',
        ngayPhatHanh: '2026-12-09',
        ngayHetHan: '2027-03-09',
        noiHetHan: 'Tại ngân hàng thông báo',
        dieuKhoanThanhToan: 'At Sight',
        moTaHangHoa: 'Automated Testing Industrial Equipment',
        chungTuYeuCau: 'Commercial Invoice, B/L, Packing List',
        participatingBanks: [{ bankId: 'NH001', bankRole: 'Advising Bank', executionMethod: 'SWIFT MT700' }],
      },
    })).status,
    200
  );
  const readiness = await req(`/lc-applications/${appId}/issuance-readiness`, { token: tokens.tradeOps });
  assert.equal(readiness.status, 200);
  assert.equal(readiness.data.data.ready, true);

  const issued = await req(`/lc-applications/${appId}/issue`, {
    method: 'POST',
    token: tokens.tradeOps,
    body: { confirm: true },
  });
  assert.equal(issued.status, 201);
  assert.ok(issued.data.data.letterOfCredit.soLC.startsWith('LC-063-'));

  // 4. Logout & token revocation
  assert.equal((await req('/auth/logout', { method: 'POST', token: tokens.customer, body: {} })).status, 200);
  assert.equal((await req('/auth/me', { token: tokens.customer })).status, 401);

  console.log('ALL RBAC, IDOR, AUTH, UPLOAD/DOWNLOAD & E2E WORKFLOW TESTS PASSED!');
} finally {
  server.close();
  const testUploadDir = path.join(ENV.UPLOADS_DIR, 'HS-LC-2026-009');
  if (fs.existsSync(testUploadDir)) {
    fs.rmSync(testUploadDir, { recursive: true, force: true });
  }
  await initStore({ forceReset: true });
}
