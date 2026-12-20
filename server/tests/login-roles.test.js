import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import passport from 'passport';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from '../src/app.js';
import { isGoogleOAuthConfigured } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql } from '../src/db/repository.js';
import { allowsPortal, authService, loginAccount, resolveGoogleAccount, signupAccount } from '../src/feature/auth/auth.service.js';
import { loginIntentSchema, loginSchema, signupSchema } from '../src/feature/auth/auth.validation.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';

test('only the matching portal accepts each role and Other never offers signup', () => {
  assert.equal(allowsPortal(['owner'], 'owner'), true);
  assert.equal(allowsPortal(['learner'], 'learner'), true);
  for (const role of ['fleet_manager', 'accountant', 'instructor', 'receptionist']) {
    assert.equal(allowsPortal([role], 'other'), true);
    assert.equal(allowsPortal([role], 'owner'), false);
    assert.equal(allowsPortal([role], 'learner'), false);
  }
  assert.equal(allowsPortal(['learner'], 'other'), false);
  assert.equal(allowsPortal(['unknown'], 'other'), false);
  assert.equal(loginIntentSchema.safeParse({ portal: 'other', mode: 'signup' }).success, false);
  assert.equal(loginIntentSchema.safeParse({ mode: 'signin' }).success, true);
  assert.equal(loginIntentSchema.safeParse({}).success, true);
});

test('password hashing verifies matching passwords and rejects mismatches', async () => {
  const hashed = await hashPassword('StrongPass123!');
  assert.ok(hashed.startsWith('scrypt$'));
  assert.equal(await verifyPassword('StrongPass123!', hashed), true);
  assert.equal(await verifyPassword('WrongPass123!', hashed), false);
  assert.equal(await verifyPassword('StrongPass123!', 'invalid-format'), false);
});

test('signupSchema only permits learner or owner and loginSchema requires email and password', () => {
  assert.equal(signupSchema.safeParse({
    fullName: 'Asha Rao',
    email: 'Asha@Example.com',
    password: 'Password123',
    portal: 'learner',
  }).success, true);
  assert.equal(signupSchema.safeParse({
    fullName: 'Asha Rao',
    email: 'asha@example.com',
    password: 'Password123',
    portal: 'other',
  }).success, false);
  assert.equal(signupSchema.safeParse({
    fullName: 'Asha Rao',
    email: 'asha@example.com',
    password: 'short',
    portal: 'owner',
  }).success, false);
  assert.equal(loginSchema.safeParse({
    email: 'staff@example.com',
    password: 'Password123',
  }).success, true);
});

