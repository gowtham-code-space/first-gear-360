import { sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

export const coursesResource = { table: 'courses', search: ['name', 'code'] };

export const courseComponentsResource = { table: 'course_components' };

export const settingsResource = { table: 'school_settings', serialize: true };

export const operatingHoursResource = { table: 'operating_hours' };

export const enquiriesResource = { table: 'enquiries', search: ['full_name', 'phone', 'email'] };

export const enquiryNotesResource = { table: 'enquiry_notes' };

export const learnersResource = {
  table: 'learners',
  search: ['learner_code', 'full_name', 'phone'],
  serialize: true,
  scope: (actor) => ownedLearnerScope(actor, 'admissions.manage', 'id'),
};

export const enrollmentsResource = {
  table: 'enrollments',
  search: ['enrollment_code'],
  scope: (actor) => ownedLearnerScope(actor, 'admissions.manage'),
};

export const learnerDocumentsResource = {
  table: 'learner_documents',
  projection: sql`id, learner_id, enrollment_id, document_type, file_name, status, expiry_date`,
  scope: (actor) => ownedLearnerScope(actor, 'admissions.manage'),
};

export function listVerifiedEnrollmentDocuments(db, tenantId, learnerId, enrollmentId) {
  return db.$queryRaw(sql`SELECT document_type, verified_at FROM learner_documents
      WHERE tenant_id = ${tenantId} AND learner_id = ${learnerId}
        AND (enrollment_id = ${enrollmentId} OR enrollment_id IS NULL)
        AND status = 'verified' AND (expiry_date IS NULL OR expiry_date >= UTC_DATE())`);
}
