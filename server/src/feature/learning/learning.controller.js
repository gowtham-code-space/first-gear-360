import { sendSuccess } from '../../utils/response.js';
import { getPracticeQuestions } from './learning.service.js';
import * as service from './learning.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const lessonAssessment = commandController('lesson-assessment', service.lessonAssessment, 201);
export const questionCreate = commandController('question-create', service.questionCreate, 201);
export const questionEdit = commandController('question-edit', service.questionEdit);
export const practiceTestEdit = commandController('practice-test-edit', service.practiceTestEdit);
export const testQuestionAdd = commandController('test-question-add', service.testQuestionAdd, 201);
export const practiceStart = commandController('practice-start', service.practiceStart, 201);

export async function practiceQuestions(req, res) {
  const data = await getPracticeQuestions(req.membership, BigInt(req.validated.params.id));
  sendSuccess(res, { data });
}

export const practiceSubmit = commandController('practice-submit', service.practiceSubmit);
export const feedbackCreate = commandController('feedback-create', service.feedbackCreate, 201);
export const feedbackReview = commandController('feedback-review', service.feedbackReview);

export async function practiceReview(req, res) {
  const data = await service.getPracticeReview(req.membership, BigInt(req.validated.params.id));
  sendSuccess(res, { data });
}
