import { z } from 'zod';

export const loginIntentSchema = z.strictObject({
  portal: z.enum(['learner', 'owner', 'other']).optional(),
  mode: z.enum(['signin', 'signup']).default('signin'),
}).refine(({ portal, mode }) => mode === 'signin' || portal === 'learner' || portal === 'owner', {
  message: 'Signup is only available for owner and learner accounts',
  path: ['portal'],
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
