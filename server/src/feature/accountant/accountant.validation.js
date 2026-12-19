import { z } from 'zod';

const MAX_BIGINT = 9223372036854775807n;

export const id = z
  .union([z.string(), z.number().int().positive(), z.bigint()])
  .transform((value) => String(value).trim())
  .refine((value) => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= MAX_BIGINT, {
    message: 'Must be a valid positive BIGINT identifier',
  });

export const idParams = z.object({ id });

export const text = (max) => z.string().trim().min(1).max(max);

export const optionalText = (max) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional()
  );

const moneyPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export const money = z
  .union([z.string(), z.number()])
  .transform((value) => (typeof value === 'number' ? String(value) : value.trim()))
  .refine((value) => moneyPattern.test(value), {
    message: 'Amount must be a non-negative decimal with at most 2 decimal places',
  });

export const positiveMoney = money.refine((value) => {
  const [whole, frac = ''] = value.split('.');
  return BigInt(whole) > 0n || BigInt(frac.padEnd(2, '0')) > 0n;
}, {
  message: 'Amount must be greater than zero',
});

export const quantity = z
  .union([z.string(), z.number()])
  .transform((value) => (typeof value === 'number' ? String(value) : value.trim()))
  .refine((value) => /^\d{1,8}(?:\.\d{1,2})?$/.test(value), {
    message: 'Quantity must be a positive decimal with at most 2 decimal places',
  })
  .refine((value) => {
    const [whole, frac = ''] = value.split('.');
    return BigInt(whole) > 0n || BigInt(frac.padEnd(2, '0')) > 0n;
  }, {
    message: 'Quantity must be greater than zero',
  });

export const date = z.iso.date().refine((value) => value >= '1000-01-01' && value <= '9999-12-30', {
  message: 'Date must be between 1000-01-01 and 9999-12-30',
});

export const datetime = z
  .union([z.iso.datetime({ offset: true }), z.date()])
  .transform((value) => (value instanceof Date ? value : new Date(value)));

export const EXPENSE_CATEGORY_MAP = Object.freeze({
  fuel: 'fuel',
  service: 'service',
  'vehicle service': 'service',
  repair: 'repair',
  'vehicle repair': 'repair',
  insurance: 'insurance',
  instructor_wages: 'instructor_wages',
  'instructor wages': 'instructor_wages',
  office: 'office',
  'office expenses': 'office',
  other: 'other',
  'other expenses': 'other',
});

export const EXPENSE_CATEGORY_LABELS = Object.freeze({
  fuel: 'Fuel',
  service: 'Vehicle service',
  repair: 'Vehicle repair',
  insurance: 'Insurance',
  instructor_wages: 'Instructor wages',
  office: 'Office expenses',
  other: 'Other expenses',
});

const editableExpenseCategory = z
  .string()
  .trim()
  .transform((value) => EXPENSE_CATEGORY_MAP[value.toLowerCase()] ?? value.toLowerCase())
  .refine((value) => ['fuel', 'service', 'repair', 'insurance', 'office', 'other'].includes(value), {
    message: 'Category must be fuel, service, repair, insurance, office, or other (instructor_wages is recorded via payroll settlement)',
  });

const filterExpenseCategory = z
  .string()
  .trim()
  .transform((value) => EXPENSE_CATEGORY_MAP[value.toLowerCase()] ?? value.toLowerCase())
  .refine((value) => Object.values(EXPENSE_CATEGORY_MAP).includes(value), {
    message: 'Invalid expense category',
  });

const paymentMethod = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase())
  .refine((value) => ['cash', 'upi', 'card'].includes(value), {
    message: 'Payment method must be cash, upi, or card',
  });

const rangePreset = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase().replace(/\s+/g, '_'))
  .refine((value) => ['today', 'this_week', 'this_month', 'all', 'all_dates', 'custom'].includes(value), {
    message: 'Invalid date range preset',
  })
  .transform((value) => (value === 'all_dates' ? 'all' : value));

const paginationFields = {
  q: optionalText(100),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
  sort: optionalText(40),
  order: z.enum(['asc', 'desc']).optional(),
};

