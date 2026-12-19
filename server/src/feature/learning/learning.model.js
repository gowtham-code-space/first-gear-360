import { prisma } from '../../config/prisma.js';
import { empty, one, sql } from '../../db/repository.js';
import { learnerScope, ownedLearnerScope } from '../../shared/school/school.model.js';

function instructorScope(actor) {
  return actor.permissions.has('school.manage') ? empty : sql`AND instructor_id IN (
    SELECT id FROM instructors WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId}
  )`;
}

export const skillsResource = { table: 'skills' };

const assessmentScope = (actor) => actor.permissions.has('learning.record')
  ? instructorScope(actor)
  : sql`AND lesson_id IN (SELECT id FROM lessons WHERE tenant_id = ${actor.tenantId}
      ${learnerScope(actor, 'learning.record', 'can_view_progress')})`;

export const assessmentsResource = { table: 'lesson_assessments', scope: assessmentScope };

export const skillRatingsResource = {
  table: 'skill_ratings',
  scope: (actor) => sql`AND assessment_id IN (
      SELECT id FROM lesson_assessments WHERE tenant_id = ${actor.tenantId} ${assessmentScope(actor)}
    )`,
};

export const practiceTestsResource = {
  table: 'practice_tests',
  search: ['title'],
  scope: (actor) => actor.permissions.has('school.manage') ? empty : sql`AND is_active = TRUE`,
};

export const questionsResource = { table: 'questions', search: ['question_text'] };

export const questionOptionsResource = { table: 'question_options' };

export const practiceTestQuestionsResource = { table: 'practice_test_questions' };

export const practiceAttemptsResource = {
  table: 'practice_attempts',
  scope: (actor) => learnerScope(actor, 'school.manage', 'can_view_progress'),
};

export function listAttemptQuestions(actor, attempt) {
  return prisma.$queryRaw(sql`SELECT q.id AS question_id, q.question_text, q.image_storage_key, tq.marks,
      o.id AS option_id, o.option_text, o.display_order AS option_order
      FROM practice_test_questions tq JOIN questions q ON q.tenant_id = tq.tenant_id AND q.id = tq.question_id
      JOIN question_options o ON o.tenant_id = q.tenant_id AND o.question_id = q.id
      WHERE tq.tenant_id = ${actor.tenantId} AND tq.practice_test_id = ${attempt.practice_test_id}
      ORDER BY tq.display_order, o.display_order`);
}

export const feedbackResource = {
  table: 'feedback',
  scope: (actor) => {
    if (actor.permissions.has('admissions.manage')) return empty;
    if (actor.permissions.has('learning.record') && actor.permissions.has('learning.read_own')) {
      return sql`AND (instructor_id IN (
        SELECT id FROM instructors WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId}
      ) OR learner_id IN (
        SELECT id FROM learners WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId} AND status = 'active'
      ))`;
    }
    if (actor.permissions.has('learning.record')) return instructorScope(actor);
    return ownedLearnerScope(actor, 'school.manage');
  },
};

export function findAttemptUsingQuestion(db, tenantId, questionId) {
  return one(db, sql`SELECT a.id FROM practice_attempts a JOIN practice_test_questions q
    ON q.tenant_id = a.tenant_id AND q.practice_test_id = a.practice_test_id
    WHERE a.tenant_id = ${tenantId} AND q.question_id = ${questionId} LIMIT 1`);
}

export function listAttemptReview(db, tenantId, attempt) {
  return db.$queryRaw(sql`SELECT q.id AS question_id, q.question_text, q.explanation, answer.is_correct,
      answer.marks_awarded, test_question.marks AS maximum_marks, selected.id AS selected_option_id,
      selected.option_text AS selected_option, correct.id AS correct_option_id, correct.option_text AS correct_option
    FROM practice_answers answer
    JOIN questions q ON q.tenant_id = answer.tenant_id AND q.id = answer.question_id
    JOIN practice_test_questions test_question ON test_question.tenant_id = q.tenant_id
      AND test_question.question_id = q.id AND test_question.practice_test_id = ${attempt.practice_test_id}
    LEFT JOIN question_options selected ON selected.tenant_id = q.tenant_id
      AND selected.question_id = q.id AND selected.id = answer.selected_option_id
    LEFT JOIN question_options correct ON correct.tenant_id = q.tenant_id
      AND correct.question_id = q.id AND correct.is_correct = TRUE
    WHERE answer.tenant_id = ${tenantId} AND answer.attempt_id = ${attempt.id}
    ORDER BY test_question.display_order, q.id`);
}

export function findCompletedLessonWithInstructor(db, tenantId, enrollmentId, instructorId) {
  return one(db, sql`SELECT id FROM lessons WHERE tenant_id = ${tenantId}
    AND enrollment_id = ${enrollmentId} AND instructor_id = ${instructorId} AND status = 'completed' LIMIT 1`);
}
