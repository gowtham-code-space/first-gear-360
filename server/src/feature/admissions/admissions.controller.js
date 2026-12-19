import * as service from './admissions.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const operatingHours = commandController('operating-hours', service.operatingHours);
export const enquiryNote = commandController('enquiry-note', service.enquiryNote, 201);
export const learnerEligibility = commandController('learner-eligibility', service.learnerEligibility);
export const enrollmentCreate = commandController('enrollment-create', service.enrollmentCreate, 201);
export const documentRegister = commandController('document-register', service.documentRegister, 201);
export const documentReview = commandController('document-review', service.documentReview);
export const enrollmentActivate = commandController('enrollment-activate', service.enrollmentActivate);
