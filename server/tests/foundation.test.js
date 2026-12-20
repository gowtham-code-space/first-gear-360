import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { authService } from '../src/feature/auth/auth.service.js';
import { ROLES } from '../src/constants/roles.js';
import { authenticate, authorize } from '../src/middleware/auth.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { validate } from '../src/middleware/validate.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { signAccessToken } from '../src/utils/jwt.js';

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET /api/health returns standardized 200 envelope', async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, 'Service is healthy');
    assert.equal(body.data.status, 'ok');
  });
});

test('Zod validation middleware returns 422 with errors array', async () => {
  const app = createApp();
  // Add a temporary route before errorHandler by creating a minimal express app or testing /api/v1/auth/sessions/:sessionId
  // Here we verify validate() + errorHandler directly via a lightweight router test
  const express = (await import('express')).default;
  const testApp = express();
  testApp.use(express.json());
  testApp.post(
    '/validate-test',
    validate({
      body: z.object({
        email: z.string().email(),
        count: z.number().int().positive(),
      }),
    }),
    (req, res) => res.json({ success: true, data: req.body })
  );
  testApp.use(errorHandler);

  await withServer(testApp, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/validate-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', count: -1 }),
    });
    const body = await res.json();

    assert.equal(res.status, 422);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Validation failed');
    assert.ok(Array.isArray(body.errors));
    assert.equal(body.errors.length, 2);
  });
});

test('Global error handling formats 404 and unexpected errors cleanly', async () => {
  const app = createApp();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    const body = await res.json();

    assert.equal(res.status, 404);
    assert.equal(body.success, false);
    assert.match(body.message, /Route not found/);
  });
});

test('TiDB pool failure returns 503 and keeps the refresh cookie for a retry', async (context) => {
  const failure = Object.assign(new Error('Pool failure: connect EACCES'), {
    code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '45028' } } },
  });
  context.mock.method(authService, 'refreshSession', async () => { throw failure; });
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/refresh`, { method: 'POST' });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('set-cookie'), null);
    const body = await response.json();
    assert.equal(body.message, 'Database temporarily unavailable. Please try again.');
  });
});

test('Authentication and RBAC middleware enforce JWT and roles', async () => {
  const app = createApp();
  const userToken = signAccessToken({ id: 'usr_1', email: 'user@example.com', role: ROLES.USER });
  const adminToken = signAccessToken({ id: 'usr_2', email: 'admin@example.com', role: ROLES.ADMIN });

  await withServer(app, async (baseUrl) => {
    // Missing token -> 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/auth/admin/ping`);
    assert.equal(unauthRes.status, 401);

    // USER role -> 403
    const userRes = await fetch(`${baseUrl}/api/v1/auth/admin/ping`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userRes.status, 403);
    const userBody = await userRes.json();
    assert.equal(userBody.success, false);

    // ADMIN role -> 200
    const adminRes = await fetch(`${baseUrl}/api/v1/auth/admin/ping`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.success, true);
    assert.equal(adminBody.data.user.role, ROLES.ADMIN);
  });
});

test('Rate limiter middleware returns standardized 429 when limit is exceeded', async () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
  const app = createApp({ apiLimiter: limiter });

  await withServer(app, async (baseUrl) => {
    // /api/v1/auth/me will return 401 twice, then 429 on 3rd request
    const r1 = await fetch(`${baseUrl}/api/v1/auth/me`);
    const r2 = await fetch(`${baseUrl}/api/v1/auth/me`);
    const r3 = await fetch(`${baseUrl}/api/v1/auth/me`);

    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);

    const body = await r3.json();
    assert.equal(body.success, false);
    assert.match(body.message, /Too many requests/i);
  });
});
