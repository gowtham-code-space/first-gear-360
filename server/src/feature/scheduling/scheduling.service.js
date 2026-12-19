import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';

import {
  activeBookingStatuses,
  findBookingConflict,
  findCreditBalance,
  findOwnedEnrollment,
  listBookingResources,
} from './scheduling.model.js';

export function localClock(value, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(value);
  const { year, month, day, hour, minute, second } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const localDate = `${year}-${month}-${day}`;
  return { date: localDate, time: `${hour}:${minute}:${second}`, weekday: new Date(localDate).getUTCDay() || 7 };
}

export async function bookLesson(db, actor, body, previous = null) {
  await lockTenant(db, actor.tenantId);
  const t = actor.tenantId;
  const trial = body.lesson_type === 'trial';
  const enquiry = trial && body.enquiry_id ? await requireRow(db, 'enquiries', t, BigInt(body.enquiry_id)) : null;
  const enrollment = body.enrollment_id ? await requireRow(db, 'enrollments', t, BigInt(body.enrollment_id)) : null;
  if (trial === Boolean(enrollment) || (trial && !enquiry) || (!trial && body.enquiry_id)) {
    throw ApiError.conflict('Supply the enquiry for a trial or the enrolment for a lesson');
  }
  if (enrollment?.status && enrollment.status !== 'active') throw ApiError.conflict('Enrolment must be active');
  if (trial && ['enrolled', 'not_interested'].includes(enquiry.status)) throw ApiError.conflict('Enquiry is closed');
  const learnerId = enrollment?.learner_id ?? enquiry?.learner_id ?? null;
  const courseId = enrollment?.course_id ?? enquiry?.interested_course_id;
  if (!courseId) throw ApiError.conflict('Select a course for the enquiry first');
  const course = await requireRow(db, 'courses', t, courseId);
  if (learnerId) {
    const learner = await requireRow(db, 'learners', t, learnerId);
    if (learner.status !== 'active') throw ApiError.conflict('Learner must be active');
  }
  const instructor = await requireRow(db, 'instructors', t, BigInt(body.instructor_id));
  const vehicle = body.vehicle_id ? await requireRow(db, 'vehicles', t, BigInt(body.vehicle_id)) : null;
  const driven = !['theory', 'simulator'].includes(body.lesson_type);
  const woman = Boolean(body.prefers_woman_instructor ?? enrollment?.prefers_woman_instructor ?? false);
  const qualification = course.vehicle_type === 'car' ? instructor.can_teach_car : instructor.can_teach_scooter;
  if (instructor.status !== 'active' || (driven && !qualification) || (woman && instructor.gender !== 'woman')) {
    throw ApiError.conflict('Instructor is unavailable or does not match the lesson requirements');
  }
  if (driven && (!vehicle || !['available', 'assigned'].includes(vehicle.status) ||
      vehicle.vehicle_type !== course.vehicle_type || (vehicle.vehicle_type === 'car' && !vehicle.dual_control))) {
    throw ApiError.conflict('A compatible vehicle is required');
  }
  if (!driven && vehicle) throw ApiError.conflict('This lesson type does not reserve a vehicle');
  const start = body.starts_at;
  const defaultMinutes = enrollment?.lesson_duration_minutes ?? course.lesson_duration_minutes;
  const end = body.ends_at ?? new Date(start.getTime() + defaultMinutes * 60000);
  if (end <= start || start <= new Date() || (['practical', 'extra', 'refresher'].includes(body.lesson_type)
      && end.getTime() - start.getTime() !== defaultMinutes * 60000)) {
    throw ApiError.conflict('Use a future lesson slot with the required duration');
  }
  const from = localClock(start, actor.timezone);
  const to = localClock(end, actor.timezone);
  if (from.date !== to.date) throw ApiError.conflict('A lesson must start and end on the same school day');
  const hours = await one(db, sql`SELECT id FROM operating_hours WHERE tenant_id = ${t} AND weekday = ${from.weekday}
    AND is_closed = FALSE AND opens_at <= ${from.time} AND closes_at >= ${to.time}`);
  const shift = await one(db, sql`SELECT id FROM instructor_shifts WHERE tenant_id = ${t} AND instructor_id = ${instructor.id}
    AND weekday = ${from.weekday} AND starts_at <= ${from.time} AND ends_at >= ${to.time}
    AND effective_from <= ${from.date} AND (effective_until IS NULL OR effective_until >= ${from.date})`);
  const leave = await one(db, sql`SELECT id FROM instructor_leaves WHERE tenant_id = ${t} AND instructor_id = ${instructor.id}
    AND status = 'approved' AND starts_at < ${end} AND ends_at > ${start}`);
  if (!hours || !shift || leave) throw ApiError.conflict('Slot falls outside school hours or instructor availability');
  const conflict = await findBookingConflict(db, t, {
    start, end, instructorId: instructor.id, vehicleId: vehicle?.id ?? null,
    learnerId, enquiryId: enquiry?.id ?? null, previous,
  });
  if (conflict) throw ApiError.conflict('Learner, instructor, vehicle or enquiry already has an overlapping booking');
  const maintenance = vehicle && await one(db, sql`SELECT id FROM maintenance_jobs WHERE tenant_id = ${t} AND vehicle_id = ${vehicle.id}
    AND (status = 'in_progress' OR (status = 'scheduled' AND scheduled_at >= ${start} AND scheduled_at < ${end}))`);
  if (maintenance) throw ApiError.conflict('Vehicle is reserved for maintenance');
  const counts = ['practical', 'extra'].includes(body.lesson_type);
  if (counts) {
    const credit = await one(db, sql`SELECT available_credits FROM v_enrollment_credits
      WHERE tenant_id = ${t} AND enrollment_id = ${enrollment.id}`);
    if (Number(credit?.available_credits ?? 0) < (previous ? 0 : 1)) throw ApiError.conflict('No unreserved lesson credit is available');
  }
  const lessonId = await insert(db, 'lessons', {
    tenant_id: t, learner_id: learnerId, enquiry_id: enquiry?.id ?? null, enrollment_id: enrollment?.id ?? null,
    instructor_id: instructor.id, vehicle_id: vehicle?.id ?? null, lesson_type: body.lesson_type,
    starts_at: start, ends_at: end, pickup_location: body.pickup_location ?? enrollment?.pickup_location ?? null,
    prefers_woman_instructor: woman, counts_toward_credits: counts, booked_by: actor.userId,
    rescheduled_from_id: previous,
  });
  if (enquiry) await update(db, 'enquiries', t, enquiry.id, { status: 'trial_scheduled' });
  await audit(db, actor, 'lessons', lessonId, 'create');
  return { id: lessonId, status: 'scheduled' };
}

