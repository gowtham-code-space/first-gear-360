import { prisma } from '../../config/prisma.js';
import { empty, one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

function instructorScope(actor) {
  return actor.permissions.has('school.manage') ? empty : sql`AND instructor_id IN (
    SELECT id FROM instructors WHERE user_id = ${actor.userId}
  )`;
}

export const skillsResource = { table: 'skills' };

const assessmentScope = (actor) => actor.permissions.has('learning.record')
  ? instructorScope(actor)
  : sql`AND lesson_id IN (SELECT id FROM lessons WHERE TRUE
      ${ownedLearnerScope(actor, 'learning.record')})`;

export const assessmentsResource = {
  table: 'lesson_assessments',
  projection: sql`lesson_assessments.*,
    (SELECT full_name FROM instructors WHERE id = lesson_assessments.instructor_id) AS instructor_name`,
  scope: assessmentScope,
};

export const skillRatingsResource = {
  table: 'skill_ratings',
  scope: (actor) => sql`AND assessment_id IN (
      SELECT id FROM lesson_assessments WHERE TRUE ${assessmentScope(actor)}
    )`,
};

function practiceCurriculumScope(actor) {
  return sql`AND (EXISTS (
    SELECT 1 FROM enrollments e JOIN course_components component ON component.course_id = e.course_id
    WHERE e.status = 'active' AND component.component_type IN ('theory', practice_tests.category)
      ${ownedLearnerScope(actor, undefined, 'learner_id')}
  ) OR id IN (
    SELECT practice_test_id FROM practice_attempts WHERE TRUE ${ownedLearnerScope(actor)}
  ))`;
}

export const learnerPracticeScope = (actor) => sql`AND is_active = TRUE
  AND EXISTS (SELECT 1 FROM practice_test_questions WHERE practice_test_id = practice_tests.id)
  ${practiceCurriculumScope(actor)}`;

export const practiceTestsResource = {
  table: 'practice_tests',
  search: ['title'],
  scope: (actor) => actor.permissions.has('school.manage') ? empty :
    actor.permissions.has('learning.record') ? sql`AND is_active = TRUE` : learnerPracticeScope(actor),
};

export function findLearnerPracticeTest(db, actor, testId) {
  return one(db, sql`SELECT id, duration_minutes FROM practice_tests
    WHERE id = ${testId} ${learnerPracticeScope(actor)} FOR UPDATE`);
}

export const questionsResource = { table: 'questions', search: ['question_text'] };

export const questionOptionsResource = { table: 'question_options' };

export const practiceTestQuestionsResource = { table: 'practice_test_questions' };

export const practiceAttemptsResource = {
  table: 'practice_attempts',
  projection: sql`practice_attempts.*,
    (SELECT title FROM practice_tests WHERE id = practice_attempts.practice_test_id) AS test_title`,
  scope: (actor) => ownedLearnerScope(actor, 'school.manage'),
};

export function listAttemptQuestions(actor, attempt) {
  return prisma.$queryRaw(sql`SELECT q.id AS question_id, q.question_text, q.image_storage_key, tq.marks,
      o.id AS option_id, o.option_text, o.display_order AS option_order
      FROM practice_test_questions tq JOIN questions q ON q.id = tq.question_id
      JOIN question_options o ON o.question_id = q.id
      WHERE tq.practice_test_id = ${attempt.practice_test_id}
      ORDER BY tq.display_order, o.display_order`);
}

export const feedbackResource = {
  table: 'feedback',
  projection: sql`feedback.*, (SELECT full_name FROM instructors WHERE id = feedback.instructor_id) AS instructor_name`,
  scope: (actor) => {
    if (actor.permissions.has('admissions.manage')) return empty;
    if (actor.permissions.has('learning.record') && actor.permissions.has('learning.read_own')) {
      return sql`AND (instructor_id IN (
        SELECT id FROM instructors WHERE user_id = ${actor.userId}
      ) OR learner_id IN (
        SELECT id FROM learners WHERE user_id = ${actor.userId} AND status = 'active'
      ))`;
    }
    if (actor.permissions.has('learning.record')) return instructorScope(actor);
    return ownedLearnerScope(actor, 'school.manage');
  },
};

export function findAttemptUsingQuestion(db, questionId) {
  return one(db, sql`SELECT a.id FROM practice_attempts a JOIN practice_test_questions q
    ON q.practice_test_id = a.practice_test_id
    WHERE q.question_id = ${questionId} LIMIT 1`);
}

export function listAttemptReview(db, attempt) {
  return db.$queryRaw(sql`SELECT q.id AS question_id, q.question_text, q.explanation, answer.is_correct,
      answer.marks_awarded, test_question.marks AS maximum_marks, selected.id AS selected_option_id,
      selected.option_text AS selected_option, correct.id AS correct_option_id, correct.option_text AS correct_option
    FROM practice_answers answer
    JOIN questions q ON q.id = answer.question_id
    JOIN practice_test_questions test_question ON test_question.question_id = q.id AND test_question.practice_test_id = ${attempt.practice_test_id}
    LEFT JOIN question_options selected ON selected.question_id = q.id AND selected.id = answer.selected_option_id
    LEFT JOIN question_options correct ON correct.question_id = q.id AND correct.is_correct = TRUE
    WHERE answer.attempt_id = ${attempt.id}
    ORDER BY test_question.display_order, q.id`);
}

export function findCompletedLessonWithInstructor(db, enrollmentId, instructorId) {
  return one(db, sql`SELECT id FROM lessons WHERE enrollment_id = ${enrollmentId} AND instructor_id = ${instructorId} AND status = 'completed' LIMIT 1`);
}
