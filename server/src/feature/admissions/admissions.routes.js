import {
  coursesCreateBody,
  coursesEditBody,
  courseComponentsCreateBody,
  settingsEditBody,
  operatingHoursBody,
  enquiriesCreateBody,
  enquiriesEditBody,
  enquiryNoteBody,
  learnersCreateBody,
  learnersEditBody,
  learnerEligibilityBody,
  enrollmentCreateBody,
  documentRegisterBody,
  documentReviewBody,
  enrollmentActivateBody,
} from './admissions.validation.js';
import {
  coursesResource,
  courseComponentsResource,
  settingsResource,
  operatingHoursResource,
  enquiriesResource,
  enquiryNotesResource,
  learnersResource,
  enrollmentsResource,
  learnerDocumentsResource,
} from './admissions.model.js';
import * as controllers from './admissions.controller.js';

const admissions = 'admissions.manage';

const school = 'school.manage';

const calendar = 'calendar.manage';

const learning = 'learning.record';

export function registerAdmissions({ catalog, browse, command }) {
  catalog('/courses', school, coursesResource, {
    create: coursesCreateBody,
    edit: coursesEditBody,
    read: [school, admissions, calendar, learning, 'learning.read_own', 'learning.read_authorized'],
  });
  catalog('/course-components', school, courseComponentsResource, {
    create: courseComponentsCreateBody,
    read: [school, admissions, calendar, 'learning.read_own'],
  });
  catalog('/settings', school, settingsResource, { edit: settingsEditBody });
  browse('/operating-hours', [school, calendar, learning, 'learning.read_own'], operatingHoursResource);
  command('/operating-hours', school, operatingHoursBody, controllers.operatingHours);
  catalog('/enquiries', admissions, enquiriesResource, { create: enquiriesCreateBody, edit: enquiriesEditBody });
  browse('/enquiry-notes', admissions, enquiryNotesResource);
  command('/enquiries/:id/notes', admissions, enquiryNoteBody, controllers.enquiryNote);
  catalog('/learners', admissions, learnersResource, {
    create: learnersCreateBody, edit: learnersEditBody, read: [admissions, 'learning.read_own'],
  });
  command('/learners/:id/verify-eligibility', admissions, learnerEligibilityBody, controllers.learnerEligibility);
  browse('/enrollments', [admissions, 'learning.read_own'], enrollmentsResource);
  command('/enrollments', admissions, enrollmentCreateBody, controllers.enrollmentCreate);
  browse('/learner-documents', [admissions, 'learning.read_own'], learnerDocumentsResource);
  command('/enrollments/:id/documents', admissions, documentRegisterBody, controllers.documentRegister);
  command('/learner-documents/:id/review', admissions, documentReviewBody, controllers.documentReview);
  command('/enrollments/:id/activate', admissions, enrollmentActivateBody, controllers.enrollmentActivate);
}
