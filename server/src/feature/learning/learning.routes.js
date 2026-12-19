import { requirePermission } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import { params } from '../../shared/school/school.validation.js';
import {
  skillsCreateBody,
  skillsEditBody,
  lessonAssessmentBody,
  practiceTestsCreateBody,
  questionCreateBody,
  testQuestionAddBody,
  practiceStartBody,
  practiceSubmitBody,
  feedbackCreateBody,
} from './learning.validation.js';
import {
  skillsResource,
  assessmentsResource,
  skillRatingsResource,
  practiceTestsResource,
  questionsResource,
  questionOptionsResource,
  practiceTestQuestionsResource,
  practiceAttemptsResource,
  feedbackResource,
} from './learning.model.js';
import * as controllers from './learning.controller.js';

const learning = 'learning.record';

const learner = 'learning.read_own';

const school = 'school.manage';

const readers = [learning, learner, 'learning.read_authorized'];

export function registerLearning({ router, catalog, browse, command }) {
  catalog('/skills', school, skillsResource, { create: skillsCreateBody, edit: skillsEditBody, read: readers });
  browse('/assessments', readers, assessmentsResource);
  browse('/skill-ratings', readers, skillRatingsResource);
  command('/lessons/:id/assessments', learning, lessonAssessmentBody, controllers.lessonAssessment);
  catalog('/practice-tests', school, practiceTestsResource, {
    create: practiceTestsCreateBody,
    read: [school, learning, learner],
  });
  browse('/questions', school, questionsResource);
  browse('/question-options', school, questionOptionsResource);
  browse('/practice-test-questions', school, practiceTestQuestionsResource);
  command('/questions', school, questionCreateBody, controllers.questionCreate);
  command('/practice-tests/:id/questions', school, testQuestionAddBody, controllers.testQuestionAdd);
  browse('/practice-attempts', [school, learner], practiceAttemptsResource);
  command('/practice-tests/:id/attempts', learner, practiceStartBody, controllers.practiceStart);
  router.get('/practice-attempts/:id/questions', requirePermission(learner), validate({ params }), controllers.practiceQuestions);
  command('/practice-attempts/:id/submit', learner, practiceSubmitBody, controllers.practiceSubmit);
  browse('/feedback', [school, learner], feedbackResource);
  command('/enrollments/:id/feedback', learner, feedbackCreateBody, controllers.feedbackCreate);
}
