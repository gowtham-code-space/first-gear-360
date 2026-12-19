import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { prisma } from '../src/config/prisma.js';
import { insert, one, sql } from '../src/db/repository.js';
import {
  feedbackCreate,
  feedbackReview,
  getPracticeReview,
  practiceStart,
  practiceSubmit,
  questionCreate,
  questionEdit,
  testQuestionAdd,
} from '../src/feature/learning/learning.service.js';
import { questionCreateBody } from '../src/feature/learning/learning.validation.js';

test('question validation rejects a duplicate option or an out-of-range correct answer', () => {
  const question = { category: 'road_signs', question_text: 'What does this sign mean?' };
  assert.equal(questionCreateBody.safeParse({ ...question, options: ['Stop', 'Stop'], correct_option: 0 }).success, false);
  assert.equal(questionCreateBody.safeParse({ ...question, options: ['Stop', 'Go'], correct_option: 2 }).success, false);
});

test('TiDB preserves submitted practice reviews and supports feedback review', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const rollback = new Error('Roll back learning fixtures');
  await assert.rejects(prisma.$transaction(async (db) => {
    const tenant = await one(db, sql`SELECT id FROM tenants WHERE slug = 'firstgear-demo'`);
    const course = await one(db, sql`SELECT id FROM courses WHERE tenant_id = ${tenant.id} LIMIT 1`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      tenant_id: tenant.id, full_name: 'Review fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      tenant_id: tenant.id, user_id: userId, learner_code: unique, full_name: 'Review fixture',
    });
    const enrollmentId = await insert(db, 'enrollments', {
      tenant_id: tenant.id, learner_id: learnerId, course_id: course.id, enrollment_code: unique,
      agreed_price: '100.00', included_lessons: 1, lesson_duration_minutes: 45, status: 'active',
      documents_status: 'verified', signed_at: new Date(),
    });
    const staff = { tenantId: tenant.id, userId, permissions: new Set(['school.manage']) };
    const learner = { ...staff, permissions: new Set(['learning.read_own']) };
    const testId = await insert(db, 'practice_tests', {
      tenant_id: tenant.id, title: 'Review fixture', category: 'road_signs', passing_score: 60,
    });
    const question = { category: 'road_signs', question_text: 'Stop sign?', options: ['Stop', 'Go'], correct_option: 0 };
    const { id: questionId } = await questionCreate(db, staff, question);
    await questionEdit(db, staff, { ...question, explanation: 'Drivers must stop.' }, questionId);
    await testQuestionAdd(db, staff, { question_id: String(questionId), display_order: 1, marks: 1 }, testId);
    const { id: attemptId } = await practiceStart(db, learner, {}, testId);
    await assert.rejects(getPracticeReview(learner, attemptId, db), { statusCode: 409 });
    await assert.rejects(questionEdit(db, staff, question, questionId), { statusCode: 409 });
    const selected = await one(db, sql`SELECT id FROM question_options WHERE tenant_id = ${tenant.id}
      AND question_id = ${questionId} AND is_correct = TRUE`);
    await practiceSubmit(db, learner, { answers: [{ question_id: String(questionId), option_id: String(selected.id) }] }, attemptId);
    const review = await getPracticeReview(learner, attemptId, db);
    assert.equal(review.answers[0].correct_option, 'Stop');
    assert.equal(review.answers[0].explanation, 'Drivers must stop.');
    await assert.rejects(getPracticeReview({ ...learner, userId: 0n }, attemptId, db), { statusCode: 404 });
    const feedback = await feedbackCreate(db, learner, { rating: 5 }, enrollmentId);
    assert.equal((await feedbackReview(db, staff, { status: 'reviewed' }, feedback.id)).status, 'reviewed');
    throw rollback;
  }, { timeout: 30000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