export const dashboardQuery = z
  .strictObject({
    range: rangePreset.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const invoiceListQuery = z
  .strictObject({
    ...paginationFields,
    status: z.enum(['draft', 'issued', 'cancelled']).optional(),
    payment_status: z.enum(['draft', 'unpaid', 'partially_paid', 'paid', 'overdue', 'cancelled']).optional(),
    invoice_type: z.enum(['enrollment', 'extra_lesson', 'refresher', 'licence', 'other']).optional(),
    learner_id: id.optional(),
    course_id: id.optional(),
    from: date.optional(),
    to: date.optional(),
    due_from: date.optional(),
    due_to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  })
  .refine((value) => !value.due_from || !value.due_to || value.due_from <= value.due_to, {
    message: 'due_from must not exceed due_to',
  });

const invoiceLineSchema = z.strictObject({
  description: text(255),
  charge_type: z.enum(['course', 'extra_lesson', 'refresher', 'school_licence_service', 'government_fee', 'other']),
  quantity: quantity.default('1'),
  unit_price: money,
  tax_rate: money.refine((value) => Number(value) <= 100, {
    message: 'tax_rate cannot exceed 100%',
  }).optional(),
  course_id: id.optional(),
  lesson_id: id.optional(),
});

const installmentSchema = z.strictObject({
  due_on: date,
  amount: positiveMoney,
});

export const invoiceCreateBody = z
  .strictObject({
    learner_id: id,
    enrollment_id: id.optional(),
    invoice_number: text(50),
    invoice_type: z.enum(['enrollment', 'extra_lesson', 'refresher', 'licence', 'other']),
    issued_on: date,
    due_on: date.optional(),
    lines: z.array(invoiceLineSchema).min(1).max(50),
    installments: z.array(installmentSchema).max(24).default([]),
    reason: optionalText(255),
  })
  .refine((value) => !value.due_on || value.due_on >= value.issued_on, {
    message: 'due_on must not precede issued_on',
  });

export const invoiceUpdateBody = z
  .strictObject({
    status: z.enum(['draft', 'issued', 'cancelled']).optional(),
    invoice_type: z.enum(['enrollment', 'extra_lesson', 'refresher', 'licence', 'other']).optional(),
    due_on: date.nullable().optional(),
    lines: z.array(invoiceLineSchema).min(1).max(50).optional(),
    installments: z.array(installmentSchema).max(24).optional(),
    reason: optionalText(255),
  })
  .refine(
    (value) =>
      value.status !== undefined ||
      value.invoice_type !== undefined ||
      value.due_on !== undefined ||
      value.lines !== undefined ||
      value.installments !== undefined,
    { message: 'Provide at least one field to update' }
  );

export const invoiceCancelBody = z.strictObject({
  reason: optionalText(255),
});

export const paymentListQuery = z
  .strictObject({
    ...paginationFields,
    payment_method: paymentMethod.optional(),
    status: z.enum(['recorded', 'voided']).optional(),
    invoice_id: id.optional(),
    learner_id: id.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const paymentCreateBody = z.strictObject({
  invoice_id: id,
  installment_id: id.optional(),
  amount: positiveMoney,
  payment_method: paymentMethod,
  payment_reference: optionalText(100),
  idempotency_key: optionalText(100).refine(
    (value) => value === undefined || /^[A-Za-z0-9_.:-]{1,100}$/.test(value),
    { message: 'idempotency_key contains invalid characters' }
  ),
  paid_at: datetime.optional(),
  notes: optionalText(500),
  reason: optionalText(255),
});

export const outstandingListQuery = z
  .strictObject({
    ...paginationFields,
    status: z.enum(['unpaid', 'partially_paid', 'overdue']).optional(),
    learner_id: id.optional(),
    course_id: id.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const installmentListQuery = z
  .strictObject({
    ...paginationFields,
    invoice_id: id.optional(),
    learner_id: id.optional(),
    status: z.enum(['paid', 'partially_paid', 'overdue', 'upcoming']).optional(),
    upcoming_days: z.coerce.number().int().min(1).max(365).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const expenseListQuery = z
  .strictObject({
    ...paginationFields,
    category: filterExpenseCategory.optional(),
    vehicle_id: id.optional(),
    maintenance_job_id: id.optional(),
    status: z.enum(['recorded', 'voided']).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const expenseCreateBody = z.strictObject({
  category: editableExpenseCategory,
  description: text(255),
  amount: positiveMoney,
  expense_date: date,
  vehicle_id: id.optional(),
  maintenance_job_id: id.optional(),
  litres: positiveMoney.optional(),
  odometer_km: z
    .union([z.string(), z.number()])
    .transform((value) => (typeof value === 'number' ? String(value) : value.trim()))
    .refine((value) => /^\d{1,11}(?:\.\d)?$/.test(value), {
      message: 'odometer_km must be a non-negative decimal with at most 1 decimal place',
    })
    .optional(),
  receipt_storage_key: optionalText(500),
  reason: optionalText(255),
});

export const expenseUpdateBody = z
  .strictObject({
    category: editableExpenseCategory.optional(),
    description: text(255).optional(),
    amount: positiveMoney.optional(),
    expense_date: date.optional(),
    vehicle_id: id.nullable().optional(),
    maintenance_job_id: id.nullable().optional(),
    litres: positiveMoney.nullable().optional(),
    odometer_km: z
      .union([z.string(), z.number()])
      .transform((value) => (typeof value === 'number' ? String(value) : value.trim()))
      .refine((value) => /^\d{1,11}(?:\.\d)?$/.test(value), {
        message: 'odometer_km must be a non-negative decimal with at most 1 decimal place',
      })
      .nullable()
      .optional(),
    status: z.enum(['recorded', 'voided']).optional(),
    reason: optionalText(255),
  })
  .refine((value) => Object.keys(value).some((key) => key !== 'reason'), {
    message: 'Provide at least one field to update',
  });

export const payrollListQuery = z
  .strictObject({
    ...paginationFields,
    instructor_id: id.optional(),
    status: z.enum(['draft', 'approved', 'paid', 'cancelled']).optional(),
    month: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, 'month must be YYYY-MM').optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const payrollCalculateBody = z
  .strictObject({
    instructor_id: id,
    period_start: date,
    period_end: date,
    additional_payment: money.default('0.00'),
    persist: z.boolean().default(false),
    reason: optionalText(255),
  })
  .refine((value) => value.period_start <= value.period_end, {
    message: 'period_start must not exceed period_end',
  })
  .refine(
    (value) => (Date.parse(value.period_end) - Date.parse(value.period_start)) / 86400000 <= 366,
    { message: 'Payroll period cannot exceed 366 days' }
  );

export const payrollUpdateBody = z
  .strictObject({
    additional_payment: money.optional(),
    status: z.enum(['draft', 'approved', 'cancelled']).optional(),
    reason: optionalText(255),
  })
  .refine((value) => value.additional_payment !== undefined || value.status !== undefined, {
    message: 'Provide at least one field to update',
  });

export const payrollSettleBody = z.strictObject({
  reason: optionalText(255),
});

export const vehicleCostsQuery = z
  .strictObject({
    ...paginationFields,
    range: rangePreset.optional(),
    from: date.optional(),
    to: date.optional(),
    vehicle_id: id.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });

export const reportsQuery = z
  .strictObject({
    ...paginationFields,
    type: z
      .enum([
        'summary',
        'revenue',
        'invoices',
        'payments',
        'outstanding',
        'expenses',
        'payroll',
        'course_revenue',
        'vehicle_costs',
        'daily',
        'weekly',
        'monthly',
        'income_vs_expense',
      ])
      .default('summary'),
    range: rangePreset.optional(),
    from: date.optional(),
    to: date.optional(),
    format: z.enum(['json', 'csv']).default('json'),
    category: filterExpenseCategory.optional(),
    vehicle_id: id.optional(),
    instructor_id: id.optional(),
    learner_id: id.optional(),
    course_id: id.optional(),
    status: optionalText(30),
    payment_method: paymentMethod.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from date must not exceed to date',
  });
