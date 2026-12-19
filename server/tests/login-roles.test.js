import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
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

test('TiDB registration allows verified owner and learner signup and provisioned staff sign-in', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back role signup fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const unique = randomUUID();
    const profile = (kind) => ({
      id: `${unique}-${kind}`, displayName: 'Registration fixture',
      emails: [{ value: `${unique}-${kind}@example.invalid`, verified: true }],
    });
    const ownerProfile = profile('owner');
    const ownerRole = await one(db, sql`SELECT id FROM roles WHERE code = 'owner'`);
    const ownerId = await insert(db, 'users', { email: ownerProfile.emails[0].value, full_name: 'Pending owner', is_active: true });
    await insert(db, 'user_roles', { user_id: ownerId, role_id: ownerRole.id });
    await assert.rejects(resolveGoogleAccount(db, profile('stranger'), { portal: 'owner', mode: 'signup' }), { statusCode: 403 });
    await assert.rejects(resolveGoogleAccount(db, ownerProfile, { portal: 'owner', mode: 'signin' }), { statusCode: 403 });
    assert.deepEqual((await resolveGoogleAccount(db, ownerProfile, { portal: 'owner', mode: 'signup' })).roles, ['owner']);
    await assert.rejects(resolveGoogleAccount(db, ownerProfile, { portal: 'other', mode: 'signin' }), { statusCode: 403 });

    const learnerProfile = profile('learner');
    const learner = await resolveGoogleAccount(db, learnerProfile, { portal: 'learner', mode: 'signup' });
    assert.deepEqual(learner.roles, ['learner']);
    const learnerRecord = await one(db, sql`SELECT eligibility_status FROM learners WHERE user_id = ${BigInt(learner.id)}`);
    assert.equal(learnerRecord.eligibility_status, 'pending');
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
    const pwOwner = await signupAccount(db, {
      fullName: 'Password Owner',
      email: `${unique}-pw-owner@example.invalid`,
      password: 'Password123!',
      portal: 'owner',
    });
    assert.deepEqual(pwOwner.roles, ['owner']);
    const signedIn = await loginAccount(db, {
      email: `${unique}-pw@example.invalid`,
      password: 'Password123!',
    });
    assert.equal(signedIn.id, pwLearner.id);
    await assert.rejects(loginAccount(db, {
      email: `${unique}-pw@example.invalid`,
      password: 'WrongPassword!',
    }), { statusCode: 401 });
    throw rollback;
  }, { timeout: 60000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
