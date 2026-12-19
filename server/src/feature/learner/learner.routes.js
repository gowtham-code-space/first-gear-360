import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { bookedCourseScope, coursesResource } from '../admissions/admissions.model.js';
import { learnerPracticeScope, practiceTestsResource } from '../learning/learning.model.js';
import { extraLesson, policy, search } from './learner.controller.js';
import { learnerSearchQuery, requestExtraLessonBody } from './learner.validation.js';

export function registerLearner({ router, browse, command, searchLimiter }) {
  browse('/learner/courses', 'learning.read_own', { ...coursesResource, scope: bookedCourseScope });
  browse('/learner/practice-tests', 'learning.read_own', { ...practiceTestsResource, scope: learnerPracticeScope });
  router.get('/learner/search', requirePermission('learning.read_own'), searchLimiter,
    validate({ query: learnerSearchQuery }), search);
  router.get('/learner/policy', requirePermission('learning.read_own'), policy);
  command('/enrollments/:id/extra-lessons', 'learning.read_own', requestExtraLessonBody, extraLesson);
}
