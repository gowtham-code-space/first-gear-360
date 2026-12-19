import { z } from 'zod';
import { date, text } from '../../shared/school/school.validation.js';

export const uploadLimit = 2 * 1024 * 1024;
export const documentMediaTypes = ['application/pdf', 'image/jpeg', 'image/png'];

const fileName = text(255).refine((name) => !/[\\/:\p{Cc}]/u.test(name) && name !== '.' && name !== '..', {
  message: 'Provide a valid file name',
});

export const learnerUploadQuery = z.strictObject({
  file_name: fileName,
  document_type: z.enum(['identity', 'address', 'photo', 'learner_licence', 'enrollment_form', 'signature', 'other']),
  expiry_date: date.optional(),
});

export const vehicleUploadQuery = z.strictObject({
  file_name: fileName,
  document_type: z.enum(['registration', 'insurance', 'pollution', 'permit', 'fitness', 'other']),
  reference_number: text(100).optional(),
  issued_on: date.optional(),
  expires_on: date.optional(),
}).refine((body) => !body.issued_on || !body.expires_on || body.issued_on <= body.expires_on, {
  message: 'Expiry cannot precede the issue date',
  path: ['expires_on'],
});

export const fileBytesSchema = z.instanceof(Buffer).refine((bytes) => bytes.length > 0 && bytes.length <= uploadLimit, {
  message: 'Provide a file up to 2 MiB',
});
