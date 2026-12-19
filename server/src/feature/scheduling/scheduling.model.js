import { empty, one, sql } from '../../db/repository.js';
import { learnerScope } from '../../shared/school/school.model.js';

export const instructorsResource = {
  table: 'instructors',
  search: ['full_name', 'employee_code'],
  serialize: true,
};

export const instructorShiftsResource = { table: 'instructor_shifts' };

export const instructorLeavesResource = { table: 'instructor_leaves' };

export const instructorAttendanceResource = { table: 'instructor_attendance' };

export const lessonsResource = {
  table: 'lessons',
  projection: sql`id, learner_id, enrollment_id, instructor_id, vehicle_id, lesson_type,
      starts_at, ends_at, status, attendance_status, counts_toward_credits`,
  scope: (actor) => actor.permissions.has('calendar.manage') ? empty
      : actor.permissions.has('learning.record')
        ? sql`AND instructor_id IN (SELECT id FROM instructors WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId})`
        : learnerScope(actor, 'calendar.manage', 'can_view_progress'),
};

export const activeBookingStatuses = sql`('scheduled','confirmed','in_progress')`;

export function findBookingConflict(db, tenantId, { start, end, instructorId, vehicleId, learnerId, enquiryId, previous }) {
  return one(db, sql`SELECT id FROM lessons WHERE tenant_id = ${tenantId} AND status IN ${activeBookingStatuses}
    AND starts_at < ${end} AND ends_at > ${start} ${previous ? sql`AND id <> ${previous}` : empty}
    AND (instructor_id = ${instructorId} OR vehicle_id = ${vehicleId} OR learner_id = ${learnerId}
      OR enquiry_id = ${enquiryId})`);
}

export function findOwnedEnrollment(db, actor, enrollmentId) {
  return one(db, sql`SELECT e.id FROM enrollments e
    JOIN learners l ON l.tenant_id = e.tenant_id AND l.id = e.learner_id
    WHERE e.tenant_id = ${actor.tenantId} AND e.id = ${enrollmentId}
      AND l.user_id = ${actor.userId} AND l.status = 'active' FOR UPDATE`);
}

export function findCreditBalance(db, actor, enrollmentId) {
  const staff = actor.permissions.has('admissions.manage') || actor.permissions.has('calendar.manage');
  const scope = staff ? empty : learnerScope(actor, 'calendar.manage', 'can_view_progress');
  return one(db, sql`SELECT enrollment_id, learner_id, included_lessons, granted_credits,
    additional_purchased_credits, consumed_credits, remaining_credits, reserved_credits, available_credits
    FROM v_enrollment_credits WHERE tenant_id = ${actor.tenantId} AND enrollment_id = ${enrollmentId} ${scope}`);
}

export async function listBookingResources(db, tenantId) {
  const [instructors, vehicles] = await Promise.all([
    db.$queryRaw(sql`SELECT id, full_name, gender, can_teach_car, can_teach_scooter FROM instructors
      WHERE tenant_id = ${tenantId} AND status = 'active' ORDER BY full_name, id`),
    db.$queryRaw(sql`SELECT id, name, vehicle_type, dual_control FROM vehicles
      WHERE tenant_id = ${tenantId} AND status IN ('available', 'assigned') ORDER BY name, id`),
  ]);
  return { instructors, vehicles };
}
