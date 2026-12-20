import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql } from '../src/db/repository.js';
import { enrollmentActivate, enrollmentCreate, documentReview, learnerEligibility } from '../src/feature/admissions/admissions.service.js';
import { membershipCreate, membershipUpdate, notificationPreference } from '../src/feature/administration/administration.service.js';
import { uploadLearnerFile, uploadVehicleFile } from '../src/feature/documents/documents.service.js';
import { expenseRecord, invoiceCreate, invoicePayment, invoiceStatus, payrollCreate, payrollSettle } from '../src/feature/finance/finance.service.js';
import { licenceCreate, licenceDocuments, licenceIssueDemo, rtoBook, rtoResult } from '../src/feature/licensing/licensing.service.js';
import { ownerVehicles } from '../src/feature/owner/owner.model.js';
import { getOwnerInstructors } from '../src/feature/owner/owner.service.js';
import { getDashboardOverview } from '../src/feature/reporting/reporting.service.js';
import { getLearnerSlots, localClock } from '../src/feature/scheduling/scheduling.service.js';
import { listRecords } from '../src/shared/school/school.service.js';
import { signAccessToken } from '../src/utils/jwt.js';

test('Owner pages read live records and course changes persist through the API', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const owner = await one(prisma, sql`SELECT u.id FROM users u
    JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE u.is_active=TRUE AND r.code='owner' LIMIT 1`);
  const learner = await one(prisma, sql`SELECT u.id FROM users u
    JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE u.is_active=TRUE AND r.code='learner'
      AND NOT EXISTS (SELECT 1 FROM user_roles paired JOIN roles rr ON rr.id=paired.role_id
        WHERE paired.user_id=u.id AND rr.code='owner') LIMIT 1`);
  assert.ok(owner && learner, 'active owner and learner accounts are required');
  const server = await new Promise((resolve) => {
    const app = createApp().listen(0, '127.0.0.1', () => resolve(app));
  });
  const root = `http://127.0.0.1:${server.address().port}/api/v1`;
  const token = signAccessToken({ id: String(owner.id), role: 'ADMIN' });
  const unique = randomUUID();
  async function send(path, { status = 200, method = 'GET', body, accessToken = token } = {}) {
    const response = await fetch(root + path, {
      method, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${result.message}`);
    return result.data;
  }
  try {
    const pages = ['/dashboard/overview', '/learners', '/courses', '/enrollments', '/instructors',
      '/owner/instructors', '/owner/vehicles', '/licences', '/rto-tests', '/vehicles', '/invoices', '/payments', '/expenses', '/payroll',
      '/notifications', '/feedback', '/settings', '/users', '/reports/activity',
      '/operating-hours', '/user-roles', '/roles', '/learner-documents', '/vehicle-documents',
      '/invoice-lines', '/invoice-installments', '/instructor-shifts', '/instructor-leaves',
      '/instructor-attendance', '/course-components', '/notification-preferences'];
    for (const route of pages) assert.ok(await send(route), route);
    await send('/owner/search?q=car', {
      status: 403, accessToken: signAccessToken({ id: String(learner.id), role: 'learner' }),
    });
    await send('/owner/search?q=x', { status: 422 });

    const { id } = await send('/courses', { method: 'POST', status: 201, body: {
      code: unique, name: 'Owner integration fixture', vehicle_type: 'car', pricing_model: 'package',
      base_price: '650.00', included_lessons: 2, lesson_duration_minutes: 30,
    } });
    await send(`/courses/${id}`, { method: 'PATCH', body: { name: 'Updated Owner integration fixture' } });
    const stored = await one(prisma, sql`SELECT id,name,included_lessons FROM courses WHERE code=${unique}`);
    assert.equal(stored.name, 'Updated Owner integration fixture');
    assert.equal(Number(stored.included_lessons), 2);
    assert.deepEqual((await send('/owner/search?q=' + unique)).filter((row) => row.module === 'Courses'),
      [{ id, module: 'Courses', label: stored.name }]);
  } finally {
    try {
      await prisma.$transaction(async (db) => {
        const row = await one(db, sql`SELECT id FROM courses WHERE code=${unique}`);
        if (!row) return;
        await db.$executeRaw(sql`DELETE FROM audit_logs WHERE entity_type='courses' AND entity_id=${row.id} AND user_id=${owner.id}`);
        await db.$executeRaw(sql`DELETE FROM courses WHERE id=${row.id} AND code=${unique}`);
      });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

test('Owner workflow services save enrolments, licences, finance, documents, and staff in TiDB', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back Owner workflow fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const user = await one(db, sql`SELECT u.id FROM users u
      JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
      WHERE u.is_active=TRUE AND r.code='owner' LIMIT 1`);
    const { timezone } = await one(db, sql`SELECT timezone FROM school_settings WHERE id=1 AND is_demo=TRUE`);
    const actor = { userId: user.id, timezone, permissions: new Set(['school.manage', 'admissions.manage', 'fleet.manage']) };
    const course = await one(db, sql`SELECT id FROM courses WHERE code='CAR_LICENCE' AND includes_licence_service=TRUE`);
    const instructor = await one(db, sql`SELECT id FROM instructors WHERE employee_code='INS-01' AND status='active'`);
    const unique = randomUUID();
    const learnerUser = await insert(db, 'users', { email: `${unique}@example.invalid`, full_name: 'Owner workflow fixture' });
    const learner = await insert(db, 'learners', {
      user_id: learnerUser, learner_code: unique, full_name: 'Owner workflow fixture', dob: new Date('1990-01-01T00:00:00Z'),
    });
    const { id: enrollment } = await enrollmentCreate(db, actor, {
      learner_id: String(learner), course_id: String(course.id), enrollment_code: unique,
    });
    await assert.rejects(enrollmentActivate(db, actor, {}, enrollment), { statusCode: 409 });
    await learnerEligibility(db, actor, {}, learner);
    const pdf = Buffer.from('%PDF-1.4\nOwner rollback fixture');
    for (const kind of ['identity', 'address', 'photo', 'signature']) {
      const { id } = await uploadLearnerFile(db, actor, enrollment, { document_type: kind, file_name: `${kind}.pdf` }, 'application/pdf', pdf);
      await documentReview(db, actor, { status: 'verified' }, id);
    }
    assert.equal((await enrollmentActivate(db, actor, {}, enrollment)).status, 'active');

    const { id: licence } = await licenceCreate(db, actor, { application_reference: unique }, enrollment);
    await licenceDocuments(db, actor, { status: 'verified' }, licence);
    const dateAt = (days) => localClock(new Date(Date.now() + days * 86400000), timezone).date;
    await licenceIssueDemo(db, actor, {
      learner_licence_reference: unique, issued_on: dateAt(-40), expires_on: dateAt(40),
    }, licence);
    const member = { userId: learnerUser, timezone, permissions: new Set(['learning.read_own']) };
    let slot;
    for (let day = 1; !slot && day <= 7; day += 1) {
      [slot] = await getLearnerSlots(member, { date: dateAt(day), enrollment_id: String(enrollment), instructor_id: String(instructor.id) }, db);
    }
    assert.ok(slot?.vehicle_id, 'available vehicle and instructor');
    const { id: test } = await rtoBook(db, actor, {
      instructor_id: String(instructor.id), vehicle_id: String(slot.vehicle_id),
      starts_at: slot.starts_at, ends_at: new Date(slot.starts_at.getTime() + 30 * 60000),
    }, licence);
    assert.equal((await rtoResult(db, actor, { result: 'cancelled' }, test)).status, 'retest_pending');
    const { id: document } = await uploadVehicleFile(db, actor, slot.vehicle_id, {
      document_type: 'insurance', file_name: 'demo-vehicle.pdf',
    }, 'application/pdf', pdf);
    const stored = await one(db, sql`SELECT file_name FROM document_files WHERE vehicle_document_id=${document}`);
    assert.equal(stored.file_name, 'demo-vehicle.pdf');

    const { id: invoice } = await invoiceCreate(db, actor, {
      learner_id: String(learner), enrollment_id: String(enrollment), invoice_number: unique,
      invoice_type: 'other', issued_on: dateAt(0),
      lines: [{ description: 'Owner demo line', charge_type: 'other', quantity: 1, unit_price: '50.00', tax_rate: '0' }],
      installments: [{ due_on: dateAt(1), amount: '50.00' }],
    });
    await invoiceStatus(db, actor, { status: 'issued' }, invoice);
    assert.equal((await invoicePayment(db, actor, { amount: '50.00', payment_method: 'cash' }, invoice)).outstanding_amount, '0.00');
    assert.ok((await expenseRecord(db, actor, {
      category: 'office', description: 'Owner demo expense', amount: '50.00', expense_date: dateAt(0),
    })).id);
    const { id: payroll } = await payrollCreate(db, actor, {
      instructor_id: String(instructor.id), period_start: dateAt(90), period_end: dateAt(90), additional_payment: '50.00',
    });
    assert.equal((await payrollSettle(db, actor, {}, payroll)).status, 'paid');
    const { id: staff } = await membershipCreate(db, actor, {
      full_name: 'Owner staff fixture', email: `${unique}-staff@example.invalid`, is_active: true, roles: ['instructor'],
    });
    assert.equal((await membershipUpdate(db, actor, { roles: ['accountant'], is_active: false }, staff)).is_active, false);
    assert.equal((await notificationPreference(db, actor, { category: 'lesson_reminder', channel: 'in_app', enabled: true })).enabled, true);
    throw rollback;
  }, { isolationLevel: 'ReadCommitted', timeout: 150000 }), { message: rollback.message });
});

test('Owner roster follows staff roles and fleet alerts require incident records', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back roster and fleet fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const user = await one(db, sql`SELECT u.id FROM users u
      JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
      WHERE u.is_active = TRUE AND r.code = 'owner' LIMIT 1`);
    const { timezone } = await one(db, sql`SELECT timezone FROM school_settings WHERE id = 1`);
    const actor = { userId: user.id, timezone, roles: new Set(['owner']),
      permissions: new Set(['school.manage', 'fleet.manage', 'calendar.manage']) };
    const unique = randomUUID();
    const email = `${unique}@example.invalid`;
    const { id: staffId } = await membershipCreate(db, actor, {
      full_name: 'New staff account', email, is_active: true, roles: ['instructor'],
    });
    const profile = { full_name: 'Old profile name', employee_code: unique };
    const getRoster = async () => (await getOwnerInstructors(actor, { q: unique, limit: 10 }, db)).items;
    await insert(db, 'instructors', { ...profile, full_name: unique });
    const roster = await getRoster();
    assert.equal(roster.length, 1);
    const [entry] = roster;
    assert.equal(String(entry.id), String(staffId));
    assert.equal(entry.full_name, 'New staff account');
    assert.equal(entry.profile_id, undefined);
    const profileId = await insert(db, 'instructors', { ...profile, employee_code: unique.slice(0, 30), user_id: staffId });
    assert.equal(String((await getRoster())[0].profile_id), String(profileId));
    assert.equal((await getRoster())[0].full_name, 'New staff account');
    await membershipUpdate(db, actor, { roles: ['accountant'], is_active: true }, staffId);
    assert.deepEqual(await getRoster(), []);

    const vehicleId = await insert(db, 'vehicles', {
      vehicle_code: unique, name: unique, registration_number: unique, vehicle_type: 'car', status: 'breakdown',
      service_due_date: new Date('2000-01-01T00:00:00Z'),
    });
    const vehicles = async () => (await listRecords(ownerVehicles, actor, { q: unique, limit: 10 }, db)).items;
    const hasAlert = async () => (await getDashboardOverview(actor, db)).fleet_attention
      .some((row) => String(row.id) === String(vehicleId));
    assert.equal((await vehicles())[0].recorded_status, 'unavailable');
    assert.equal(await hasAlert(), false);
    await insert(db, 'breakdowns', {
      vehicle_id: vehicleId, issue_description: 'Fleet regression fixture', severity: 'high', reported_at: new Date(),
    });
    assert.equal((await vehicles())[0].recorded_status, 'breakdown');
    assert.equal(await hasAlert(), true);
    throw rollback;
  }, { isolationLevel: 'ReadCommitted', timeout: 90000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
