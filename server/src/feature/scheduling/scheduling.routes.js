import {
  instructorsCreateBody,
  instructorsEditBody,
  instructorShiftBody,
  instructorLeaveBody,
  instructorAttendanceCreateBody,
  lessonBookBody,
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

const staffRead = [calendar, 'learning.record', 'learning.read_own', 'learning.read_authorized'];

export function registerScheduling({ catalog, browse, command }) {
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
  command('/lessons', calendar, lessonBookBody, controllers.lessonBook);
  command('/lessons/:id/reschedule', calendar, lessonRescheduleBody, controllers.lessonReschedule);
  command('/lessons/:id/status', [calendar, 'learning.record'], lessonStatusBody, controllers.lessonStatus);
}