export async function bookRequestedLesson(db, actor, body) {
  if (!actor.permissions.has('calendar.manage')) {
    if (!actor.permissions.has('learning.read_own') ||
        !body.enrollment_id || !['practical', 'extra', 'refresher'].includes(body.lesson_type)) {
      throw ApiError.forbidden('Learners may book driving lessons for their own enrolments');
    }
    await lockTenant(db, actor.tenantId);
    if (!await findOwnedEnrollment(db, actor, BigInt(body.enrollment_id))) {
      throw ApiError.notFound('Enrolment not found');
    }
  }
  return bookLesson(db, actor, body);
}

export async function getCreditBalance(actor, enrollmentId) {
  const balance = await findCreditBalance(prisma, actor, enrollmentId);
  if (!balance) throw ApiError.notFound('Enrolment not found');
  return balance;
}

export async function getBookingResources(actor) {
  return listBookingResources(prisma, actor.tenantId);
}

export async function instructorShift(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  return { id: await insert(db, 'instructor_shifts', { tenant_id: actor.tenantId, ...body }) };
}

export async function instructorLeave(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  const clash = await one(db, sql`SELECT id FROM lessons WHERE tenant_id = ${actor.tenantId}
    AND instructor_id = ${BigInt(body.instructor_id)} AND status IN ${activeBookingStatuses}
    AND starts_at < ${body.ends_at} AND ends_at > ${body.starts_at}`);
  if (clash) throw ApiError.conflict('Reassign conflicting lessons before approving this leave');
  return { id: await insert(db, 'instructor_leaves', {
    tenant_id: actor.tenantId, ...body, status: 'approved', approved_by: actor.userId,
  }) };
}

