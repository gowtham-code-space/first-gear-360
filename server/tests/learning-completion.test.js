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
    const course = await one(db, sql`SELECT id FROM courses LIMIT 1`);
    const unique = randomUUID();
    const userId = await insert(db, 'users', {
      full_name: 'Review fixture', email: `${unique}@example.invalid`, is_active: true,
    });
    const learnerId = await insert(db, 'learners', {
      user_id: userId, learner_code: unique, full_name: 'Review fixture',
    });
    const enrollmentId = await insert(db, 'enrollments', {
      learner_id: learnerId, course_id: course.id, enrollment_code: unique,
      agreed_price: '100.00', included_lessons: 1, lesson_duration_minutes: 45, status: 'active',
      documents_status: 'verified', signed_at: new Date(),
    });
    const staff = { userId, permissions: new Set(['school.manage']) };
    const learner = { ...staff, permissions: new Set(['learning.read_own']) };
    const testId = await insert(db, 'practice_tests', {
      title: 'Review fixture', category: 'road_signs', passing_score: 60,
    });
    const question = { category: 'road_signs', question_text: 'Stop sign?', options: ['Stop', 'Go'], correct_option: 0 };
    const { id: questionId } = await questionCreate(db, staff, question);
    await questionEdit(db, staff, { ...question, explanation: 'Drivers must stop.' }, questionId);
    await testQuestionAdd(db, staff, { question_id: String(questionId), display_order: 1, marks: 1 }, testId);
    await db.$executeRaw(sql`UPDATE enrollments SET status = 'draft' WHERE id = ${enrollmentId}`);
    await assert.rejects(practiceStart(db, learner, {}, testId), { statusCode: 404 });
    await db.$executeRaw(sql`UPDATE enrollments SET status = 'active' WHERE id = ${enrollmentId}`);
    const { id: attemptId } = await practiceStart(db, learner, {}, testId);
    await assert.rejects(getPracticeReview(learner, attemptId, db), { statusCode: 409 });
    await assert.rejects(questionEdit(db, staff, question, questionId), { statusCode: 409 });
    const selected = await one(db, sql`SELECT id FROM question_options WHERE question_id = ${questionId} AND is_correct = TRUE`);
    await practiceSubmit(db, learner, { answers: [{ question_id: String(questionId), option_id: String(selected.id) }] }, attemptId);
    const review = await getPracticeReview(learner, attemptId, db);
    assert.equal(review.answers[0].correct_option, 'Stop');
    assert.equal(review.answers[0].explanation, 'Drivers must stop.');
    await assert.rejects(getPracticeReview({ ...learner, userId: 0n }, attemptId, db), { statusCode: 404 });
    const instructor = await one(db, sql`SELECT id FROM instructors LIMIT 1`);
    const reviewBody = { rating: 5, instructor_id: String(instructor.id) };
    await assert.rejects(feedbackCreate(db, learner, { rating: 5 }, enrollmentId), { statusCode: 409 });
    await assert.rejects(feedbackCreate(db, learner, reviewBody, enrollmentId), { statusCode: 409 });
    await insert(db, 'lessons', {
      enrollment_id: enrollmentId, learner_id: learnerId, instructor_id: instructor.id,
      lesson_type: 'practical', starts_at: new Date('2026-12-01T06:00:00Z'),
      ends_at: new Date('2026-12-01T06:45:00Z'), status: 'completed',
    });
    const feedback = await feedbackCreate(db, learner, reviewBody, enrollmentId);
    assert.equal((await feedbackReview(db, staff, { status: 'reviewed' }, feedback.id)).status, 'reviewed');
    throw rollback;
  }, { timeout: 60000 }), { message: rollback.message });
});

test.after(async () => prisma.$disconnect());
