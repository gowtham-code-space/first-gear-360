import { sql } from '../../db/repository.js';
import { learnerScope, ownedLearnerScope } from '../../shared/school/school.model.js';
import { lessonsResource } from '../scheduling/scheduling.model.js';

const limit = 12;

export function listFinancialActivity(db, tenantId, range) {
  return db.$queryRaw(sql`SELECT 'revenue' AS kind, paid_at AS event_time, NULL AS local_day, amount
    FROM payments WHERE tenant_id = ${tenantId} AND status = 'recorded'
      AND paid_at >= ${range.start} AND paid_at < ${range.end}
    UNION ALL
    SELECT 'expense', NULL, CAST(expense_date AS CHAR), amount
    FROM expenses WHERE tenant_id = ${tenantId} AND status = 'recorded'
      AND expense_date BETWEEN ${range.from} AND ${range.to}`);
}

export function listEnrollmentActivity(db, tenantId, range) {
  return db.$queryRaw(sql`SELECT c.id, c.name, COUNT(e.id) AS enrollment_count
    FROM courses c LEFT JOIN enrollments e ON e.tenant_id = c.tenant_id AND e.course_id = c.id
      AND e.enrolled_at >= ${range.start} AND e.enrolled_at < ${range.end}
    WHERE c.tenant_id = ${tenantId} GROUP BY c.id, c.name ORDER BY c.name, c.id`);
}

export function listTeachingActivity(db, tenantId, range) {
  return db.$queryRaw(sql`SELECT i.id, i.full_name, COUNT(l.id) AS completed_lessons,
    COALESCE(SUM(TIMESTAMPDIFF(MINUTE, l.actual_start_at, l.actual_end_at)), 0) AS teaching_minutes
    FROM instructors i LEFT JOIN lessons l ON l.tenant_id = i.tenant_id AND l.instructor_id = i.id
      AND l.status = 'completed' AND l.actual_end_at >= ${range.start} AND l.actual_end_at < ${range.end}
    WHERE i.tenant_id = ${tenantId} GROUP BY i.id, i.full_name ORDER BY i.full_name, i.id`);
}

export function listVehicleActivity(db, tenantId, range) {
  return db.$queryRaw(sql`SELECT v.id, v.name,
    (SELECT COUNT(*) FROM lessons l WHERE l.tenant_id = v.tenant_id AND l.vehicle_id = v.id
      AND l.status = 'completed' AND COALESCE(l.actual_end_at, l.ends_at) >= ${range.start}
      AND COALESCE(l.actual_end_at, l.ends_at) < ${range.end}) AS completed_lessons,
    (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.tenant_id = v.tenant_id AND e.vehicle_id = v.id
      AND e.status = 'recorded' AND e.expense_date BETWEEN ${range.from} AND ${range.to}) AS running_cost
    FROM vehicles v WHERE v.tenant_id = ${tenantId} ORDER BY v.name, v.id`);
}

export function listDashboardLessons(db, actor, start, end) {
  return db.$queryRaw(sql`SELECT id, learner_id, lesson_type, starts_at, ends_at, status,
    (SELECT full_name FROM learners l WHERE l.tenant_id = lessons.tenant_id AND l.id = lessons.learner_id) AS learner_name,
    (SELECT full_name FROM instructors i WHERE i.tenant_id = lessons.tenant_id AND i.id = lessons.instructor_id) AS instructor_name
    FROM lessons WHERE tenant_id = ${actor.tenantId} AND starts_at < ${end} AND ends_at > ${start}
      ${lessonsResource.scope(actor)}
    ORDER BY starts_at, id LIMIT ${limit}`);
}

export function listRecentEnrollments(db, tenantId) {
  return db.$queryRaw(sql`SELECT e.id, e.enrollment_code, e.enrolled_at, e.status, l.full_name AS learner_name, c.name AS course_name
    FROM enrollments e JOIN learners l ON l.tenant_id = e.tenant_id AND l.id = e.learner_id
    JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
    WHERE e.tenant_id = ${tenantId} ORDER BY e.enrolled_at DESC, e.id DESC LIMIT ${limit}`);
}

export function listPendingInvoices(db, actor) {
  return db.$queryRaw(sql`SELECT invoice_id AS id, invoice_number, learner_id, outstanding_amount, payment_status
    FROM v_invoice_balances WHERE tenant_id = ${actor.tenantId} AND status = 'issued' AND outstanding_amount > 0
      ${learnerScope(actor, 'finance.manage', 'can_view_fees')}
    ORDER BY FIELD(payment_status, 'overdue', 'partially_paid', 'unpaid'), invoice_id LIMIT ${limit}`);
}

export function listUpcomingRtoTests(db, actor, now) {
  return db.$queryRaw(sql`SELECT id, licence_record_id, lesson_id, attempt_number, scheduled_at
    FROM rto_tests WHERE tenant_id = ${actor.tenantId} AND result = 'scheduled' AND scheduled_at >= ${now}
      AND licence_record_id IN (SELECT id FROM licence_records WHERE tenant_id = ${actor.tenantId}
        ${ownedLearnerScope(actor, 'licence.manage')})
    ORDER BY scheduled_at, id LIMIT ${limit}`);
}

export function listExpiringLicences(db, actor, from, to) {
  return db.$queryRaw(sql`SELECT id, learner_id, expires_on, status FROM licence_records
    WHERE tenant_id = ${actor.tenantId} AND expires_on BETWEEN ${from} AND ${to}
      AND status <> 'licence_completed' ${ownedLearnerScope(actor, 'licence.manage')}
    ORDER BY expires_on, id LIMIT ${limit}`);
}

export function listFleetAttention(db, tenantId, dueBy) {
  return db.$queryRaw(sql`SELECT id, name, status, service_due_date, odometer_km, service_due_odometer_km
    FROM vehicles WHERE tenant_id = ${tenantId} AND (status IN ('breakdown','under_maintenance')
      OR (status <> 'inactive' AND (service_due_date <= ${dueBy}
        OR odometer_km >= service_due_odometer_km)))
    ORDER BY (status = 'breakdown') DESC, service_due_date, id LIMIT ${limit}`);
}

export function listInstructorAbsences(db, tenantId, today, start, end) {
  return db.$queryRaw(sql`SELECT i.id, i.full_name, i.status FROM instructors i
    WHERE i.tenant_id = ${tenantId} AND (i.status = 'on_leave' OR EXISTS (
      SELECT 1 FROM instructor_attendance a WHERE a.tenant_id = i.tenant_id AND a.instructor_id = i.id
        AND a.attendance_date = ${today} AND a.status IN ('absent', 'leave')
    ) OR EXISTS (
      SELECT 1 FROM instructor_leaves l WHERE l.tenant_id = i.tenant_id AND l.instructor_id = i.id
        AND l.status = 'approved' AND l.starts_at < ${end} AND l.ends_at > ${start}
    ))
    ORDER BY i.full_name, i.id LIMIT ${limit}`);
}
