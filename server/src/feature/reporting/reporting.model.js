import { sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';
import { lessonsResource } from '../scheduling/scheduling.model.js';
import { instructorMembership, openVehicleBreakdown, openVehicleMaintenance } from '../owner/owner.model.js';

const limit = 12;

export function listFinancialActivity(db, range) {
  return db.$queryRaw(sql`SELECT 'revenue' AS kind, paid_at AS event_time, NULL AS local_day, amount
    FROM payments WHERE status = 'recorded'
      AND paid_at >= ${range.start} AND paid_at < ${range.end}
    UNION ALL
    SELECT 'expense', NULL, CAST(expense_date AS CHAR), amount
    FROM expenses WHERE status = 'recorded'
      AND expense_date BETWEEN ${range.from} AND ${range.to}`);
}

export function listEnrollmentActivity(db, range) {
  return db.$queryRaw(sql`SELECT c.id, c.name, COUNT(e.id) AS enrollment_count
    FROM courses c LEFT JOIN enrollments e ON e.course_id = c.id
      AND e.enrolled_at >= ${range.start} AND e.enrolled_at < ${range.end}
    GROUP BY c.id, c.name ORDER BY c.name, c.id`);
}

export function listTeachingActivity(db, range, staffOnly = false) {
  const name = staffOnly ? sql`u.full_name` : sql`i.full_name`;
  return db.$queryRaw(sql`SELECT i.id, ${name} AS full_name, COUNT(l.id) AS completed_lessons,
    COALESCE(SUM(TIMESTAMPDIFF(MINUTE, l.actual_start_at, l.actual_end_at)), 0) AS teaching_minutes
    FROM instructors i ${staffOnly ? sql`JOIN users u ON u.id = i.user_id` : sql``}
    LEFT JOIN lessons l ON l.instructor_id = i.id
      AND l.status = 'completed' AND l.actual_end_at >= ${range.start} AND l.actual_end_at < ${range.end}
    ${staffOnly ? sql`WHERE ${instructorMembership(sql`u.id`)}` : sql``}
    GROUP BY i.id, ${name} ORDER BY ${name}, i.id`);
}

export function listVehicleActivity(db, range) {
  return db.$queryRaw(sql`SELECT v.id, v.name,
    (SELECT COUNT(*) FROM lessons l WHERE l.vehicle_id = v.id
      AND l.status = 'completed' AND COALESCE(l.actual_end_at, l.ends_at) >= ${range.start}
      AND COALESCE(l.actual_end_at, l.ends_at) < ${range.end}) AS completed_lessons,
    (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.vehicle_id = v.id
      AND e.status = 'recorded' AND e.expense_date BETWEEN ${range.from} AND ${range.to}) AS running_cost
    FROM vehicles v ORDER BY v.name, v.id`);
}

export function listDashboardLessons(db, actor, start, end) {
  return db.$queryRaw(sql`SELECT id, learner_id, lesson_type, starts_at, ends_at, status,
    (SELECT full_name FROM learners l WHERE l.id = lessons.learner_id) AS learner_name,
    (SELECT full_name FROM instructors i WHERE i.id = lessons.instructor_id) AS instructor_name
    FROM lessons WHERE starts_at < ${end} AND ends_at > ${start}
      ${lessonsResource.scope(actor)}
    ORDER BY starts_at, id LIMIT ${limit}`);
}

export function listRecentEnrollments(db) {
  return db.$queryRaw(sql`SELECT e.id, e.enrollment_code, e.enrolled_at, e.status, l.full_name AS learner_name, c.name AS course_name
    FROM enrollments e JOIN learners l ON l.id = e.learner_id
    JOIN courses c ON c.id = e.course_id
    ORDER BY e.enrolled_at DESC, e.id DESC LIMIT ${limit}`);
}

export function listPendingInvoices(db, actor) {
  return db.$queryRaw(sql`SELECT invoice_id AS id, invoice_number, learner_id, outstanding_amount, payment_status
    FROM v_invoice_balances WHERE status = 'issued' AND outstanding_amount > 0
      ${ownedLearnerScope(actor, 'finance.manage')}
    ORDER BY FIELD(payment_status, 'overdue', 'partially_paid', 'unpaid'), invoice_id LIMIT ${limit}`);
}

export function listUpcomingRtoTests(db, actor, now) {
  return db.$queryRaw(sql`SELECT id, licence_record_id, lesson_id, attempt_number, scheduled_at
    FROM rto_tests WHERE result = 'scheduled' AND scheduled_at >= ${now}
      AND licence_record_id IN (SELECT id FROM licence_records WHERE TRUE
        ${ownedLearnerScope(actor, 'licence.manage')})
    ORDER BY scheduled_at, id LIMIT ${limit}`);
}

export function listExpiringLicences(db, actor, from, to) {
  return db.$queryRaw(sql`SELECT id, learner_id, expires_on, status FROM licence_records
    WHERE expires_on BETWEEN ${from} AND ${to}
      AND status <> 'licence_completed' ${ownedLearnerScope(actor, 'licence.manage')}
    ORDER BY expires_on, id LIMIT ${limit}`);
}

export function listFleetAttention(db, dueBy, recordedOnly = false) {
  if (recordedOnly) {
    const breakdown = openVehicleBreakdown(sql`vehicles.id`);
    const maintenance = openVehicleMaintenance(sql`vehicles.id`);
    return db.$queryRaw(sql`SELECT id, name, CASE
      WHEN ${breakdown} THEN 'breakdown' ELSE 'under_maintenance' END AS status,
      service_due_date FROM vehicles WHERE ${breakdown} OR ${maintenance}
      ORDER BY service_due_date, id LIMIT ${limit}`);
  }
  return db.$queryRaw(sql`SELECT id, name, status, service_due_date, odometer_km, service_due_odometer_km
    FROM vehicles WHERE (status IN ('breakdown','under_maintenance')
      OR (status <> 'inactive' AND (service_due_date <= ${dueBy}
        OR odometer_km >= service_due_odometer_km)))
    ORDER BY (status = 'breakdown') DESC, service_due_date, id LIMIT ${limit}`);
}

export function listInstructorAbsences(db, today, start, end, staffOnly = false) {
  const instructor = staffOnly ? sql`u.id, u.full_name, 'absent' AS status` : sql`i.id, i.full_name, i.status`;
  const order = staffOnly ? sql`u.full_name, u.id` : sql`i.full_name, i.id`;
  return db.$queryRaw(sql`SELECT ${instructor} FROM instructors i
    ${staffOnly ? sql`JOIN users u ON u.id = i.user_id` : sql``}
    WHERE ${staffOnly ? sql`u.is_active = TRUE AND ${instructorMembership(sql`u.id`)} AND` : sql``}
    (${staffOnly ? sql`` : sql`i.status = 'on_leave' OR`} EXISTS (
      SELECT 1 FROM instructor_attendance a WHERE a.instructor_id = i.id
        AND a.attendance_date = ${today} AND a.status IN ('absent', 'leave')
    ) OR EXISTS (
      SELECT 1 FROM instructor_leaves l WHERE l.instructor_id = i.id
        AND l.status = 'approved' AND l.starts_at < ${end} AND l.ends_at > ${start}
    ))
    ORDER BY ${order} LIMIT ${limit}`);
}
