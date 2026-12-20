import * as service from './scheduling.service.js';
import { commandController } from '../../shared/school/school.controller.js';
import { sendSuccess } from '../../utils/response.js';

export const instructorShift = commandController('instructor-shift', service.instructorShift, 201);
export const instructorLeave = commandController('instructor-leave', service.instructorLeave, 201);
export const lessonBook = commandController('lesson-book', service.bookRequestedLesson, 201);
export const lessonReschedule = commandController('lesson-reschedule', service.lessonReschedule, 201);
export const lessonStatus = commandController('lesson-status', service.lessonStatus);

export async function creditBalance(req, res) {
  const data = await service.getCreditBalance(req.membership, BigInt(req.validated.params.id));
  sendSuccess(res, { data });
}

export async function bookingResources(req, res) {
  const data = await service.getBookingResources(req.membership);
  sendSuccess(res, { data });
}

export async function learnerSlots(req, res) {
  sendSuccess(res, { data: await service.getLearnerSlots(req.membership, req.validated.query) });
}
