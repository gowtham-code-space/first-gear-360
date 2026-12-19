import { z } from 'zod';

const numericId = z.string().regex(/^[1-9]\d{0,18}$/, 'Invalid numeric identifier');

const decimalMoney = z.union([z.number(), z.string()]).transform((val, ctx) => {
  const raw = typeof val === 'number' ? String(val) : val.trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) {
    ctx.addIssue({
      code: 'custom',
      message: 'Repair cost must be a non-negative decimal with up to 10 integer digits and 2 decimal places',
    });
    return z.NEVER;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    ctx.addIssue({
      code: 'custom',
      message: 'Repair cost must be a non-negative number',
    });
    return z.NEVER;
  }
  return Number(raw).toFixed(2);
});

const statusInput = z
  .enum([
    'available',
    'under_maintenance',
    'breakdown',
    'Available',
    'Under Maintenance',
    'Breakdown',
  ])
  .transform((val) => {
    const normalized = val.trim().toLowerCase().replace(/\s+/g, '_');
    return normalized;
  });

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const mechanicVehicleParams = z.strictObject({
  id: numericId,
});

export const mechanicMaintenanceParams = z.strictObject({
  id: numericId,
});

export const mechanicVehiclesQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  status: z
    .enum(['breakdown', 'under_maintenance', 'Breakdown', 'Under Maintenance'])
    .transform((v) => v.toLowerCase().replace(/\s+/g, '_'))
    .optional(),
  sort: z
    .enum(['name', 'status', 'reported_at', 'service_due_date'])
    .default('reported_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

export const mechanicRepairBody = z
  .strictObject({
    status: statusInput.optional(),
    repairCost: decimalMoney.optional(),
    repair_cost: decimalMoney.optional(),
    description: z.string().trim().min(1).max(3500).optional(),
    resolution: z.string().trim().min(1).max(3500).optional(),
    next_service_date: dateString.nullish(),
    next_service_odometer_km: decimalMoney.nullish(),
    reason: z.string().trim().max(255).optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.repairCost !== undefined ||
      data.repair_cost !== undefined ||
      data.description !== undefined ||
      data.resolution !== undefined ||
      data.next_service_date !== undefined ||
      data.next_service_odometer_km !== undefined,
    { message: 'At least one repair field must be provided' },
  );

export const mechanicCostBody = z.strictObject({
  repairCost: decimalMoney.optional(),
  repair_cost: decimalMoney.optional(),
  description: z.string().trim().max(255).optional(),
  reason: z.string().trim().max(255).optional(),
}).refine(
  (data) => data.repairCost !== undefined || data.repair_cost !== undefined,
  { message: 'repairCost is required' },
);

export const mechanicCompleteBody = z.strictObject({
  repairCost: decimalMoney.optional(),
  repair_cost: decimalMoney.optional(),
  resolution: z.string().trim().max(3500).optional(),
  next_service_date: dateString.nullish(),
  next_service_odometer_km: decimalMoney.nullish(),
  reason: z.string().trim().max(255).optional(),
});
