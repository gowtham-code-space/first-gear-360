import express from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { commandController } from '../../shared/school/school.controller.js';
import { params } from '../../shared/school/school.validation.js';
import { vehicleBreakdownBody } from '../fleet/fleet.validation.js';
import { lessonAssessmentBody } from '../learning/learning.validation.js';
import { documentMediaTypes, fileBytesSchema, uploadLimit, vehicleUploadQuery } from '../documents/documents.validation.js';
import * as controller from './instructor.controller.js';
import * as service from './instructor.service.js';

export const lessonBody = z.strictObject({
  action: z.enum(['start', 'complete', 'no_show']).optional(),
  notes: z.string().trim().max(3000).optional(),
}).refine((v) => v.action || v.notes !== undefined, 'Specify a lesson action or notes');

export function instructorRouter() {
  const router = express.Router();
  router.use(controller.requireInstructor);
  router.get('/workspace', controller.getWorkspace);
  router.post('/lessons/:id/status', validate({ params, body: lessonBody }),
    commandController('instructor-lesson', service.recordLesson));
  router.post('/lessons/:id/assessment', validate({ params, body: lessonAssessmentBody }),
    commandController('instructor-assessment', service.assess));
  router.post('/lessons/:id/breakdowns', validate({ params, body: vehicleBreakdownBody }),
    commandController('instructor-breakdown', service.reportBreakdown, 201));
  router.patch('/breakdowns/:id', validate({ params, body: vehicleBreakdownBody }),
    commandController('instructor-report-edit', service.editReport));
  router.post('/breakdowns/:id/file',
    express.raw({ type: documentMediaTypes, limit: uploadLimit, inflate: false }),
    validate({ params, query: z.strictObject({ file_name: vehicleUploadQuery.shape.file_name }), body: fileBytesSchema }),
    controller.upload);
  router.get('/breakdowns/:id/file', validate({ params }), controller.download);
  return router;
}
