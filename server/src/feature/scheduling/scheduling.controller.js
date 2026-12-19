import * as service from './scheduling.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const instructorShift = commandController('instructor-shift', service.instructorShift, 201);
export const instructorLeave = commandController('instructor-leave', service.instructorLeave, 201);
export const lessonBook = commandController('lesson-book', service.bookLesson, 201);
export const lessonReschedule = commandController('lesson-reschedule', service.lessonReschedule, 201);
export const lessonStatus = commandController('lesson-status', service.lessonStatus);
