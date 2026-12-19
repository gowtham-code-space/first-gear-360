import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql, transaction } from '../src/db/repository.js';
import { invoiceCreate, invoicePayment, invoiceStatus } from '../src/feature/finance/finance.service.js';
import { invoiceCreateBody, invoicePaymentBody, invoiceStatusBody } from '../src/feature/finance/finance.validation.js';
import { checkDatabaseHealth } from '../src/feature/health/health.model.js';
import { findCreditBalance } from '../src/feature/scheduling/scheduling.model.js';
import { bookLesson, bookRequestedLesson, lessonStatus, localClock } from '../src/feature/scheduling/scheduling.service.js';

test('school API requires a signed access token', async () => {
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
    for (const route of ['/learners', '/lessons', '/invoices', '/reports/overview']) {
      const response = await fetch(baseUrl + route);
      assert.equal(response.status, 401, route);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('local slot calculations use the tenant date and ISO weekday', () => {
  assert.deepEqual(localClock(new Date('2026-12-19T20:00:00Z'), 'Asia/Kolkata'), {
    date: '2026-12-20', time: '01:30:00', weekday: 7,
  });
});

test('configured TiDB serves school data and rejects overlapping trial bookings', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back integration fixtures');
  assert.equal((await checkDatabaseHealth()).status, 'up');
  await assert.rejects(transaction(async (db) => {
      const tenant = await one(db, sql`SELECT id, timezone FROM tenants WHERE slug = 'firstgear-demo' AND is_demo = TRUE`);
      assert.ok(tenant, 'demo tenant exists');
      const course = await one(db, sql`SELECT id FROM courses WHERE tenant_id = ${tenant.id} AND code = 'CAR_LEARNER'`);
      const instructor = await one(db, sql`SELECT id FROM instructors WHERE tenant_id = ${tenant.id} AND employee_code = 'INS-01'`);
      const vehicle = await one(db, sql`SELECT id FROM vehicles WHERE tenant_id = ${tenant.id} AND vehicle_code = 'CAR-01'`);
      await one(db, sql`SELECT COUNT(*) AS total FROM v_invoice_balances WHERE tenant_id = ${tenant.id}`);
      const unique = randomUUID();
      const userId = await insert(db, 'users', { tenant_id: tenant.id, full_name: 'Rollback fixture',
        email: `${unique}@example.invalid`, is_active: true });
      const enquiryId = await insert(db, 'enquiries', {
        tenant_id: tenant.id, full_name: 'Rollback fixture', phone: '0000000000', source: 'phone', interested_course_id: course.id,
      });
      const startsAt = new Date();
      startsAt.setUTCDate(startsAt.getUTCDate() + 30);
      startsAt.setUTCHours(4, 30, 0, 0);
      const actor = { tenantId: tenant.id, userId, timezone: tenant.timezone };
      const booking = {
        lesson_type: 'trial', enquiry_id: String(enquiryId), instructor_id: String(instructor.id),
        vehicle_id: String(vehicle.id), starts_at: startsAt,
      };
      assert.ok((await bookLesson(db, actor, booking)).id);
      await assert.rejects(bookLesson(db, actor, booking), { statusCode: 409 });
      throw rollback;
  }), { message: rollback.message });
});

test('configured TiDB records split payments and rejects an invoice overpayment', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back finance fixtures');
  await assert.rejects(transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id, timezone FROM tenants WHERE slug = 'firstgear-demo' AND is_demo = TRUE`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      tenant_id: tenant.id, full_name: 'Finance rollback fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      tenant_id: tenant.id, learner_code: unique, full_name: 'Finance rollback fixture',
    });
    const actor = { tenantId: tenant.id, userId, timezone: tenant.timezone };
    const { id: invoiceId } = await invoiceCreate(db, actor, invoiceCreateBody.parse({
      learner_id: String(learnerId), invoice_number: unique, invoice_type: 'other',
      issued_on: '2026-12-01', lines: [{ description: 'Demo line', charge_type: 'other', unit_price: '100.00', tax_rate: '0' }],
    }));
    await invoiceStatus(db, actor, invoiceStatusBody.parse({ status: 'issued' }), invoiceId);
    const first = await invoicePayment(db, actor, invoicePaymentBody.parse({ amount: '40.00', payment_method: 'cash' }), invoiceId);
    assert.equal(first.outstanding_amount, '60.00');
    await assert.rejects(invoicePayment(db, actor, invoicePaymentBody.parse({
      amount: '60.01', payment_method: 'upi',
    }), invoiceId), { statusCode: 409 });
    const second = await invoicePayment(db, actor, invoicePaymentBody.parse({ amount: '60.00', payment_method: 'upi' }), invoiceId);
    assert.equal(second.outstanding_amount, '0.00');
    throw rollback;
  }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());

test('learner booking and credits require ownership and cancellation uses the learner policy', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back self-service fixtures');
  await assert.rejects(transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id, timezone FROM tenants WHERE slug = 'firstgear-demo'`);
    const course = await one(db, sql`SELECT id FROM courses WHERE tenant_id = ${tenant.id} AND code = 'CAR_LEARNER'`);
    const instructor = await one(db, sql`SELECT id FROM instructors WHERE tenant_id = ${tenant.id} AND employee_code = 'INS-01'`);
    const vehicle = await one(db, sql`SELECT id FROM vehicles WHERE tenant_id = ${tenant.id} AND vehicle_code = 'CAR-01'`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      tenant_id: tenant.id, full_name: 'Self-service fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      tenant_id: tenant.id, user_id: userId, learner_code: unique, full_name: 'Self-service fixture',
    });
    const enrollmentId = await insert(db, 'enrollments', {
      tenant_id: tenant.id, learner_id: learnerId, course_id: course.id, enrollment_code: unique,
      agreed_price: '100.00', included_lessons: 1, lesson_duration_minutes: 45, status: 'active',
      documents_status: 'verified', signed_at: new Date(),
    });
    await insert(db, 'lesson_credit_entries', {
      tenant_id: tenant.id, enrollment_id: enrollmentId, entry_type: 'grant', credit_delta: 1, idempotency_key: unique,
    });
    const actor = { tenantId: tenant.id, userId, timezone: tenant.timezone, permissions: new Set(['learning.read_own']) };
    const other = { ...actor, userId: 0n };
    const startsAt = new Date();
    startsAt.setUTCDate(startsAt.getUTCDate() + 30);
    startsAt.setUTCHours(4, 30, 0, 0);
    const request = {
      lesson_type: 'practical', enrollment_id: String(enrollmentId), instructor_id: String(instructor.id),
      vehicle_id: String(vehicle.id), starts_at: startsAt,
    };
    assert.equal(await findCreditBalance(db, other, enrollmentId), undefined);
    await assert.rejects(bookRequestedLesson(db, other, request), { statusCode: 404 });
    const lesson = await bookRequestedLesson(db, actor, request);
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 0);
    await assert.rejects(lessonStatus(db, other, { action: 'cancel' }, lesson.id), { statusCode: 404 });
    assert.equal((await lessonStatus(db, actor, { action: 'cancel', source: 'school' }, lesson.id)).status, 'cancelled');
    const row = await one(db, sql`SELECT cancellation_source FROM lessons WHERE tenant_id = ${tenant.id} AND id = ${lesson.id}`);
    assert.equal(row.cancellation_source, 'learner');
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 1);
    throw rollback;
  }), { message: rollback.message });
});
