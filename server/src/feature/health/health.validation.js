import { z } from 'zod';

const service = z.string();
const uptimeSeconds = z.number().int().nonnegative();

export const livenessSchema = z.object({
  status: z.literal('ok'),
  service,
  environment: z.enum(['development', 'test', 'production']),
  uptimeSeconds,
  timestamp: z.iso.datetime(),
});

export const readinessSchema = z.object({
  ready: z.boolean(),
  service,
  uptimeSeconds,
  checks: z.object({
    database: z.discriminatedUnion('status', [
      z.object({ status: z.literal('disabled') }),
      z.object({ status: z.literal('up') }),
      z.object({ status: z.literal('down'), error: z.string() }),
    ]),
  }),
});
