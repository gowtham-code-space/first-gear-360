import { z } from 'zod';
import { date, datetime, id, money, smallInt, text, time } from '../../shared/school/school.validation.js';
import { patch } from '../../shared/school/school.validation.js';

export const slot = {
  instructor_id: id, vehicle_id: id.nullish(), starts_at: datetime, ends_at: datetime.optional(),
  pickup_location: text(500).nullish(), prefers_woman_instructor: z.boolean().optional(),
};

export const booking = z.strictObject({
  ...slot, lesson_type: z.enum(['trial', 'practical', 'extra', 'refresher', 'theory', 'simulator']),
  enrollment_id: id.optional(), enquiry_id: id.optional(),
});

const instructor = {
  employee_code: text(40), full_name: text(150), phone: text(25).nullish(), email: z.email().max(254).nullish(),
  user_id: id.nullish(), gender: z.enum(['woman', 'man', 'other', 'prefer_not_to_say']).nullish(),
  can_teach_car: z.boolean().optional(), can_teach_scooter: z.boolean().optional(),
  experience_years: smallInt.optional(), hourly_rate: money.optional(),
};

export const instructorsCreateBody = z.strictObject(instructor);

export const instructorsEditBody = patch({ ...instructor, status: z.enum(['active', 'inactive', 'on_leave']) });

const shift = z.strictObject({
  instructor_id: id, weekday: z.number().int().min(1).max(7), shift_name: text(40),
  starts_at: time, ends_at: time, effective_from: date, effective_until: date.nullish(),
}).refine((value) => value.starts_at < value.ends_at && (!value.effective_until || value.effective_until >= value.effective_from));

const leave = z.strictObject({
  instructor_id: id, starts_at: datetime, ends_at: datetime, reason: text(255).optional(),
}).refine((value) => value.starts_at < value.ends_at);

export const instructorShiftBody = shift;

export const instructorLeaveBody = leave;

export const instructorAttendanceCreateBody = z.strictObject({
    instructor_id: id, attendance_date: date, check_in_at: datetime.nullish(), check_out_at: datetime.nullish(),
    status: z.enum(['present', 'absent', 'leave', 'holiday']),
  });

export const lessonBookBody = booking;

export const learnerSlotsQuery = z.strictObject({
  date, enrollment_id: id, instructor_id: id, lesson_id: id.optional(),
});

export const lessonRescheduleBody = z.strictObject(slot);

export const lessonStatusBody = z.strictObject({
    action: z.enum(['confirm', 'start', 'complete', 'cancel', 'no_show']),
    source: z.enum(['learner', 'instructor', 'school']).optional(), reason: text(255).optional(),
  });
