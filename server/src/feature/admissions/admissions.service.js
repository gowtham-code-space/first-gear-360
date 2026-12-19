import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';
import { listVerifiedEnrollmentDocuments } from './admissions.model.js';

export async function operatingHours(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  await db.$executeRaw(sql`INSERT INTO operating_hours (tenant_id, weekday, opens_at, closes_at, is_closed)
    VALUES (${actor.tenantId}, ${body.weekday}, ${body.opens_at}, ${body.closes_at}, ${body.is_closed})
    ON DUPLICATE KEY UPDATE opens_at = VALUES(opens_at), closes_at = VALUES(closes_at), is_closed = VALUES(is_closed)`);
  return { weekday: body.weekday };
}

export async function enquiryNote(db, actor, body, enquiryId) {
  await requireRow(db, 'enquiries', actor.tenantId, enquiryId);
  return { id: await insert(db, 'enquiry_notes', {
    tenant_id: actor.tenantId, enquiry_id: enquiryId, author_user_id: actor.userId, note: body.note,
  }) };
}

export async function learnerEligibility(db, actor, _body, learnerId) {
  const row = await one(db, sql`SELECT status, TIMESTAMPDIFF(YEAR, dob, UTC_DATE()) AS years FROM learners
    WHERE tenant_id = ${actor.tenantId} AND id = ${learnerId} FOR UPDATE`);
  if (!row) throw ApiError.notFound('Learner not found');
  if (row.status !== 'active' || Number(row.years) < 18) throw ApiError.conflict('An active adult learner is required');
  await update(db, 'learners', actor.tenantId, learnerId, {
    eligibility_status: 'verified', eligibility_verified_by: actor.userId, eligibility_verified_at: new Date(),
  });
  await audit(db, actor, 'learners', learnerId, 'update');
  return { id: learnerId, status: 'verified' };
}

export async function enrollmentCreate(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  const learner = await requireRow(db, 'learners', actor.tenantId, BigInt(body.learner_id));
  const course = await requireRow(db, 'courses', actor.tenantId, BigInt(body.course_id));
  if (!course.is_active || learner.status !== 'active') throw ApiError.conflict('Course and learner must be active');
  if (body.enquiry_id) {
    const enquiry = await requireRow(db, 'enquiries', actor.tenantId, BigInt(body.enquiry_id), true);
    if (enquiry.status === 'enrolled' || (enquiry.learner_id && String(enquiry.learner_id) !== body.learner_id)) {
      throw ApiError.conflict('Enquiry is already linked to a different enrolment or learner');
    }
    await update(db, 'enquiries', actor.tenantId, enquiry.id, { learner_id: body.learner_id, status: 'enrolled' });
  }
  const enrollmentId = await insert(db, 'enrollments', {
    tenant_id: actor.tenantId, ...body, agreed_price: course.base_price.toString(),
    included_lessons: course.included_lessons, lesson_duration_minutes: course.lesson_duration_minutes,
    preferred_time: learner.preferred_time, preferred_instructor_id: learner.preferred_instructor_id,
    prefers_woman_instructor: Boolean(learner.prefers_woman_instructor), pickup_location: learner.pickup_location,
  });
  await audit(db, actor, 'enrollments', enrollmentId, 'create');
  return { id: enrollmentId, status: 'draft' };
}

export async function documentRegister(db, actor, body, enrollmentId) {
  const enrollment = await requireRow(db, 'enrollments', actor.tenantId, enrollmentId, true);
  return { id: await insert(db, 'learner_documents', {
    tenant_id: actor.tenantId, learner_id: enrollment.learner_id, enrollment_id: enrollmentId,
    uploaded_by: actor.userId, ...body,
  }) };
}

export async function documentReview(db, actor, body, docId) {
  await lockTenant(db, actor.tenantId);
  const record = await requireRow(db, 'learner_documents', actor.tenantId, docId, true);
  if (record.status !== 'pending') throw ApiError.conflict('Document is already reviewed');
  await update(db, 'learner_documents', actor.tenantId, docId, {
    status: body.status, verified_by: actor.userId, verified_at: new Date(),
  });
  await audit(db, actor, 'learner_documents', docId, 'update');
  return { id: docId, status: body.status };
}

export async function enrollmentActivate(db, actor, _body, enrollmentId) {
  await lockTenant(db, actor.tenantId);
  const enrollment = await requireRow(db, 'enrollments', actor.tenantId, enrollmentId, true);
  const learner = await requireRow(db, 'learners', actor.tenantId, enrollment.learner_id);
  if (enrollment.status !== 'draft' || learner.status !== 'active' || learner.eligibility_status !== 'verified') {
    throw ApiError.conflict('Activation requires a draft enrolment and a verified adult learner');
  }
  const documents = await listVerifiedEnrollmentDocuments(db, actor.tenantId, learner.id, enrollmentId);
  const kinds = new Set(documents.map((record) => record.document_type));
  if (!['identity', 'address', 'photo', 'signature'].every((kind) => kinds.has(kind))) {
    throw ApiError.conflict('Verify identity, address, photo and the signed enrolment before activation');
  }
  if (enrollment.included_lessons > 0) {
    await insert(db, 'lesson_credit_entries', {
      tenant_id: actor.tenantId, enrollment_id: enrollmentId, entry_type: 'grant',
      credit_delta: enrollment.included_lessons, idempotency_key: `grant:${enrollmentId}`, created_by: actor.userId,
    });
  }
  await update(db, 'enrollments', actor.tenantId, enrollmentId, {
    status: 'active', documents_status: 'verified',
    signed_at: documents.find((record) => record.document_type === 'signature').verified_at,
  });
  await audit(db, actor, 'enrollments', enrollmentId, 'update');
  return { id: enrollmentId, status: 'active' };
}
