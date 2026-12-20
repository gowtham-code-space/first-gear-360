import { z } from 'zod';
import { date, datetime, id, money, smallInt, text, time } from '../../shared/school/school.validation.js';
import { patch } from '../../shared/school/school.validation.js';

export const emptyBody = z.strictObject({});

const optionalText = (size) => text(size).nullish();

const bool = z.boolean().optional();

const course = {
  code: text(40), name: text(120), vehicle_type: z.enum(['car', 'scooter']),
  description: optionalText(3000), base_price: money, included_lessons: smallInt.optional(),
  lesson_duration_minutes: smallInt.min(1), pricing_model: z.enum(['package', 'per_lesson']),
  includes_licence_service: bool, includes_home_pickup: bool, is_active: bool,
};

export const coursesCreateBody = z.strictObject(course);

export const coursesEditBody = patch(course);

export const courseComponentsCreateBody = z.strictObject({
    course_id: id, name: text(150), quantity: smallInt.min(1).nullish(),
    duration_minutes: smallInt.min(1).nullish(), component_type: z.enum([
      'practical', 'theory', 'road_signs', 'simulator', 'home_pickup', 'licence_assistance', 'test_vehicle',
    ]),
  });

const settings = {
  school_name: text(150),
  school_address: optionalText(500), contact_phone: optionalText(25),
  cancellation_notice_minutes: smallInt, default_extra_lesson_price: money,
  licence_wait_days: smallInt.min(30), licence_validity_months: smallInt.min(1).max(6),
  gst_rate: money.refine((value) => Number(value) <= 100).nullable(), prices_include_gst: z.boolean().nullable(),
};

export const settingsEditBody = patch(settings);

const hours = z.strictObject({
  weekday: z.number().int().min(1).max(7), opens_at: time, closes_at: time, is_closed: z.boolean(),
}).refine((data) => data.opens_at < data.closes_at);

export const operatingHoursBody = hours;

const enquiry = {
  full_name: text(150), phone: text(25), source: z.enum(['phone', 'whatsapp', 'walk_in', 'online']),
  email: z.email().max(254).nullish(), interested_course_id: id.nullish(),
  assigned_staff_id: id.nullish(), preferred_time: time.nullish(), pickup_location: optionalText(500),
  has_learner_licence: z.boolean().nullish(), next_followup_at: datetime.nullish(),
};

export const enquiriesCreateBody = z.strictObject(enquiry);

export const enquiriesEditBody = patch({ ...enquiry, status: z.enum(['new', 'contacted', 'interested', 'not_interested']) });

export const enquiryNoteBody = z.strictObject({ note: text(4000) });

const learner = {
  learner_code: text(40), full_name: text(150), dob: date.nullish(), phone: optionalText(25),
  email: z.email().max(254).nullish(), address: optionalText(500),
  emergency_contact_name: optionalText(150), emergency_contact_phone: optionalText(25),
  pickup_location: optionalText(500), preferred_time: time.nullish(), preferred_instructor_id: id.nullish(),
  prefers_woman_instructor: bool,
};

const { dob, ...learnerEdit } = learner;

export const learnersCreateBody = z.strictObject(learner);

export const learnersEditBody = patch({ ...learnerEdit, status: z.enum(['active', 'inactive', 'archived']) });

export const learnerEligibilityBody = emptyBody;

export const enrollmentCreateBody = z.strictObject({
  learner_id: id, course_id: id, enquiry_id: id.optional(), enrollment_code: text(40),
  payment_plan: z.enum(['full', 'installment', 'per_lesson']).optional(),
});

const doc = {
  document_type: z.enum(['identity', 'address', 'photo', 'learner_licence', 'enrollment_form', 'signature', 'other']),
  file_name: text(255), storage_key: text(500).refine((value) => !value.includes('://')),
  mime_type: optionalText(100), expiry_date: date.nullish(),
};

export const documentRegisterBody = z.strictObject(doc);

export const documentReviewBody = z.strictObject({
  status: z.enum(['verified', 'rejected']),
});

export const enrollmentActivateBody = emptyBody;
