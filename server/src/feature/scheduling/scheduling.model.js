import { empty, one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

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
      starts_at, ends_at, status, attendance_status, counts_toward_credits, pickup_location,
      prefers_woman_instructor,
      (SELECT full_name FROM instructors WHERE id = lessons.instructor_id) AS instructor_name`,
  scope: (actor) => actor.permissions.has('calendar.manage') ? empty
      : actor.permissions.has('learning.record')
        ? sql`AND instructor_id IN (SELECT id FROM instructors WHERE user_id = ${actor.userId})`
        : ownedLearnerScope(actor, 'calendar.manage'),
};

export const activeBookingStatuses = sql`('scheduled','confirmed','in_progress')`;

export function findBookingConflict(db, { start, end, instructorId, vehicleId, learnerId, enquiryId, previous }) {
  return one(db, sql`SELECT id FROM lessons WHERE status IN ${activeBookingStatuses}
    AND starts_at < ${end} AND ends_at > ${start} ${previous ? sql`AND id <> ${previous}` : empty}
    AND (instructor_id = ${instructorId} OR vehicle_id = ${vehicleId} OR learner_id = ${learnerId}
      OR enquiry_id = ${enquiryId})`);
}

export function findOwnedEnrollment(db, actor, enrollmentId, lock = true) {
  return one(db, sql`SELECT e.* FROM enrollments e
    JOIN learners l ON l.id = e.learner_id
    WHERE e.id = ${enrollmentId}
      AND l.user_id = ${actor.userId} AND l.status = 'active' ${lock ? sql`FOR UPDATE` : empty}`);
}

export async function listSlotConstraints(db, { date, weekday, from, to, instructorId, previous }) {
  const [windows, lessons, leaves, maintenance] = await Promise.all([
    db.$queryRaw(sql`SELECT CAST(h.opens_at AS CHAR) AS opens_at, CAST(h.closes_at AS CHAR) AS closes_at,
        CAST(s.starts_at AS CHAR) AS starts_at, CAST(s.ends_at AS CHAR) AS ends_at
      FROM operating_hours h JOIN instructor_shifts s ON s.weekday = h.weekday
      WHERE h.weekday = ${weekday} AND h.is_closed = FALSE AND s.instructor_id = ${instructorId}
        AND s.effective_from <= ${date} AND (s.effective_until IS NULL OR s.effective_until >= ${date})`),
    db.$queryRaw(sql`SELECT learner_id, instructor_id, vehicle_id, starts_at, ends_at FROM lessons
      WHERE status IN ${activeBookingStatuses} AND starts_at < ${to} AND ends_at > ${from}
        ${previous ? sql`AND id <> ${previous}` : empty}`),
    db.$queryRaw(sql`SELECT starts_at, ends_at FROM instructor_leaves WHERE instructor_id = ${instructorId}
      AND status = 'approved' AND starts_at < ${to} AND ends_at > ${from}`),
    db.$queryRaw(sql`SELECT vehicle_id, status, scheduled_at FROM maintenance_jobs WHERE
      status = 'in_progress' OR (status = 'scheduled' AND scheduled_at >= ${from} AND scheduled_at < ${to})`),
  ]);
  return { windows, lessons, leaves, maintenance };
}

export function findCreditBalance(db, actor, enrollmentId) {
  const staff = actor.permissions.has('admissions.manage') || actor.permissions.has('calendar.manage');
  const scope = staff ? empty : ownedLearnerScope(actor, 'calendar.manage');
  return one(db, sql`SELECT enrollment_id, learner_id, included_lessons, granted_credits,
    additional_purchased_credits, consumed_credits, remaining_credits, reserved_credits, available_credits
    FROM v_enrollment_credits WHERE enrollment_id = ${enrollmentId} ${scope}`);
}

export async function listBookingResources(db) {
  const [instructors, vehicles] = await Promise.all([
    db.$queryRaw(sql`SELECT id, full_name, gender, can_teach_car, can_teach_scooter FROM instructors
      WHERE status = 'active' ORDER BY full_name, id`),
    db.$queryRaw(sql`SELECT id, name, vehicle_type, dual_control FROM vehicles
      WHERE status IN ('available', 'assigned') ORDER BY name, id`),
  ]);
  return { instructors, vehicles };
}
