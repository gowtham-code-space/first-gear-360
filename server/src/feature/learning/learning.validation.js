import { z } from 'zod';
import { id, smallInt, text } from '../../shared/school/school.validation.js';
import { patch } from '../../shared/school/school.validation.js';

const categories = ['road_signs', 'traffic_signals', 'road_safety', 'traffic_rules'];

const percent = z.number().int().min(0).max(100);

export const skillsCreateBody = z.strictObject({ code: text(50), name: text(100) });

export const skillsEditBody = patch({ name: text(100), is_active: z.boolean() });

export const lessonAssessmentBody = z.strictObject({
  feedback: text(3000).optional(), improvement_areas: text(3000).optional(), next_lesson_focus: text(3000).optional(),
  readiness: z.enum(['needs_practice', 'progressing', 'ready_for_review']),
  ratings: z.array(z.strictObject({ skill_id: id, rating: percent, remarks: text(500).optional() })).min(1).max(40),
});

export const practiceTestsCreateBody = z.strictObject({ title: text(150), category: z.enum([...categories, 'mixed']), duration_minutes: smallInt.min(1).nullish(),
    passing_score: percent, is_active: z.boolean().optional() });

export const practiceTestEditBody = patch({
  title: text(150), category: z.enum([...categories, 'mixed']), duration_minutes: smallInt.min(1).nullable(),
  passing_score: percent, is_active: z.boolean(),
});

export const questionCreateBody = z.strictObject({
  category: z.enum(categories), question_text: text(4000), explanation: text(4000).optional(),
  options: z.array(text(1000)).min(2).max(8), correct_option: z.number().int().min(0).max(7),
}).refine((body) => body.correct_option < body.options.length && new Set(body.options).size === body.options.length);

export const testQuestionAddBody = z.strictObject({
  question_id: id, display_order: smallInt.min(1), marks: smallInt.min(1).default(1),
});

export const practiceStartBody = z.strictObject({});

export const practiceSubmitBody = z.strictObject({
  answers: z.array(z.strictObject({ question_id: id, option_id: id })).max(200),
});

export const feedbackCreateBody = z.strictObject({
  rating: z.number().int().min(1).max(5), comment: text(3500).optional(), instructor_id: id.optional(),
});

export const feedbackReviewBody = z.strictObject({ status: z.enum(['reviewed', 'archived']).default('reviewed') });