export async function lessonReschedule(db, actor, body, lessonId) {
  await lockTenant(db, actor.tenantId);
  const lesson = await requireRow(db, 'lessons', actor.tenantId, lessonId, true);
  if (!['scheduled', 'confirmed', 'needs_reschedule'].includes(lesson.status) || lesson.lesson_type === 'rto') {
    throw ApiError.conflict('Lesson cannot be rescheduled in its current state');
  }
  const result = await bookLesson(db, actor, {
    ...body, lesson_type: lesson.lesson_type, enquiry_id: lesson.enquiry_id, enrollment_id: lesson.enrollment_id,
  }, lessonId);
  await update(db, 'lessons', actor.tenantId, lessonId, { status: 'rescheduled' });
  return result;
}

export async function lessonStatus(db, actor, body, lessonId) {
  await lockTenant(db, actor.tenantId);
  const lesson = await requireRow(db, 'lessons', actor.tenantId, lessonId, true);
  let cancellationSource = body.source ?? 'school';
  if (!actor.permissions.has('calendar.manage') && body.action === 'cancel') {
    if (!actor.permissions.has('learning.read_own') || !lesson.enrollment_id ||
        !await findOwnedEnrollment(db, actor, lesson.enrollment_id)) {
      throw ApiError.notFound('Lesson not found');
    }
    cancellationSource = 'learner';
  } else if (!actor.permissions.has('calendar.manage')) {
    const instructor = lesson.instructor_id && await requireRow(db, 'instructors', actor.tenantId, lesson.instructor_id);
    if (!actor.permissions.has('learning.record') ||
        instructor?.user_id !== actor.userId || !['start', 'complete', 'no_show'].includes(body.action)) {
      throw ApiError.forbidden();
    }
  }
  const allowed = {
    confirm: ['scheduled'], start: ['scheduled', 'confirmed'], complete: ['in_progress'],
    cancel: ['scheduled', 'confirmed', 'needs_reschedule'], no_show: ['scheduled', 'confirmed'],
  };
  if (!allowed[body.action].includes(lesson.status) || lesson.lesson_type === 'rto') {
    throw ApiError.conflict('Invalid lesson transition');
  }
  const now = new Date();
  if (['start', 'no_show'].includes(body.action) && now < lesson.starts_at) {
    throw ApiError.conflict('Lesson time has not started');
  }
  const changes = {};
  let consume = body.action === 'complete';
  if (body.action === 'cancel') {
    const settings = await one(db, sql`SELECT cancellation_notice_minutes FROM school_settings WHERE tenant_id = ${actor.tenantId}`);
    const notice = (lesson.starts_at.getTime() - now.getTime()) / 60000;
    consume = cancellationSource === 'learner' && notice < Number(settings?.cancellation_notice_minutes ?? 180);
    Object.assign(changes, {
      status: consume ? 'late_cancelled' : 'cancelled', cancelled_at: now, cancelled_by: actor.userId,
      cancellation_source: cancellationSource, cancellation_reason: body.reason ?? null,
    });
  } else {
    changes.status = { confirm: 'confirmed', start: 'in_progress', complete: 'completed', no_show: 'no_show' }[body.action];
    if (body.action === 'start') changes.actual_start_at = now;
    if (body.action === 'complete') Object.assign(changes, { actual_end_at: now, attendance_status: 'present' });
    if (body.action === 'no_show') changes.attendance_status = 'absent';
  }
  if (consume && lesson.counts_toward_credits) {
    await insert(db, 'lesson_credit_entries', {
      tenant_id: actor.tenantId, enrollment_id: lesson.enrollment_id, lesson_id: lessonId, entry_type: 'consume',
      credit_delta: -1, idempotency_key: `consume:${lessonId}`, created_by: actor.userId,
    });
  }
  if (lesson.lesson_type === 'trial' && body.action === 'complete') {
    await update(db, 'enquiries', actor.tenantId, lesson.enquiry_id, { status: 'trial_completed' });
  }
  await update(db, 'lessons', actor.tenantId, lessonId, changes);
  await audit(db, actor, 'lessons', lessonId, 'update');
  return { id: lessonId, status: changes.status };
}
import { prisma } from '../../config/prisma.js';
