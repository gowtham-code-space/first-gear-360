import { sendSuccess } from '../../utils/response.js';
import { commandController } from '../../shared/school/school.controller.js';
import { readLearnerPolicy, requestExtraLesson, searchLearnerRecords } from './learner.service.js';

export async function search(req, res) {
  const data = await searchLearnerRecords(req.membership, req.validated.query.q);
  sendSuccess(res, { data });
}

export const extraLesson = commandController('learner-extra-lesson', requestExtraLesson, 201);

export async function policy(_req, res) {
  sendSuccess(res, { data: await readLearnerPolicy() });
}
