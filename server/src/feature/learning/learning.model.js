import { prisma } from '../../config/prisma.js';
import { empty, sql } from '../../db/repository.js';
import { learnerScope } from '../../shared/school/school.model.js';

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
  scope: (actor) => learnerScope(actor, 'school.manage', 'can_view_progress'),
};
