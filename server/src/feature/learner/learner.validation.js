import { z } from 'zod';

export const learnerSearchQuery = z.strictObject({ q: z.string().trim().min(2).max(100) });
export const requestExtraLessonBody = z.strictObject({});