test('POST /api/v1/auth/signup rejects other portal and POST /api/v1/auth/login validates body', async () => {
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
    const signupRes = await fetch(`${baseUrl}/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Staff User',
        email: 'staff@example.com',
        password: 'Password123',
        portal: 'other',
      }),
    });
    assert.equal(signupRes.status, 422);

    const loginRes = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    assert.equal(loginRes.status, 422);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Google start and callback preserve the selected portal and handle cancelled or expired attempts', {
  skip: !isGoogleOAuthConfigured(),
}, async () => {
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const root = `http://127.0.0.1:${server.address().port}/api/v1/auth/google`;
  try {
    const start = await fetch(root + '?portal=owner&mode=signin', { redirect: 'manual' });
    assert.equal(start.status, 302);
    const provider = new URL(start.headers.get('location'));
    assert.ok(provider.searchParams.get('scope').split(' ').includes('openid'));
    const state = provider.searchParams.get('state');
    const cookie = start.headers.get('set-cookie').split(';')[0];
    const callback = root + '/callback?' + new URLSearchParams({ error: 'access_denied', state });
    const expired = await fetch(callback, { redirect: 'manual' });
    assert.equal(new URL(expired.headers.get('location')).searchParams.get('error'), 'oauth_state');
    const cancelled = await fetch(callback, { headers: { Cookie: cookie }, redirect: 'manual' });
    const result = new URL(cancelled.headers.get('location'));
    assert.equal(result.searchParams.get('error'), 'oauth_cancelled');
    assert.equal(result.searchParams.get('portal'), 'owner');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Owner Google callback uses the verified ID token when no profile endpoint supplies Workspace data', {
  skip: !isGoogleOAuthConfigured(),
}, async (context) => {
  const app = createApp();
  const strategy = passport._strategy('google');
  const owner = { id: '1', roles: ['owner'] };
  const email = 'owner@school.example';
  context.mock.method(strategy._oauth2, 'getOAuthAccessToken', (_code, _params, callback) => {
    callback(null, 'fixture-access-token', undefined, { id_token: 'fixture-id-token' });
  });
  context.mock.method(OAuth2Client.prototype, 'verifyIdToken', async (request) => {
    assert.equal(request.idToken, 'fixture-id-token');
    assert.ok(request.audience);
    return { getPayload: () => ({ sub: 'fixture-owner', email, email_verified: true, hd: 'primary.school.example' }) };
  });
  context.mock.method(authService, 'resolveGoogleUser', async (profile, intent) => {
    assert.deepEqual(intent, { portal: 'owner', mode: 'signup' });
    assert.equal(profile._json.hd, 'primary.school.example');
    assert.equal(profile.emails[0].value, email);
    return owner;
  });
  context.mock.method(authService, 'issueSessionTokens', async (user) => {
    assert.equal(user, owner);
    return { refreshToken: 'fixture-refresh-cookie' };
  });

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const root = `http://127.0.0.1:${server.address().port}/api/v1/auth/google`;
  try {
    const start = await fetch(root + '?portal=owner&mode=signup', { redirect: 'manual' });
    const target = new URL(start.headers.get('location'));
    assert.equal(target.searchParams.has('login_hint'), false);
    assert.equal(target.searchParams.has('hd'), false);
    const cookie = start.headers.get('set-cookie').split(';')[0];
    const response = await fetch(root + '/callback?' + new URLSearchParams({
      state: target.searchParams.get('state'), code: 'fixture-code',
    }), { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(new URL(response.headers.get('location')).pathname, '/auth/callback');
    assert.match(response.headers.get('set-cookie'), /fixture-refresh-cookie/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('TiDB registration allows verified owner and learner signup and provisioned staff sign-in', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back role signup fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const unique = randomUUID();
    const profile = (kind) => ({
      id: `${unique}-${kind}`, displayName: 'Registration fixture',
      emails: [{ value: `${unique}-${kind}@example.invalid`, verified: true }],
      _json: { hd: 'example.invalid' },
    });
    const ownerProfile = profile('owner');
    const ownerRole = await one(db, sql`SELECT id FROM roles WHERE code = 'owner'`);
    const ownerId = await insert(db, 'users', { email: ownerProfile.emails[0].value, full_name: 'Pending owner', is_active: true });
    await insert(db, 'user_roles', { user_id: ownerId, role_id: ownerRole.id });
    await assert.rejects(resolveGoogleAccount(db, profile('stranger'), { portal: 'owner', mode: 'signup' }), { statusCode: 403 });
    await assert.rejects(resolveGoogleAccount(db, { ...ownerProfile, _json: {} }, { portal: 'owner', mode: 'signin' }), { statusCode: 403 });
    assert.equal((await resolveGoogleAccount(db, ownerProfile, { portal: 'owner', mode: 'signin' })).id, String(ownerId));
    await assert.rejects(resolveGoogleAccount(db, ownerProfile, { portal: 'other', mode: 'signin' }), { statusCode: 403 });
    await assert.rejects(resolveGoogleAccount(db, { ...ownerProfile, emails: profile('stranger').emails }, { portal: 'owner', mode: 'signin' }), { statusCode: 403 });
    await assert.rejects(resolveGoogleAccount(db, profile('unknown'), { portal: 'learner', mode: 'signin' }), { statusCode: 403 });

    const learnerProfile = profile('learner');
    const learner = await resolveGoogleAccount(db, learnerProfile, { portal: 'learner', mode: 'signup' });
    assert.deepEqual(learner.roles, ['learner']);
    const learnerRecord = await one(db, sql`SELECT eligibility_status FROM learners WHERE user_id = ${BigInt(learner.id)}`);
    assert.equal(learnerRecord.eligibility_status, 'pending');
    const invitedProfile = profile('invited-learner');
    const invited = await insert(db, 'users', {
      email: invitedProfile.emails[0].value, full_name: 'Invited learner', is_active: true,
    });
    const learnerRole = await one(db, sql`SELECT id FROM roles WHERE code = 'learner'`);
    await insert(db, 'user_roles', { user_id: invited, role_id: learnerRole.id });
    assert.equal((await resolveGoogleAccount(db, invitedProfile, { portal: 'learner', mode: 'signin' })).id, String(invited));
    await assert.rejects(signupAccount(db, {
      portal: 'learner', email: learnerProfile.emails[0].value, fullName: 'New password', password: 'Password123!',
    }), { statusCode: 409 });
    const staffProfile = profile('staff');
    await assert.rejects(resolveGoogleAccount(db, staffProfile, { portal: 'other', mode: 'signin' }), { statusCode: 403 });
    const staffRole = await one(db, sql`SELECT id FROM roles WHERE code = 'receptionist'`);
    const staffId = await insert(db, 'users', { email: staffProfile.emails[0].value, full_name: 'Staff fixture', is_active: true });
    await insert(db, 'user_roles', { user_id: staffId, role_id: staffRole.id });
    assert.deepEqual((await resolveGoogleAccount(db, staffProfile, { portal: 'other', mode: 'signin' })).roles, ['receptionist']);

    const pwLearner = await signupAccount(db, {
      fullName: 'Password Learner',
      email: `${unique}-pw@example.invalid`,
      password: 'Password123!',
      portal: 'learner',
    });
    assert.deepEqual(pwLearner.roles, ['learner']);
    await assert.rejects(signupAccount(db, {
      fullName: 'Password Owner',
      email: `${unique}-pw-owner@example.invalid`,
      password: 'Password123!',
      portal: 'owner',
    }), { statusCode: 403 });
    const signedIn = await loginAccount(db, {
      email: `${unique}-pw@example.invalid`,
      password: 'Password123!',
    });
    assert.equal(signedIn.id, pwLearner.id);
    await assert.rejects(loginAccount(db, {
      email: `${unique}-pw@example.invalid`, password: 'Password123!', portal: 'owner',
    }), { statusCode: 403 });
    await assert.rejects(loginAccount(db, {
      email: `${unique}-pw@example.invalid`,
      password: 'WrongPassword!',
    }), { statusCode: 401 });
    throw rollback;
  }, { timeout: 60000 }), { message: rollback.message });
});

test('password sign-in sets a refresh cookie and refresh rotates the same session', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const email = `${randomUUID()}@example.invalid`;
  const password = 'AuthFixture123!';
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  const root = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const post = (path, data, cookie) => fetch(root + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(data),
  });
  try {
    assert.equal((await post('/signup', { email, password, fullName: 'Auth cookie fixture', portal: 'learner' })).status, 201);
    const rejected = await post('/login', { email, password: 'wrong', portal: 'learner' });
    assert.equal(rejected.status, 401);
    assert.equal((await rejected.json()).message, 'Invalid email or password');
    const login = await post('/login', { email, password, portal: 'learner' });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie, /\bHttpOnly\b/i);
    assert.match(cookie, /Path=\/api\/v1\/auth\b/i);
    const renewal = await post('/refresh', {}, cookie.split(';')[0]);
    assert.equal(renewal.status, 200);
    assert.notEqual(renewal.headers.get('set-cookie').split(';')[0], cookie.split(';')[0]);
    assert.equal((await renewal.json()).data.user.email, email);
  } finally {
    try {
      await prisma.$transaction(async (db) => {
        const account = await one(db, sql`SELECT id FROM users WHERE email=${email}`);
        if (!account) return;
        await db.$executeRaw(sql`UPDATE refresh_sessions SET replaced_by_token_id=NULL WHERE user_id=${account.id}`);
        await db.$executeRaw(sql`DELETE FROM refresh_sessions WHERE user_id=${account.id}`);
        await db.$executeRaw(sql`DELETE FROM learners WHERE user_id=${account.id}`);
        await db.$executeRaw(sql`DELETE FROM users WHERE id=${account.id} AND email=${email}`);
      });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

test('an empty school accepts any verified Google account for the first Owner only', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back Owner bootstrap fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    await db.$queryRaw(sql`SELECT id FROM school_settings WHERE id=1 FOR UPDATE`);
    await db.$executeRaw(sql`DELETE FROM user_roles WHERE role_id=(SELECT id FROM roles WHERE code='owner')`);
    const unique = randomUUID();
    const email = `${unique}@example.invalid`;
    const profile = { id: unique, displayName: 'Owner fixture', emails: [{ value: email, verified: true }] };
    const signUp = { portal: 'owner', mode: 'signup' };
    const signIn = { portal: 'owner', mode: 'signin' };
    await assert.rejects(resolveGoogleAccount(db, profile, signIn), { statusCode: 403 });
    await assert.rejects(resolveGoogleAccount(db, { ...profile, emails: [{ value: email, verified: false }] }, signUp), { statusCode: 403 });
    const user = await resolveGoogleAccount(db, profile, signUp);
    assert.deepEqual(user.roles, ['owner']);
    assert.equal((await resolveGoogleAccount(db, profile, signIn)).id, user.id);
    const secondEmail = `${unique}-second@example.invalid`;
    const second = { ...profile, id: secondEmail, emails: [{ value: secondEmail, verified: true }] };
    await assert.rejects(resolveGoogleAccount(db, second, signUp), { statusCode: 403 });
    throw rollback;
  }, { timeout: 60000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
