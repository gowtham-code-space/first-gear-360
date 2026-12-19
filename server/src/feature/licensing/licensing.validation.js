import { z } from 'zod';
import { date, datetime, id, text } from '../../shared/school/school.validation.js';

export const licenceCreateBody = z.strictObject({
  application_reference: text(100).optional(),
});

export const licenceDocumentsBody = z.strictObject({
  status: z.enum(['collected', 'verified', 'rejected']),
});

export const licenceIssueDemoBody = z.strictObject({
  learner_licence_reference: text(100), issued_on: date, expires_on: date,
});

export const rtoBookBody = z.strictObject({
  instructor_id: id, vehicle_id: id, starts_at: datetime, ends_at: datetime,
});

export const rtoResultBody = z.strictObject({
  result: z.enum(['passed', 'failed', 'cancelled', 'no_show']), remarks: text(3000).optional(),
});

export const licenceCompleteBody = z.strictObject({});
