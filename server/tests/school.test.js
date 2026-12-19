import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql, transaction } from '../src/db/repository.js';
import { coursesResource } from '../src/feature/admissions/admissions.model.js';
import { invoiceCreate, invoicePayment, invoiceStatus } from '../src/feature/finance/finance.service.js';
import { invoiceCreateBody, invoicePaymentBody, invoiceStatusBody } from '../src/feature/finance/finance.validation.js';
import { checkDatabaseHealth } from '../src/feature/health/health.model.js';
import { requestExtraLesson, searchLearnerRecords } from '../src/feature/learner/learner.service.js';
import { findCreditBalance } from '../src/feature/scheduling/scheduling.model.js';
import { bookLesson, bookRequestedLesson, getLearnerSlots, lessonReschedule, lessonStatus, localClock } from '../src/feature/scheduling/scheduling.service.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { listRecords } from '../src/shared/school/school.service.js';

test('school API requires a signed access token', async () => {
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
    for (const route of ['/learners', '/lessons', '/invoices', '/reports/overview', '/learner/search?q=car', '/learner/policy']) {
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

test('authenticated learner portal reads its routes from TiDB', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const user = await one(prisma, sql`SELECT u.id FROM users u
    JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
    JOIN learners l ON l.user_id = u.id
    WHERE u.is_active = TRUE AND l.status = 'active' AND r.code = 'learner' LIMIT 1`);
  assert.ok(user, 'active learner account exists');
  const token = signAccessToken({ id: String(user.id), role: 'learner' });
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
    const routes = [
      '/auth/membership', '/learner/policy', '/dashboard/overview', '/learners', '/learner/courses', '/enrollments',
      '/learner-documents', '/lessons', '/lesson-resources', '/assessments', '/skill-ratings', '/skills',
      '/learner/practice-tests', '/practice-attempts', '/licences', '/rto-tests', '/invoices', '/invoice-lines',
      '/invoice-installments', '/payments', '/feedback', '/notifications', '/learner/search?q=car',
    ];
    const headers = { Authorization: `Bearer ${token}` };
    for (const route of routes) {
      const response = await fetch(baseUrl + route, { headers });
      assert.equal(response.status, 200, route);
      assert.ok((await response.json()).data, route);
    }
    const invalidSearch = await fetch(baseUrl + '/learner/search?q=c', { headers });
    assert.equal(invalidSearch.status, 422);
    const invalidSlots = await fetch(baseUrl + '/lesson-slots', { headers });
    assert.equal(invalidSlots.status, 422, 'the running router validates slot queries');
    const unknownEnrollment = await fetch(
      baseUrl + '/lesson-slots?enrollment_id=9223372036854775807&instructor_id=1&date=2026-12-20',
      { headers },
    );
    assert.equal(unknownEnrollment.status, 404);
    assert.equal((await unknownEnrollment.json()).message, 'Enrolment not found');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('configured TiDB serves school data and rejects overlapping trial bookings', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back integration fixtures');
  assert.equal((await checkDatabaseHealth()).status, 'up');
  await assert.rejects(transaction(async (db) => {
      const tenant = await one(db, sql`SELECT id, timezone FROM school_settings WHERE id = 1`);
      assert.ok(tenant, 'demo tenant exists');
      const course = await one(db, sql`SELECT id FROM courses WHERE code = 'CAR_LEARNER'`);
      const instructor = await one(db, sql`SELECT id FROM instructors WHERE employee_code = 'INS-01'`);
      const vehicle = await one(db, sql`SELECT id FROM vehicles WHERE vehicle_code = 'CAR-01'`);
      await one(db, sql`SELECT COUNT(*) AS total FROM v_invoice_balances `);
      const unique = randomUUID();
      const userId = await insert(db, 'users', { full_name: 'Rollback fixture',
        email: `${unique}@example.invalid`, is_active: true });
      const enquiryId = await insert(db, 'enquiries', {
        full_name: 'Rollback fixture', phone: '0000000000', source: 'phone', interested_course_id: course.id,
      });
      const startsAt = new Date();
      startsAt.setUTCDate(startsAt.getUTCDate() + 30);
      startsAt.setUTCHours(4, 30, 0, 0);
      const actor = { userId, timezone: tenant.timezone };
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
    const tenant = await one(db, sql`SELECT id, timezone FROM school_settings WHERE id = 1`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      full_name: 'Finance rollback fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      learner_code: unique, full_name: 'Finance rollback fixture',
    });
    const actor = { userId, timezone: tenant.timezone };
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

test('learner search, rescheduling and extra-lesson credits are scoped to the learner', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back self-service fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id, timezone FROM school_settings WHERE id = 1`);
    const course = await one(db, sql`SELECT id FROM courses WHERE code = 'CAR_LEARNER'`);
    const instructor = await one(db, sql`SELECT id FROM instructors WHERE employee_code = 'INS-01'`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      full_name: 'Self-service fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      user_id: userId, learner_code: unique, full_name: 'Self-service fixture',
    });
    const enrollmentId = await insert(db, 'enrollments', {
      learner_id: learnerId, course_id: course.id, enrollment_code: unique,
      agreed_price: '100.00', included_lessons: 1, lesson_duration_minutes: 45, status: 'active',
      documents_status: 'verified', signed_at: new Date(),
    });
    await insert(db, 'lesson_credit_entries', {
      enrollment_id: enrollmentId, entry_type: 'grant', credit_delta: 1, idempotency_key: unique,
    });
    const actor = { userId, timezone: tenant.timezone, permissions: new Set(['learning.read_own']) };
    const other = { ...actor, userId: 0n };
    const search = (member) => searchLearnerRecords(member, unique, db);
    assert.deepEqual(await search(actor), [{ id: enrollmentId, label: unique, module: 'Enrollments' }]);
    assert.deepEqual(await search(other), []);
    const myCourses = await listRecords(coursesResource, actor, { limit: 25 }, db);
    const otherCourses = await listRecords(coursesResource, other, { limit: 25 }, db);
    assert.deepEqual(myCourses.items.map((item) => item.id), [course.id]);
    assert.deepEqual(otherCourses.items, []);
    assert.deepEqual((await searchLearnerRecords(actor, 'Car', db)).filter((item) => item.module === 'Courses')
      .map((item) => item.id), [course.id]);
    const startsAt = new Date();
    startsAt.setUTCDate(startsAt.getUTCDate() + 30);
    startsAt.setUTCHours(4, 30, 0, 0);
    const request = {
      lesson_type: 'practical', enrollment_id: String(enrollmentId), instructor_id: String(instructor.id),
      starts_at: startsAt,
    };
    const slotQuery = { date: localClock(startsAt, actor.timezone).date, enrollment_id: request.enrollment_id,
      instructor_id: request.instructor_id };
    const slots = await getLearnerSlots(actor, slotQuery, db);
    const first = slots.find((slot) => slot.starts_at.getTime() === startsAt.getTime());
    assert.ok(first?.vehicle_id, 'slot offers a compatible vehicle');
    request.vehicle_id = String(first.vehicle_id);
    await assert.rejects(getLearnerSlots(other, slotQuery, db), { statusCode: 404 });
    assert.equal(await findCreditBalance(db, other, enrollmentId), undefined);
    await assert.rejects(bookRequestedLesson(db, other, request), { statusCode: 404 });
    const lesson = await bookRequestedLesson(db, actor, request);
    assert.equal(lesson.status, 'scheduled');
    assert.deepEqual(await getLearnerSlots(actor, slotQuery, db), []);
    assert.ok((await getLearnerSlots(actor, { ...slotQuery, lesson_id: String(lesson.id) }, db)).length > 0);
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 0);
    const change = { ...request, starts_at: new Date(startsAt.getTime() + 3600000) };
    await assert.rejects(lessonReschedule(db, other, change, lesson.id), { statusCode: 404 });
    const replacement = await lessonReschedule(db, actor, change, lesson.id);
    assert.notEqual(replacement.id, lesson.id);
    assert.equal((await one(db, sql`SELECT status FROM lessons WHERE id = ${lesson.id}`)).status, 'rescheduled');
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 0);
    await assert.rejects(lessonStatus(db, other, { action: 'cancel' }, replacement.id), { statusCode: 404 });
    assert.equal((await lessonStatus(db, actor, { action: 'cancel', source: 'school' }, replacement.id)).status, 'cancelled');
    const row = await one(db, sql`SELECT cancellation_source FROM lessons WHERE id = ${replacement.id}`);
    assert.equal(row.cancellation_source, 'learner');
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 1);
    await assert.rejects(requestExtraLesson(db, other, {}, enrollmentId), { statusCode: 404 });
    const extra = await requestExtraLesson(db, actor, {}, enrollmentId);
    assert.equal(extra.status, 'issued');
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 1);
    await invoicePayment(db, actor, invoicePaymentBody.parse({ amount: extra.total, payment_method: 'cash' }), extra.id);
    assert.equal(Number((await findCreditBalance(db, actor, enrollmentId)).available_credits), 2);
    throw rollback;
  }, { isolationLevel: 'ReadCommitted', timeout: 90000 }), { message: rollback.message });
});
