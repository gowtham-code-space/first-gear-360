import { z } from 'zod';
import {
  date,
  datetime,
  id,
  money,
  positiveMoney,
  smallInt,
  text,
} from '../../shared/school/school.validation.js';

export const empty = z.strictObject({});

const line = z.strictObject({
  description: text(255), charge_type: z.enum(['course', 'extra_lesson', 'refresher', 'school_licence_service', 'government_fee', 'other']),
  unit_price: money, quantity: smallInt.min(1).default(1), tax_rate: money.refine((value) => Number(value) <= 100).optional(),
});

export const invoiceCreateBody = z.strictObject({
  learner_id: id, enrollment_id: id.optional(), invoice_number: text(50),
  invoice_type: z.enum(['enrollment', 'extra_lesson', 'refresher', 'licence', 'other']),
  issued_on: date, due_on: date.optional(), lines: z.array(line).min(1).max(50),
  installments: z.array(z.strictObject({ due_on: date, amount: positiveMoney })).max(24).default([]),
});

export const invoiceStatusBody = z.strictObject({ status: z.enum(['issued', 'cancelled']) });

export const invoicePaymentBody = z.strictObject({
  installment_id: id.optional(), amount: positiveMoney, payment_method: z.enum(['cash', 'upi', 'card']),
  payment_reference: text(100).optional(), paid_at: datetime.optional(), notes: text(500).optional(),
});

export const expenseRecordBody = z.strictObject({
  vehicle_id: id.optional(), maintenance_job_id: id.optional(), category: z.enum(['fuel', 'service', 'repair', 'insurance', 'office', 'other']),
  description: text(255), amount: positiveMoney, expense_date: date,
  litres: positiveMoney.optional(), odometer_km: money.optional(),
});

export const payrollCreateBody = z.strictObject({
  instructor_id: id, period_start: date, period_end: date, additional_payment: money.default('0'),
}).refine((body) => body.period_start <= body.period_end
  && (Date.parse(body.period_end) - Date.parse(body.period_start)) / 86400000 <= 365);

export const payrollSettleBody = empty;
