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
