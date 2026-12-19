import { z } from 'zod';

export const loginIntentSchema = z.strictObject({
  portal: z.enum(['learner', 'owner', 'other']),
  mode: z.enum(['signin', 'signup']),
}).refine(({ portal, mode }) => portal !== 'other' || mode === 'signin', {
  message: 'Other accounts use sign-in only',
  path: ['mode'],
});

export const signupSchema = z.strictObject({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  email: z.string().trim().email('Enter a valid email address').max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  portal: z.enum(['learner', 'owner']),
});

export const loginSchema = z.strictObject({
  email: z.string().trim().email('Enter a valid email address').max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required').max(128),
  portal: z.enum(['learner', 'owner', 'other']).optional(),
});

export const sessionParamsSchema = z.object({
  sessionId: z.uuid(),
});
