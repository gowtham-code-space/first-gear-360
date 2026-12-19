import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';
import { bookLesson, localClock } from '../scheduling/scheduling.service.js';
import { findTestEligibility } from './licensing.model.js';

export async function licenceCreate(db, actor, body, enrollmentId) {
  await lockTenant(db, actor.tenantId);
  const enrollment = await requireRow(db, 'enrollments', actor.tenantId, enrollmentId);
  const course = await requireRow(db, 'courses', actor.tenantId, enrollment.course_id);
  const tenant = await one(db, sql`SELECT is_demo FROM tenants WHERE id = ${actor.tenantId}`);
  if (!tenant?.is_demo || !course.includes_licence_service || !['active', 'completed'].includes(enrollment.status)) {
    throw ApiError.conflict('A demo enrolment including licence service is required');
  }
  const previous = await one(db, sql`SELECT id FROM licence_records WHERE tenant_id = ${actor.tenantId}
    AND enrollment_id = ${enrollmentId}`);
  if (previous) throw ApiError.conflict('This enrolment already has a licence record');
  const licenceId = await insert(db, 'licence_records', {
    tenant_id: actor.tenantId, learner_id: enrollment.learner_id, enrollment_id: enrollmentId,
    assigned_staff_id: actor.userId, ...body,
  });
  await audit(db, actor, 'licence_records', licenceId, 'create');
  return { id: licenceId };
}

export async function licenceDocuments(db, actor, body, licenceId) {
  const record = await requireRow(db, 'licence_records', actor.tenantId, licenceId, true);
  if (record.issued_on) throw ApiError.conflict('The learner licence has already been issued');
  if (body.status === 'verified') {
    const enrollment = await requireRow(db, 'enrollments', actor.tenantId, record.enrollment_id);
    if (enrollment.documents_status !== 'verified') throw ApiError.conflict('Verify enrolment documents first');
  }
  const status = { collected: 'documents_collected', verified: 'documents_verified', rejected: 'documents_pending' }[body.status];
  await update(db, 'licence_records', actor.tenantId, licenceId, { document_status: body.status, status });
  await audit(db, actor, 'licence_records', licenceId, 'update');
  return { id: licenceId, status };
}

export async function licenceIssueDemo(db, actor, body, licenceId) {
  const record = await requireRow(db, 'licence_records', actor.tenantId, licenceId, true);
  const learner = await requireRow(db, 'learners', actor.tenantId, record.learner_id);
  const settings = await one(db, sql`SELECT licence_validity_months FROM school_settings WHERE tenant_id = ${actor.tenantId}`);
  const valid = await one(db, sql`SELECT
    (${body.expires_on} > ${body.issued_on} AND ${body.expires_on}
      <= DATE_ADD(CAST(${body.issued_on} AS DATE), INTERVAL ${settings?.licence_validity_months ?? 6} MONTH)) AS expiry_valid`);
  if (record.issued_on || record.document_status !== 'verified' || learner.eligibility_status !== 'verified' ||
      body.issued_on > localClock(new Date(), actor.timezone).date || !valid.expiry_valid) {
    throw ApiError.conflict('Issue requires verified adult eligibility, verified documents and valid issue and expiry dates');
  }
  await update(db, 'licence_records', actor.tenantId, licenceId, { ...body, status: 'll_issued' });
  await audit(db, actor, 'licence_records', licenceId, 'update');
  return { id: licenceId, status: 'll_issued' };
}

