import { z } from 'zod';
import { date, datetime, id, money, text } from '../../shared/school/school.validation.js';
import { patch } from '../../shared/school/school.validation.js';

const vehicle = {
  vehicle_code: text(40), name: text(100), registration_number: text(40),
  vehicle_type: z.enum(['car', 'scooter']), manufacturer: text(80).nullish(), model: text(80).nullish(),
  dual_control: z.boolean().optional(), assigned_instructor_id: id.nullish(), odometer_km: money.optional(),
  service_due_date: date.nullish(), service_due_odometer_km: money.nullish(),
};

export const vehiclesCreateBody = z.strictObject(vehicle);

export const vehiclesEditBody = patch(vehicle);

export const vehicleDocumentBody = z.strictObject({
  document_type: z.enum(['registration', 'insurance', 'pollution', 'permit', 'fitness', 'other']),
  reference_number: text(100).optional(), issued_on: date.optional(), expires_on: date.optional(),
  storage_key: text(500).refine((value) => !value.includes('://')).optional(),
}).refine((body) => !body.issued_on || !body.expires_on || body.issued_on <= body.expires_on);

export const vehicleBreakdownBody = z.strictObject({
  issue_description: text(3500), severity: z.enum(['low', 'medium', 'high', 'critical']),
});

export const breakdownLessonReassignBody = z.strictObject({
  vehicle_id: id, instructor_id: id.optional(), starts_at: datetime.optional(), ends_at: datetime.optional(),
});

export const breakdownResolveBody = z.strictObject({ resolution: text(3500) });

export const maintenanceCreateBody = z.strictObject({
  breakdown_id: id.optional(), job_type: z.enum(['service', 'repair', 'inspection']),
  description: text(3500), scheduled_at: datetime.optional(),
});

export const maintenanceStatusBody = z.strictObject({
  status: z.enum(['in_progress', 'completed', 'cancelled']), next_service_date: date.optional(),
  next_service_odometer_km: money.optional(),
});

export const vehicleUsageBody = z.strictObject({
  lesson_id: id.optional(), recorded_driver_name: text(150), driver_confirmed: z.boolean().default(false),
  starts_at: datetime, ends_at: datetime, start_odometer_km: money.optional(), end_odometer_km: money.optional(),
}).refine((body) => body.starts_at < body.ends_at && (!body.end_odometer_km || !body.start_odometer_km ||
  Number(body.end_odometer_km) >= Number(body.start_odometer_km)));

const fine = {
  vehicle_id: id, fine_reference: text(100), violation_at: datetime, description: text(500), amount: money,
};

export const trafficFinesCreateBody = z.strictObject(fine);

export const trafficFineReviewBody = z.strictObject({
  vehicle_usage_id: id.optional(), responsibility_status: z.enum(['investigate', 'confirmed', 'disputed']),
  payment_status: z.enum(['unpaid', 'paid', 'waived', 'disputed']).optional(), remarks: text(3000).optional(),
});
