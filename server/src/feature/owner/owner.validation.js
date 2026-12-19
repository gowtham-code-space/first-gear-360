import { z } from 'zod';

export const ownerSearchQuery = z.strictObject({ q: z.string().trim().min(2).max(100) });