export async function rtoBook(db, actor, body, licenceId) {
  await lockTenant(db, actor.tenantId);
  const record = await requireRow(db, 'licence_records', actor.tenantId, licenceId, true);
  if (!record.issued_on || !record.expires_on || ['test_passed', 'licence_completed'].includes(record.status)) {
    throw ApiError.conflict('An active learner licence is required');
  }
  const day = localClock(body.starts_at, actor.timezone).date;
  const eligible = await findTestEligibility(db, actor.tenantId, licenceId, day);
  if (!eligible?.allowed) throw ApiError.conflict('Test date must fall between eligibility and expiry');
  const existing = await one(db, sql`SELECT id, lesson_id, attempt_number FROM rto_tests WHERE tenant_id = ${actor.tenantId}
    AND licence_record_id = ${licenceId} AND result = 'scheduled'`);
  let previous = null;
  if (existing) {
    const old = await requireRow(db, 'lessons', actor.tenantId, existing.lesson_id);
    if (!['scheduled', 'needs_reschedule'].includes(old.status) || old.starts_at <= new Date() && old.status !== 'needs_reschedule') {
      throw ApiError.conflict('Record the prior test outcome before scheduling another slot');
    }
    previous = old.id;
  }
  const { id: lessonId } = await bookLesson(db, actor, {
    ...body, enrollment_id: record.enrollment_id, lesson_type: 'rto',
  }, previous);
  let testId;
  if (existing) {
    await update(db, 'lessons', actor.tenantId, previous, { status: 'rescheduled' });
    await update(db, 'rto_tests', actor.tenantId, existing.id, { lesson_id: lessonId, scheduled_at: body.starts_at });
    await db.$executeRaw(sql`UPDATE breakdown_affected_lessons SET replacement_vehicle_id = ${body.vehicle_id},
      replacement_lesson_id = ${lessonId}, resolution_status = 'rescheduled', resolved_at = UTC_TIMESTAMP(3)
      WHERE tenant_id = ${actor.tenantId} AND lesson_id = ${previous} AND resolution_status = 'needs_reschedule'`);
    testId = existing.id;
  } else {
    const next = await one(db, sql`SELECT COALESCE(MAX(attempt_number),0)+1 AS number FROM rto_tests
      WHERE tenant_id = ${actor.tenantId} AND licence_record_id = ${licenceId}`);
    testId = await insert(db, 'rto_tests', {
      tenant_id: actor.tenantId, licence_record_id: licenceId, lesson_id: lessonId, attempt_number: Number(next.number),
      scheduled_at: body.starts_at, result: 'scheduled',
    });
  }
  await update(db, 'licence_records', actor.tenantId, licenceId, { status: 'rto_scheduled' });
  await audit(db, actor, 'rto_tests', testId, existing ? 'update' : 'create');
  return { id: testId, lesson_id: lessonId };
}

export async function rtoResult(db, actor, body, testId) {
  await lockTenant(db, actor.tenantId);
  const test = await requireRow(db, 'rto_tests', actor.tenantId, testId);
  const lesson = await requireRow(db, 'lessons', actor.tenantId, test.lesson_id);
  const now = new Date();
  const cancelled = body.result === 'cancelled';
  if (test.result !== 'scheduled' || (!cancelled && (test.scheduled_at > now || lesson.status === 'needs_reschedule'))) {
    throw ApiError.conflict('A scheduled test is required and results follow the test date');
  }
  await update(db, 'rto_tests', actor.tenantId, testId, { ...body, result_recorded_at: now });
  const status = body.result === 'passed' ? 'test_passed' : body.result === 'failed' ? 'test_failed' : 'retest_pending';
  await update(db, 'licence_records', actor.tenantId, test.licence_record_id, { status });
  await update(db, 'lessons', actor.tenantId, lesson.id, cancelled
    ? { status: 'cancelled', cancelled_at: now, cancelled_by: actor.userId, cancellation_source: 'school' }
    : { status: body.result === 'no_show' ? 'no_show' : 'completed' });
  await audit(db, actor, 'rto_tests', testId, 'update');
  return { id: testId, status };
}

export async function licenceComplete(db, actor, _body, licenceId) {
  const record = await requireRow(db, 'licence_records', actor.tenantId, licenceId, true);
  if (record.status !== 'test_passed') throw ApiError.conflict('A passed RTO test is required');
  await update(db, 'licence_records', actor.tenantId, licenceId, {
    status: 'licence_completed', licence_completed_on: localClock(new Date(), actor.timezone).date,
  });
  await audit(db, actor, 'licence_records', licenceId, 'update');
  return { id: licenceId, status: 'licence_completed' };
}
