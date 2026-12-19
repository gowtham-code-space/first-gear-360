import { prisma } from '../../config/prisma.js';
import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';
import { listAttemptQuestions } from './learning.model.js';

export async function lessonAssessment(db, actor, body, lessonId) {
  const lesson = await requireRow(db, 'lessons', actor.tenantId, lessonId, true);
  if (lesson.status !== 'completed' || !lesson.instructor_id) throw ApiError.conflict('Complete the lesson before recording progress');
  const instructor = await requireRow(db, 'instructors', actor.tenantId, lesson.instructor_id);
  if (!actor.permissions.has('school.manage') && instructor.user_id !== actor.userId) throw ApiError.forbidden();
  const { ratings, ...details } = body;
  if (new Set(ratings.map((rating) => rating.skill_id)).size !== ratings.length) throw ApiError.conflict('Rate each skill once');
  const assessmentId = await insert(db, 'lesson_assessments', {
    tenant_id: actor.tenantId, lesson_id: lessonId, instructor_id: instructor.id, ...details,
  });
  for (const rating of ratings) {
    const skill = await requireRow(db, 'skills', actor.tenantId, BigInt(rating.skill_id));
    if (!skill.is_active) throw ApiError.conflict('Only active skills may be rated');
    await insert(db, 'skill_ratings', { tenant_id: actor.tenantId, assessment_id: assessmentId, ...rating });
  }
  await audit(db, actor, 'lesson_assessments', assessmentId, 'create');
  return { id: assessmentId };
}

export async function questionCreate(db, actor, body) {
  const { options, correct_option, ...question } = body;
  const questionId = await insert(db, 'questions', { tenant_id: actor.tenantId, ...question });
  for (const [index, option] of options.entries()) {
    await insert(db, 'question_options', {
      tenant_id: actor.tenantId, question_id: questionId, option_text: option,
      display_order: index + 1, is_correct: index === correct_option,
    });
  }
  return { id: questionId };
}

export async function testQuestionAdd(db, actor, body, testId) {
  await requireRow(db, 'practice_tests', actor.tenantId, testId, true);
  const used = await one(db, sql`SELECT id FROM practice_attempts WHERE tenant_id = ${actor.tenantId} AND practice_test_id = ${testId} LIMIT 1`);
  if (used) throw ApiError.conflict('A test with attempts must be versioned as a new test before changing questions');
  const question = await requireRow(db, 'questions', actor.tenantId, BigInt(body.question_id));
  if (!question.is_active) throw ApiError.conflict('Question is inactive');
  return { id: await insert(db, 'practice_test_questions', { tenant_id: actor.tenantId, practice_test_id: testId, ...body }) };
}

export async function practiceStart(db, actor, _body, testId) {
  const test = await requireRow(db, 'practice_tests', actor.tenantId, testId, true);
  const profile = await one(db, sql`SELECT id FROM learners WHERE tenant_id = ${actor.tenantId}
    AND user_id = ${actor.userId} AND status = 'active'`);
  if (!profile) throw ApiError.forbidden('An active learner profile is required');
  const question = await one(db, sql`SELECT id FROM practice_test_questions WHERE tenant_id = ${actor.tenantId} AND practice_test_id = ${testId} LIMIT 1`);
  if (!test.is_active || !question) throw ApiError.conflict('Practice test is unavailable');
  const previous = await one(db, sql`SELECT id, started_at FROM practice_attempts WHERE tenant_id = ${actor.tenantId}
    AND learner_id = ${profile.id} AND practice_test_id = ${testId} AND status = 'in_progress' LIMIT 1 FOR UPDATE`);
  if (previous) {
    if (!test.duration_minutes || Date.now() - previous.started_at.getTime() <= test.duration_minutes * 60000) {
      return { id: previous.id };
    }
    await update(db, 'practice_attempts', actor.tenantId, previous.id, { status: 'abandoned' });
  }
  return { id: await insert(db, 'practice_attempts', {
    tenant_id: actor.tenantId, learner_id: profile.id, practice_test_id: testId, started_at: new Date(),
  }) };
}

const ownAttempt = async (db, actor, attemptId, lock = false) => {
  const attempt = await requireRow(db, 'practice_attempts', actor.tenantId, attemptId, lock);
  const profile = await requireRow(db, 'learners', actor.tenantId, attempt.learner_id);
  if (profile.user_id !== actor.userId || profile.status !== 'active') throw ApiError.notFound('Practice attempt not found');
  return attempt;
};

export async function getPracticeQuestions(actor, attemptId) {
  const attempt = await ownAttempt(prisma, actor, attemptId);
  return listAttemptQuestions(actor, attempt);
}

export async function practiceSubmit(db, actor, body, attemptId) {
  const attempt = await ownAttempt(db, actor, attemptId, true);
  const test = await requireRow(db, 'practice_tests', actor.tenantId, attempt.practice_test_id);
  const now = new Date();
  if (attempt.status !== 'in_progress' || (test.duration_minutes && now - attempt.started_at > test.duration_minutes * 60000)) {
    throw ApiError.conflict('Practice attempt is closed or has expired');
  }
  const selected = new Map(body.answers.map((answer) => [answer.question_id, answer.option_id]));
  if (selected.size !== body.answers.length) throw ApiError.conflict('Answer each question once');
  const questions = await db.$queryRaw(sql`SELECT question_id, marks FROM practice_test_questions
    WHERE tenant_id = ${actor.tenantId} AND practice_test_id = ${test.id}`);
  let obtained = 0;
  let maximum = 0;
  for (const question of questions) {
    const key = String(question.question_id);
    const choice = selected.get(key);
    let correct = false;
    if (choice) {
      const option = await requireRow(db, 'question_options', actor.tenantId, BigInt(choice));
      if (option.question_id !== question.question_id) throw ApiError.conflict('Option belongs to a different question');
      correct = Boolean(option.is_correct);
      selected.delete(key);
    }
    const points = Number(question.marks);
    maximum += points;
    if (correct) obtained += points;
    await insert(db, 'practice_answers', {
      tenant_id: actor.tenantId, attempt_id: attemptId, question_id: question.question_id,
      selected_option_id: choice ?? null, is_correct: correct, marks_awarded: correct ? points : 0,
    });
  }
  if (!maximum || selected.size) throw ApiError.conflict('Answers must belong to this test');
  const score = obtained * 100 / maximum;
  const passed = score >= test.passing_score;
  await update(db, 'practice_attempts', actor.tenantId, attemptId, {
    status: 'submitted', submitted_at: now, marks_obtained: obtained, maximum_marks: maximum,
    score_percent: score.toFixed(2), passed,
  });
  return { id: attemptId, score_percent: score.toFixed(2), passed };
}

export async function feedbackCreate(db, actor, body, enrollmentId) {
  await lockTenant(db, actor.tenantId);
  const enrollment = await requireRow(db, 'enrollments', actor.tenantId, enrollmentId);
  const profile = await requireRow(db, 'learners', actor.tenantId, enrollment.learner_id);
  if (profile.user_id !== actor.userId || profile.status !== 'active') throw ApiError.notFound('Enrolment not found');
  if (!['active', 'completed'].includes(enrollment.status)) throw ApiError.conflict('Enrolment is unavailable for feedback');
  return { id: await insert(db, 'feedback', {
    tenant_id: actor.tenantId, learner_id: profile.id, enrollment_id: enrollmentId, ...body,
  }) };
}
