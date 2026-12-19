import { z } from 'zod';

export const sessionParamsSchema = z.object({
  sessionId: z.string().trim().min(1, 'sessionId is required'),
});
