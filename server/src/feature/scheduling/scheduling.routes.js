import {
  instructorsCreateBody,
  instructorsEditBody,
  instructorShiftBody,
  instructorLeaveBody,
  instructorAttendanceCreateBody,
  lessonBookBody,
  learnerSlotsQuery,
  lessonRescheduleBody,
  lessonStatusBody,
} from './scheduling.validation.js';
import {
  instructorsResource,
  instructorShiftsResource,
  instructorLeavesResource,
  instructorAttendanceResource,
  lessonsResource,
} from './scheduling.model.js';
import * as controllers from './scheduling.controller.js';

const calendar = 'calendar.manage';

const staffRead = [calendar, 'learning.record', 'learning.read_own'];

export function registerScheduling({ router, catalog, browse, command }) {
  catalog('/instructors', 'school.manage', instructorsResource, {
    create: instructorsCreateBody,
    edit: instructorsEditBody,
    read: ['school.manage', calendar, 'finance.manage'],
  });
  browse('/instructor-shifts', calendar, instructorShiftsResource);
  browse('/instructor-leaves', calendar, instructorLeavesResource);
  command('/instructor-shifts', calendar, instructorShiftBody, controllers.instructorShift);
  command('/instructor-leaves', calendar, instructorLeaveBody, controllers.instructorLeave);
  catalog('/instructor-attendance', 'school.manage', instructorAttendanceResource, {
    create: instructorAttendanceCreateBody,
    read: ['school.manage', calendar, 'finance.manage'],
  });
  browse('/lessons', staffRead, lessonsResource);
  router.get('/lesson-resources', requirePermission(calendar, 'learning.read_own'), controllers.bookingResources);
  router.get('/lesson-slots', requirePermission('learning.read_own'),
    validate({ query: learnerSlotsQuery }), controllers.learnerSlots);
  router.get('/enrollments/:id/lesson-credits',
    requirePermission(calendar, 'admissions.manage', 'learning.read_own'),
    validate({ params }), controllers.creditBalance);
  command('/lessons', [calendar, 'learning.read_own'], lessonBookBody, controllers.lessonBook);
  command('/lessons/:id/reschedule', [calendar, 'learning.read_own'], lessonRescheduleBody, controllers.lessonReschedule);
  command('/lessons/:id/status', [calendar, 'learning.record', 'learning.read_own'], lessonStatusBody, controllers.lessonStatus);
}
import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { params } from '../../shared/school/school.validation.js';
