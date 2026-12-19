import { prisma } from '../../config/prisma.js';
import { one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';
import { bookedCourseScope } from '../admissions/admissions.model.js';
import { learnerPracticeScope } from '../learning/learning.model.js';

const own = (actor) => ownedLearnerScope(actor);

export const searchResources = [
  { module: 'Courses', table: 'courses', search: ['name', 'code'], projection: sql`id, name AS label`, scope: bookedCourseScope },
  { module: 'Enrollments', table: 'enrollments', search: ['enrollment_code', 'status'], projection: sql`id, enrollment_code AS label`, scope: own },
  { module: 'Documents', table: 'learner_documents', search: ['file_name', 'document_type'],
    projection: sql`id, file_name AS label`, scope: own },
  { module: 'Lessons', table: 'lessons', search: ['lesson_type', 'status', 'starts_at'],
    projection: sql`id, CONCAT(REPLACE(lesson_type, '_', ' '), ' · ', CAST(starts_at AS CHAR)) AS label`, scope: own },
  { module: 'Practice', table: 'practice_tests', search: ['title', 'category'], projection: sql`id, title AS label`,
    scope: learnerPracticeScope },
  { module: 'Progress', table: 'lesson_assessments', search: ['feedback', 'readiness'],
    projection: sql`id, COALESCE(LEFT(feedback, 100), readiness, 'Assessment') AS label`,
    scope: (actor) => sql`AND lesson_id IN (SELECT id FROM lessons WHERE TRUE ${own(actor)})` },
  { module: 'Attempts', table: 'practice_attempts', search: ['status', 'submitted_at'],
    projection: sql`id, CONCAT('Attempt ', id, ' · ', status) AS label`, scope: own },
  { module: 'Licences', table: 'licence_records', search: ['application_reference', 'learner_licence_reference', 'status'],
    projection: sql`id, COALESCE(learner_licence_reference, application_reference, status) AS label`, scope: own },
  { module: 'Invoices', table: 'invoices', search: ['invoice_number'], projection: sql`id, invoice_number AS label`, scope: own },
  { module: 'RTO', table: 'rto_tests', search: ['result', 'scheduled_at'],
    projection: sql`id, CONCAT('Attempt ', attempt_number, ' · ', result) AS label`,
    scope: (actor) => sql`AND licence_record_id IN (SELECT id FROM licence_records WHERE TRUE ${own(actor)})` },
  { module: 'Payments', table: 'payments', search: ['payment_method', 'paid_at'],
    projection: sql`id, CONCAT(payment_method, ' · ', amount) AS label`,
    scope: (actor) => sql`AND invoice_id IN (SELECT id FROM invoices WHERE TRUE ${own(actor)})` },
  { module: 'Feedback', table: 'feedback', search: ['comment', 'status'],
    projection: sql`id, COALESCE(LEFT(comment, 100), CONCAT(rating, '/5')) AS label`, scope: own },
  { module: 'Notifications', table: 'notifications', search: ['title', 'message'], projection: sql`id, title AS label`,
    scope: (actor) => sql`AND user_id = ${actor.userId}` },
];

export function getLearnerPolicy(db = prisma) {
  return one(db, sql`SELECT default_extra_lesson_price, gst_rate, prices_include_gst, currency,
    cancellation_notice_minutes FROM school_settings WHERE id = 1`);
}
