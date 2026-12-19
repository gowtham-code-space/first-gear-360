import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { one, sql } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { localClock } from '../scheduling/scheduling.service.js';
import { startOfSchoolDay } from '../reporting/reporting.service.js';
import { EXPENSE_CATEGORY_LABELS } from './accountant.validation.js';
import * as model from './accountant.model.js';

const DAY_MS = 86400000;
const MAX_MONEY = new Prisma.Decimal('9999999999.99');

export const PAYMENT_STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  unpaid: 'Unpaid',
  partially_paid: 'Partially Paid',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
});

export const PAYMENT_METHOD_LABELS = Object.freeze({
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
});

export const dec = (value) => new Prisma.Decimal(value ?? 0);
export const moneyStr = (value) => dec(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
const idStr = (value) => (value == null ? null : String(value));

export function advanceDays(dateStr, days) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function resolveDateRange(query, timezone, defaultPreset = 'this_month') {
  const today = localClock(new Date(), timezone).date;
  let preset = query.range
    ? String(query.range).trim().toLowerCase().replace(/\s+/g, '_')
    : undefined;
  if (preset === 'all_dates') preset = 'all';
  if (!preset) {
    preset = query.from || query.to ? 'custom' : defaultPreset;
  }

  let from;
  let to;
  if (preset === 'today') {
    from = today;
    to = today;
  } else if (preset === 'this_week') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const offset = (weekday + 6) % 7; // Monday = 0 (matches client/src/Insights.jsx)
    from = advanceDays(today, -offset);
    to = today;
  } else if (preset === 'this_month') {
    from = `${today.slice(0, 8)}01`;
    to = today;
  } else if (preset === 'all') {
    from = '2000-01-01';
    to = today;
  } else {
    from = query.from ?? `${today.slice(0, 8)}01`;
    to = query.to ?? today;
  }

  if (from > to) {
    throw ApiError.badRequest('from date must not exceed to date');
  }

  const startUtc = startOfSchoolDay(from, timezone);
  const endUtc = startOfSchoolDay(advanceDays(to, 1), timezone);
  return { preset, today, from, to, startUtc, endUtc };
}

function buildPagination(page, limit, total) {
  const count = Number(total ?? 0);
  return {
    page,
    limit,
    total: count,
    totalPages: Math.max(1, Math.ceil(count / limit)),
  };
}

function assertDemoSchool(settings) {
  if (!settings?.is_demo) {
    throw ApiError.forbidden('Simulated accountant operations require a demo school');
  }
}

async function runOptionalIdempotent(actor, commandName, key, input, task) {
  if (!key) {
    return model.runAccountantTx(task);
  }
  if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(key)) {
    throw ApiError.badRequest('Invalid Idempotency-Key header');
  }
  const hash = createHash('sha256')
    .update(JSON.stringify(input, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)))
    .digest('hex');

  return model.runAccountantTx(async (db) => {
    await db.$executeRaw(sql`INSERT INTO command_receipts (user_id, command_name, request_key, request_hash)
      VALUES (${actor.userId}, ${commandName}, ${key}, ${hash})
      ON DUPLICATE KEY UPDATE request_key = request_key`);
    const receipt = await one(db, sql`SELECT request_hash, response_json FROM command_receipts
      WHERE user_id = ${actor.userId} AND command_name = ${commandName}
        AND request_key = ${key} FOR UPDATE`);
    if (receipt.request_hash !== hash) {
      throw ApiError.conflict('This Idempotency-Key has already been used with different data');
    }
    if (receipt.response_json != null) {
      const parsed = typeof receipt.response_json === 'string'
        ? JSON.parse(receipt.response_json)
        : receipt.response_json;
      return { ...parsed, replayed: true };
    }
    const result = await task(db);
    const payload = JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    await db.$executeRaw(sql`UPDATE command_receipts SET response_json = ${payload}
      WHERE user_id = ${actor.userId} AND command_name = ${commandName} AND request_key = ${key}`);
    return JSON.parse(payload);
  });
}

// ---------------------------------------------------------------------------
// Exact Invoice Line Calculation
// ---------------------------------------------------------------------------

export function calculateInvoiceLines(rawLines, settings = {}) {
  const configuredRate = settings?.gst_rate != null ? dec(settings.gst_rate) : null;
  const pricesIncludeGst = Boolean(settings?.prices_include_gst);

  let subtotal = dec(0);
  let taxTotal = dec(0);
  let governmentFeeTotal = dec(0);
  let schoolChargesTotal = dec(0);
  const lines = [];

  for (const item of rawLines) {
    const isGovFee = item.charge_type === 'government_fee';
    if (isGovFee && item.tax_rate != null && dec(item.tax_rate).gt(0)) {
      throw ApiError.conflict('Government fee lines must have zero school tax');
    }

    const rate = isGovFee
      ? dec(0)
      : item.tax_rate != null
        ? dec(item.tax_rate)
        : configuredRate ?? dec(0);

    if (rate.lt(0) || rate.gt(100)) {
      throw ApiError.conflict('Tax rate must be between 0 and 100');
    }

    const qty = dec(item.quantity ?? '1');
    if (qty.lte(0)) {
      throw ApiError.conflict('Line quantity must be positive');
    }

    const grossUnit = dec(item.unit_price);
    if (grossUnit.lt(0)) {
      throw ApiError.conflict('Line unit price cannot be negative');
    }

    const netUnit =
      pricesIncludeGst && rate.gt(0)
        ? grossUnit.div(dec(1).plus(rate.div(100))).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : grossUnit.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const lineSubtotal = qty.mul(netUnit).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const lineTax = lineSubtotal.mul(rate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const lineTotal = lineSubtotal.plus(lineTax);

    subtotal = subtotal.plus(lineSubtotal);
    taxTotal = taxTotal.plus(lineTax);
    if (isGovFee) {
      governmentFeeTotal = governmentFeeTotal.plus(lineSubtotal);
    } else {
      schoolChargesTotal = schoolChargesTotal.plus(lineSubtotal);
    }

    lines.push({
      description: item.description,
      charge_type: item.charge_type,
      course_id: item.course_id ? BigInt(item.course_id) : null,
      lesson_id: item.lesson_id ? BigInt(item.lesson_id) : null,
      quantity: qty.toFixed(2),
      unit_price: netUnit.toFixed(2),
      tax_rate: rate.toFixed(2),
      tax_amount: lineTax.toFixed(2),
      line_subtotal: lineSubtotal.toFixed(2),
      line_total: lineTotal.toFixed(2),
    });
  }

  const grandTotal = subtotal.plus(taxTotal);
  if (grandTotal.gt(MAX_MONEY)) {
    throw ApiError.conflict('Invoice total exceeds the supported monetary limit');
  }

  return {
    lines,
    subtotal: moneyStr(subtotal),
    tax_amount: moneyStr(taxTotal),
    government_fee_amount: moneyStr(governmentFeeTotal),
    school_charges_amount: moneyStr(schoolChargesTotal),
    total_amount: moneyStr(grandTotal),
  };
}

function validateInstallments(installments, totalAmount, issuedOn) {
  if (!installments || installments.length === 0) return;
  const total = dec(totalAmount);
  const sum = installments.reduce((acc, item) => acc.plus(item.amount), dec(0));
  if (!sum.equals(total)) {
    throw ApiError.conflict('Installment amounts must equal the invoice total');
  }
  for (let i = 0; i < installments.length; i += 1) {
    if (installments[i].due_on < issuedOn) {
      throw ApiError.conflict('Installment due date cannot precede the invoice issue date');
    }
    if (i > 0 && installments[i].due_on < installments[i - 1].due_on) {
      throw ApiError.conflict('Installment due dates must be in ascending order');
    }
  }
}

export function deriveInstallmentStatus(amount, paidAmount, dueOn, today) {
  const amt = dec(amount);
  const paid = dec(paidAmount);
  if (paid.gte(amt) && amt.gt(0)) return 'paid';
  if (dueOn < today) return 'overdue';
  if (paid.gt(0)) return 'partially_paid';
  return 'upcoming';
}

export function neutralizeCsvCell(value) {
  const raw = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [
    headers.map((h) => neutralizeCsvCell(h.label)).join(','),
    ...rows.map((row) => headers.map((h) => neutralizeCsvCell(row[h.key])).join(',')),
  ];
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------

function formatInvoiceRow(row) {
  return {
    id: idStr(row.id),
    learner_id: idStr(row.learner_id),
    learner_code: row.learner_code ?? null,
    learner_name: row.learner_name ?? null,
    enrollment_id: idStr(row.enrollment_id),
    enrollment_code: row.enrollment_code ?? null,
    course_id: idStr(row.course_id),
    course_name: row.course_name ?? null,
    invoice_number: row.invoice_number,
    invoice_type: row.invoice_type,
    issued_on: row.issued_on,
    due_on: row.due_on ?? null,
    currency: row.currency,
    status: row.status,
    payment_status: row.payment_status,
    status_label: PAYMENT_STATUS_LABELS[row.payment_status] ?? row.payment_status,
    subtotal: moneyStr(row.net_amount),
    school_charges_amount: moneyStr(row.school_charges_amount),
    government_fee_amount: moneyStr(row.government_fee_amount),
    tax_amount: moneyStr(row.tax_amount),
    total_amount: moneyStr(row.total_amount),
    paid_amount: moneyStr(row.paid_amount),
    outstanding_amount: moneyStr(row.outstanding_amount),
    issued_by: idStr(row.issued_by),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatPaymentRow(row) {
  return {
    id: idStr(row.id),
    invoice_id: idStr(row.invoice_id),
    invoice_number: row.invoice_number,
    installment_id: idStr(row.installment_id),
    learner_id: idStr(row.learner_id),
    learner_code: row.learner_code ?? null,
    learner_name: row.learner_name ?? null,
    amount: moneyStr(row.amount),
    currency: row.currency ?? 'INR',
    payment_method: row.payment_method,
    payment_method_label: PAYMENT_METHOD_LABELS[row.payment_method] ?? row.payment_method,
    payment_reference: row.payment_reference ?? null,
    idempotency_key: row.idempotency_key,
    paid_at: row.paid_at,
    status: row.status,
    notes: row.notes ?? null,
    recorded_by: idStr(row.recorded_by),
    recorded_by_name: row.recorded_by_name ?? null,
    invoice_total: row.invoice_total != null ? moneyStr(row.invoice_total) : undefined,
    invoice_paid: row.invoice_paid != null ? moneyStr(row.invoice_paid) : undefined,
    invoice_outstanding: row.invoice_outstanding != null ? moneyStr(row.invoice_outstanding) : undefined,
    payment_status: row.payment_status ?? undefined,
    status_label: row.payment_status ? PAYMENT_STATUS_LABELS[row.payment_status] ?? row.payment_status : undefined,
    created_at: row.created_at,
  };
}

function formatExpenseRow(row) {
  return {
    id: idStr(row.id),
    category: row.category,
    category_label: EXPENSE_CATEGORY_LABELS[row.category] ?? row.category,
    description: row.description,
    amount: moneyStr(row.amount),
    expense_date: row.expense_date,
    vehicle_id: idStr(row.vehicle_id),
    vehicle_name: row.vehicle_name ?? null,
    registration_number: row.registration_number ?? null,
    maintenance_job_id: idStr(row.maintenance_job_id),
    litres: row.litres != null ? moneyStr(row.litres) : null,
    odometer_km: row.odometer_km != null ? dec(row.odometer_km).toFixed(1) : null,
    receipt_storage_key: row.receipt_storage_key ?? null,
    status: row.status,
    payroll_item_id: idStr(row.payroll_item_id),
    is_payroll_linked: row.payroll_item_id != null,
    recorded_by: idStr(row.recorded_by),
    recorded_by_name: row.recorded_by_name ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatPayrollRow(row) {
  const minutes = Number(row.teaching_minutes ?? 0);
  return {
    id: idStr(row.id),
    instructor_id: idStr(row.instructor_id),
    instructor_name: row.instructor_name,
    employee_code: row.employee_code ?? null,
    period_start: row.period_start,
    period_end: row.period_end,
    teaching_minutes: minutes,
    teaching_hours: dec(minutes).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2),
    hourly_rate: moneyStr(row.hourly_rate),
    additional_payment: moneyStr(row.additional_payment),
    amount: moneyStr(row.amount),
    status: row.status,
    paid_at: row.paid_at ?? null,
    expense_id: idStr(row.expense_id),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// 1. Dashboard Service
// ---------------------------------------------------------------------------

export async function getDashboard(actor, query, db = prisma) {
  const range = resolveDateRange(query, actor.timezone, 'this_month');
  const todayStart = startOfSchoolDay(range.today, actor.timezone);
  const todayEnd = startOfSchoolDay(advanceDays(range.today, 1), actor.timezone);
  const monthFrom = `${range.to.slice(0, 8)}01`;
  const monthStart = startOfSchoolDay(monthFrom, actor.timezone);
  const monthEnd = range.endUtc;

  const [
    counts,
    scheduledToday,
    invoiceSummary,
    paymentsTotal,
    expensesTotal,
    monthlyPayments,
    monthlyExpenses,
    payrollSummary,
    rangePayments,
    allPayments,
    allExpenses,
    expenseDistribution,
    enrollmentsByCourse,
    courses,
    vehicleCostsRows,
    recentTransactions,
  ] = await Promise.all([
    model.getDashboardCounts(db, actor.tenantId, range.today, range.startUtc, range.endUtc),
    model.getTodayScheduledLessonsCount(db, actor.tenantId, todayStart, todayEnd),
    model.getInvoiceRangeSummary(db, actor.tenantId, range.preset === 'all' ? null : range.from, range.preset === 'all' ? null : range.to),
    model.getPaymentsRangeTotal(db, actor.tenantId, range.startUtc, range.endUtc),
    model.getExpensesRangeTotal(db, actor.tenantId, range.from, range.to),
    model.getPaymentsRangeTotal(db, actor.tenantId, monthStart, monthEnd),
    model.getExpensesRangeTotal(db, actor.tenantId, monthFrom, range.to),
    model.getPayrollRangeSummary(db, actor.tenantId, range.from, range.to),
    model.listDashboardPayments(db, actor.tenantId, range.startUtc, range.endUtc),
    model.listAllRecordedPaymentsSummary(db, actor.tenantId),
    model.listAllRecordedExpensesSummary(db, actor.tenantId),
    model.listExpenseDistribution(db, actor.tenantId, range.from, range.to),
    model.listEnrollmentsByCourse(db, actor.tenantId, range.startUtc, range.endUtc),
    model.listCoursesForTenant(db, actor.tenantId),
    model.listVehicleFinancialCosts(db, actor.tenantId, {}, range.from, range.to, range.startUtc, range.endUtc),
    model.listRecentTransactions(db, actor.tenantId, 12),
  ]);

  const billed = dec(invoiceSummary?.total_billed);
  const collected = dec(paymentsTotal?.total);
  const outstanding = dec(invoiceSummary?.total_outstanding);
  const totalExpenses = dec(expensesTotal?.total);
  const netIncome = collected.minus(totalExpenses);

  // 8-day collections trend ending at range.to (matches Insights.jsx)
  const dailyMap = new Map();
  for (let i = -7; i <= 0; i += 1) {
    dailyMap.set(advanceDays(range.to, i), dec(0));
  }
  const courseRevenueMap = new Map(courses.map((c) => [c.name, { id: idStr(c.id), name: c.name, amount: dec(0) }]));
  for (const payment of rangePayments) {
    const localDay = localClock(payment.paid_at, actor.timezone).date;
    if (dailyMap.has(localDay)) {
      dailyMap.set(localDay, dailyMap.get(localDay).plus(payment.amount));
    }
    if (payment.course_name && courseRevenueMap.has(payment.course_name)) {
      const entry = courseRevenueMap.get(payment.course_name);
      entry.amount = entry.amount.plus(payment.amount);
    }
  }

  // Monthly revenue & expenses (all recorded entries, matching Insights.jsx)
  const monthlyRevenueMap = new Map();
  for (const payment of allPayments) {
    const month = localClock(payment.paid_at, actor.timezone).date.slice(0, 7);
    monthlyRevenueMap.set(month, (monthlyRevenueMap.get(month) ?? dec(0)).plus(payment.amount));
  }
  const monthlyExpensesMap = new Map();
  for (const expense of allExpenses) {
    const dayStr = expense.expense_date instanceof Date
      ? expense.expense_date.toISOString().slice(0, 10)
      : String(expense.expense_date).slice(0, 10);
    const month = dayStr.slice(0, 7);
    monthlyExpensesMap.set(month, (monthlyExpensesMap.get(month) ?? dec(0)).plus(expense.amount));
  }

  const allMonths = [...new Set([...monthlyRevenueMap.keys(), ...monthlyExpensesMap.keys()])].sort();
  const incomeVsExpense = allMonths.map((month) => {
    const inc = monthlyRevenueMap.get(month) ?? dec(0);
    const exp = monthlyExpensesMap.get(month) ?? dec(0);
    return { month, income: moneyStr(inc), expenses: moneyStr(exp), net: moneyStr(inc.minus(exp)) };
  });

  const enquiriesCount = Number(counts?.new_enquiries ?? 0);
  const convertedCount = Number(counts?.converted_enquiries ?? 0);
  const firstAttempts = Number(counts?.first_attempts ?? 0);
  const firstPasses = Number(counts?.first_attempt_passes ?? 0);

  return {
    range: {
      preset: range.preset,
      from: range.from,
      to: range.to,
      timezone: actor.timezone,
      currency: actor.currency,
    },
    overview: {
      admissions: {
        active_learners: Number(counts?.active_learners ?? 0),
        new_enquiries: enquiriesCount,
      },
      lessons: {
        scheduled_today: Number(scheduledToday?.count ?? 0),
        completed: Number(counts?.completed_lessons ?? 0),
      },
      availability: {
        vehicles: Number(counts?.available_vehicles ?? 0),
        instructors: Number(counts?.available_instructors ?? 0),
      },
      finance: {
        revenue: moneyStr(collected),
        outstanding: moneyStr(outstanding),
      },
    },
    summary: {
      total_billed_revenue: moneyStr(billed),
      total_payments_received: moneyStr(collected),
      outstanding_payments: moneyStr(outstanding),
      total_expenses: moneyStr(totalExpenses),
      net_income: moneyStr(netIncome),
      monthly_income: moneyStr(monthlyPayments?.total),
      monthly_expenses: moneyStr(monthlyExpenses?.total),
      pending_invoices: Number(invoiceSummary?.pending_count ?? 0),
      overdue_invoices: Number(invoiceSummary?.overdue_count ?? 0),
      partially_paid_invoices: Number(invoiceSummary?.partially_paid_count ?? 0),
      instructor_payroll_total: moneyStr(payrollSummary?.total_amount),
      instructor_payroll_paid: moneyStr(payrollSummary?.paid_amount),
      instructor_payroll_pending: moneyStr(payrollSummary?.pending_amount),
      vehicle_running_costs: moneyStr(expensesTotal?.vehicle_total),
      conversion_rate: enquiriesCount > 0 ? Math.round((convertedCount / enquiriesCount) * 100) : null,
      first_attempt_pass_rate: firstAttempts > 0 ? Math.round((firstPasses / firstAttempts) * 100) : null,
      licence_completions: Number(counts?.licence_completions ?? 0),
    },
    collections_trend: Array.from(dailyMap, ([date, amt]) => ({ date, amount: moneyStr(amt) })),
    revenue_by_course: Array.from(courseRevenueMap.values(), (entry) => ({
      id: entry.id,
      name: entry.name,
      amount: moneyStr(entry.amount),
    })),
    expense_distribution: expenseDistribution.map((row) => ({
      category: row.category,
      category_label: EXPENSE_CATEGORY_LABELS[row.category] ?? row.category,
      amount: moneyStr(row.total),
    })),
    monthly_revenue: [...monthlyRevenueMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amt]) => ({ month, amount: moneyStr(amt) })),
    monthly_expenses: [...monthlyExpensesMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amt]) => ({ month, amount: moneyStr(amt) })),
    income_vs_expense: incomeVsExpense,
    enrollments_by_course: enrollmentsByCourse.map((row) => ({
      id: idStr(row.id),
      name: row.name,
      count: Number(row.count ?? 0),
    })),
    vehicle_usage: vehicleCostsRows.map((row) => ({
      id: idStr(row.id),
      name: row.name,
      completed_lessons: Number(row.completed_lessons ?? 0),
    })),
    vehicle_costs: vehicleCostsRows.map((row) => ({
      id: idStr(row.id),
      name: row.name,
      amount: moneyStr(row.total_cost),
    })),
    recent_transactions: recentTransactions.map((row) => ({
      kind: row.kind,
      id: idStr(row.id),
      amount: moneyStr(row.amount),
      date: row.transaction_date,
      occurred_at: row.occurred_at,
      reference_type: row.reference_type,
      reference: row.reference ?? null,
      status: row.status,
      description: row.description,
    })),
  };
}

// ---------------------------------------------------------------------------
// 2. Invoice Services
// ---------------------------------------------------------------------------

export async function listInvoices(actor, query, db = prisma) {
  const { rows, totals } = await model.listInvoices(db, actor.tenantId, query);
  return {
    items: rows.map(formatInvoiceRow),
    pagination: buildPagination(query.page, query.limit, totals?.total),
    summary: {
      total_amount: moneyStr(totals?.total_amount),
      paid_amount: moneyStr(totals?.paid_amount),
      outstanding_amount: moneyStr(totals?.outstanding_amount),
    },
  };
}

export async function getInvoiceById(actor, invoiceIdStr, db = prisma) {
  const invoiceId = BigInt(invoiceIdStr);
  const invoice = await model.getInvoiceDetailRow(db, actor.tenantId, invoiceId);
  if (!invoice) throw ApiError.notFound('Invoice not found');

  const today = localClock(new Date(), actor.timezone).date;
  const [lines, installments, payments] = await Promise.all([
    model.listInvoiceLines(db, actor.tenantId, invoiceId),
    model.listInvoiceInstallmentsByInvoice(db, actor.tenantId, invoiceId),
    model.listPaymentsByInvoice(db, actor.tenantId, invoiceId),
  ]);

  return {
    invoice: formatInvoiceRow(invoice),
    learner: {
      id: idStr(invoice.learner_id),
      learner_code: invoice.learner_code ?? null,
      full_name: invoice.learner_name,
      phone: invoice.learner_phone ?? null,
      email: invoice.learner_email ?? null,
    },
    enrollment: invoice.enrollment_id
      ? {
          id: idStr(invoice.enrollment_id),
          enrollment_code: invoice.enrollment_code ?? null,
          status: invoice.enrollment_status ?? null,
          course_id: idStr(invoice.course_id),
          course_name: invoice.course_name ?? null,
        }
      : null,
    lines: lines.map((line) => ({
      id: idStr(line.id),
      invoice_id: idStr(line.invoice_id),
      course_id: idStr(line.course_id),
      lesson_id: idStr(line.lesson_id),
      charge_type: line.charge_type,
      description: line.description,
      quantity: dec(line.quantity).toFixed(2),
      unit_price: moneyStr(line.unit_price),
      tax_rate: line.tax_rate != null ? moneyStr(line.tax_rate) : '0.00',
      tax_amount: moneyStr(line.tax_amount),
      line_subtotal: moneyStr(line.line_subtotal),
      line_total: moneyStr(line.line_total),
    })),
    installments: installments.map((inst) => {
      const remaining = dec(inst.amount).minus(inst.paid_amount);
      return {
        id: idStr(inst.id),
        invoice_id: idStr(inst.invoice_id),
        installment_number: Number(inst.installment_number),
        due_on: inst.due_on,
        amount: moneyStr(inst.amount),
        paid_amount: moneyStr(inst.paid_amount),
        remaining_amount: moneyStr(remaining.lt(0) ? 0 : remaining),
        status: deriveInstallmentStatus(inst.amount, inst.paid_amount, inst.due_on, today),
      };
    }),
    payments: payments.map((p) => formatPaymentRow({ ...p, invoice_number: invoice.invoice_number, learner_id: invoice.learner_id, learner_name: invoice.learner_name, currency: invoice.currency })),
    totals: {
      subtotal: moneyStr(invoice.net_amount),
      school_charges_amount: moneyStr(invoice.school_charges_amount),
      government_fee_amount: moneyStr(invoice.government_fee_amount),
      tax_amount: moneyStr(invoice.tax_amount),
      total_amount: moneyStr(invoice.total_amount),
      paid_amount: moneyStr(invoice.paid_amount),
      outstanding_amount: moneyStr(invoice.outstanding_amount),
      payment_status: invoice.payment_status,
      status_label: PAYMENT_STATUS_LABELS[invoice.payment_status] ?? invoice.payment_status,
    },
  };
}

export async function createInvoice(actor, body, idempotencyKey = null) {
  return runOptionalIdempotent(actor, 'accountant.invoice.create', idempotencyKey, body, async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const learner = await model.findTenantRow(db, 'learners', actor.tenantId, BigInt(body.learner_id));
    if (!learner) throw ApiError.notFound('Learner not found');

    let enrollment = null;
    if (body.enrollment_id) {
      enrollment = await model.findTenantRow(db, 'enrollments', actor.tenantId, BigInt(body.enrollment_id));
      if (!enrollment) throw ApiError.notFound('Enrollment not found');
      if (enrollment.learner_id !== learner.id) {
        throw ApiError.conflict('Enrollment belongs to another learner');
      }
    }

    if (body.invoice_type === 'extra_lesson') {
      const totalQty = body.lines.reduce((acc, item) => acc.plus(item.quantity), dec(0));
      if (
        !enrollment ||
        body.lines.some(
          (line) =>
            line.charge_type !== 'extra_lesson' ||
            !dec(line.unit_price).equals(settings.default_extra_lesson_price)
        ) ||
        totalQty.gt(32767)
      ) {
        throw ApiError.conflict('Extra lesson invoice must belong to an enrollment and use the configured extra lesson rate');
      }
    }

    for (const line of body.lines) {
      if (line.course_id) {
        const course = await model.findTenantRow(db, 'courses', actor.tenantId, BigInt(line.course_id));
        if (!course) throw ApiError.notFound('Course referenced in invoice line not found');
      }
      if (line.lesson_id) {
        const lesson = await model.findTenantRow(db, 'lessons', actor.tenantId, BigInt(line.lesson_id));
        if (!lesson) throw ApiError.notFound('Lesson referenced in invoice line not found');
      }
    }

    const calculated = calculateInvoiceLines(body.lines, settings);
    validateInstallments(body.installments, calculated.total_amount, body.issued_on);

    const invoiceId = await model.insertTenantRow(db, 'invoices', actor.tenantId, {
      learner_id: learner.id,
      enrollment_id: enrollment?.id ?? null,
      invoice_number: body.invoice_number,
      invoice_type: body.invoice_type,
      issued_on: body.issued_on,
      due_on: body.due_on ?? null,
      currency: settings.currency,
      status: 'draft',
      issued_by: actor.userId,
    });

    for (const line of calculated.lines) {
      await model.insertTenantRow(db, 'invoice_lines', actor.tenantId, {
        invoice_id: invoiceId,
        course_id: line.course_id,
        lesson_id: line.lesson_id,
        charge_type: line.charge_type,
        description: line.description,
        quantity: line.quantity,
        unit_price: line.unit_price,
        tax_rate: line.tax_rate,
        tax_amount: line.tax_amount,
      });
    }

    for (let i = 0; i < body.installments.length; i += 1) {
      await model.insertTenantRow(db, 'invoice_installments', actor.tenantId, {
        invoice_id: invoiceId,
        installment_number: i + 1,
        due_on: body.installments[i].due_on,
        amount: moneyStr(body.installments[i].amount),
      });
    }

    const newValues = {
      invoice_number: body.invoice_number,
      learner_id: idStr(learner.id),
      status: 'draft',
      total_amount: calculated.total_amount,
      tax_amount: calculated.tax_amount,
      government_fee_amount: calculated.government_fee_amount,
      school_charges_amount: calculated.school_charges_amount,
    };

    await model.writeAuditLog(db, actor, {
      entityType: 'invoices',
      entityId: invoiceId,
      operation: 'create',
      newValues,
      reason: body.reason ?? 'Draft invoice created by accountant',
    });
    await model.writeActivityLog(db, actor, {
      action: 'invoice.created',
      entityType: 'invoices',
      entityId: invoiceId,
      description: `Created draft invoice ${body.invoice_number} for ${calculated.total_amount} ${settings.currency}`,
      metadata: newValues,
    });

    return {
      id: idStr(invoiceId),
      invoice_number: body.invoice_number,
      status: 'draft',
      payment_status: 'draft',
      status_label: 'Draft',
      currency: settings.currency,
      subtotal: calculated.subtotal,
      school_charges_amount: calculated.school_charges_amount,
      government_fee_amount: calculated.government_fee_amount,
      tax_amount: calculated.tax_amount,
      total_amount: calculated.total_amount,
      paid_amount: '0.00',
      outstanding_amount: calculated.total_amount,
    };
  });
}

export async function updateInvoice(actor, invoiceIdStr, body) {
  const invoiceId = BigInt(invoiceIdStr);
  await model.runAccountantTx(async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const existing = await model.findTenantRow(db, 'invoices', actor.tenantId, invoiceId, true);
    if (!existing) throw ApiError.notFound('Invoice not found');

    const snapshot = await model.getInvoiceBalanceSnapshot(db, actor.tenantId, invoiceId);
    const paidAmount = dec(snapshot?.paid_amount);

    if (existing.status === 'cancelled') {
      throw ApiError.conflict('Cancelled invoices cannot be modified');
    }

    const modifyingContent =
      body.invoice_type !== undefined ||
      body.due_on !== undefined ||
      body.lines !== undefined ||
      body.installments !== undefined;

    if (existing.status === 'issued' && modifyingContent) {
      throw ApiError.conflict('Issued invoice fields and amounts cannot be modified');
    }

    if (body.status === 'cancelled' && paidAmount.gt(0)) {
      throw ApiError.conflict('An invoice with recorded payments cannot be cancelled');
    }

    if (body.status === 'draft' && existing.status === 'issued') {
      throw ApiError.conflict('Issued invoices cannot be reverted to draft');
    }

    const oldValues = {
      status: existing.status,
      invoice_type: existing.invoice_type,
      due_on: existing.due_on ? (existing.due_on instanceof Date ? existing.due_on.toISOString().slice(0, 10) : String(existing.due_on).slice(0, 10)) : null,
      total_amount: moneyStr(snapshot?.total_amount),
      paid_amount: moneyStr(paidAmount),
    };

    const issuedOnStr = existing.issued_on instanceof Date
      ? existing.issued_on.toISOString().slice(0, 10)
      : String(existing.issued_on).slice(0, 10);

    const patchData = {};
    if (body.invoice_type !== undefined) patchData.invoice_type = body.invoice_type;
    if (body.due_on !== undefined) {
      if (body.due_on !== null && body.due_on < issuedOnStr) {
        throw ApiError.conflict('Due date cannot precede invoice issue date');
      }
      patchData.due_on = body.due_on;
    }

    let finalTotal = moneyStr(snapshot?.total_amount);
    if (body.lines !== undefined) {
      for (const line of body.lines) {
        if (line.course_id) {
          const course = await model.findTenantRow(db, 'courses', actor.tenantId, BigInt(line.course_id));
          if (!course) throw ApiError.notFound('Course referenced in invoice line not found');
        }
        if (line.lesson_id) {
          const lesson = await model.findTenantRow(db, 'lessons', actor.tenantId, BigInt(line.lesson_id));
          if (!lesson) throw ApiError.notFound('Lesson referenced in invoice line not found');
        }
      }
      const calculated = calculateInvoiceLines(body.lines, settings);
      finalTotal = calculated.total_amount;
      await model.deleteInvoiceLines(db, actor.tenantId, invoiceId);
      for (const line of calculated.lines) {
        await model.insertTenantRow(db, 'invoice_lines', actor.tenantId, {
          invoice_id: invoiceId,
          course_id: line.course_id,
          lesson_id: line.lesson_id,
          charge_type: line.charge_type,
          description: line.description,
          quantity: line.quantity,
          unit_price: line.unit_price,
          tax_rate: line.tax_rate,
          tax_amount: line.tax_amount,
        });
      }
    }

    if (body.installments !== undefined) {
      validateInstallments(body.installments, finalTotal, issuedOnStr);
      await model.deleteInvoiceInstallments(db, actor.tenantId, invoiceId);
      for (let i = 0; i < body.installments.length; i += 1) {
        await model.insertTenantRow(db, 'invoice_installments', actor.tenantId, {
          invoice_id: invoiceId,
          installment_number: i + 1,
          due_on: body.installments[i].due_on,
          amount: moneyStr(body.installments[i].amount),
        });
      }
    } else if (body.lines !== undefined) {
      const existingInstallments = await model.listInvoiceInstallmentsByInvoice(db, actor.tenantId, invoiceId);
      if (existingInstallments.length > 0) {
        const sum = existingInstallments.reduce((acc, item) => acc.plus(item.amount), dec(0));
        if (!sum.equals(dec(finalTotal))) {
          throw ApiError.conflict('Updated invoice total does not match existing installments; pass updated installments too');
        }
      }
    }

    if (body.status !== undefined) {
      patchData.status = body.status;
    }

    if (Object.keys(patchData).length > 0) {
      await model.updateTenantRow(db, 'invoices', actor.tenantId, invoiceId, patchData);
    }

    const updatedStatus = body.status ?? existing.status;
    const action = body.status === 'cancelled'
      ? 'invoice.cancelled'
      : body.status === 'issued'
        ? 'invoice.issued'
        : 'invoice.updated';

    const newValues = {
      status: updatedStatus,
      invoice_type: patchData.invoice_type ?? existing.invoice_type,
      due_on: patchData.due_on !== undefined ? patchData.due_on : oldValues.due_on,
      total_amount: finalTotal,
    };

    await model.writeAuditLog(db, actor, {
      entityType: 'invoices',
      entityId: invoiceId,
      operation: body.status === 'cancelled' ? 'cancel' : 'update',
      oldValues,
      newValues,
      reason: body.reason ?? null,
    });
    await model.writeActivityLog(db, actor, {
      action,
      entityType: 'invoices',
      entityId: invoiceId,
      description: `${action} for invoice ${existing.invoice_number}`,
      metadata: { oldValues, newValues },
    });
  });
  return getInvoiceById(actor, invoiceIdStr);
}

export async function cancelInvoice(actor, invoiceIdStr, body) {
  return updateInvoice(actor, invoiceIdStr, { status: 'cancelled', reason: body.reason });
}

// ---------------------------------------------------------------------------
// 3. Payment Services (concurrency-safe & idempotent)
// ---------------------------------------------------------------------------

export async function listPayments(actor, query, db = prisma) {
  const startUtc = query.from ? startOfSchoolDay(query.from, actor.timezone) : null;
  const endUtc = query.to ? startOfSchoolDay(advanceDays(query.to, 1), actor.timezone) : null;
  const { rows, totals } = await model.listPayments(db, actor.tenantId, query, startUtc, endUtc);
  return {
    items: rows.map(formatPaymentRow),
    pagination: buildPagination(query.page, query.limit, totals?.total),
    summary: {
      total_amount: moneyStr(totals?.total_amount),
      count: Number(totals?.total ?? 0),
    },
  };
}

export async function getPaymentById(actor, paymentIdStr, db = prisma) {
  const paymentId = BigInt(paymentIdStr);
  const row = await model.getPaymentDetailRow(db, actor.tenantId, paymentId);
  if (!row) throw ApiError.notFound('Payment not found');
  return {
    payment: formatPaymentRow(row),
    invoice: {
      id: idStr(row.invoice_id),
      invoice_number: row.invoice_number,
      invoice_type: row.invoice_type,
      issued_on: row.invoice_issued_on,
      due_on: row.invoice_due_on ?? null,
      currency: row.currency,
      subtotal: moneyStr(row.net_amount),
      school_charges_amount: moneyStr(row.school_charges_amount),
      government_fee_amount: moneyStr(row.government_fee_amount),
      tax_amount: moneyStr(row.tax_amount),
      total_amount: moneyStr(row.invoice_total),
      paid_amount: moneyStr(row.invoice_paid),
      outstanding_amount: moneyStr(row.invoice_outstanding),
      payment_status: row.payment_status,
      status_label: PAYMENT_STATUS_LABELS[row.payment_status] ?? row.payment_status,
    },
    learner: {
      id: idStr(row.learner_id),
      learner_code: row.learner_code ?? null,
      full_name: row.learner_name,
      phone: row.learner_phone ?? null,
      email: row.learner_email ?? null,
    },
    installment: row.installment_id
      ? {
          id: idStr(row.installment_id),
          installment_number: Number(row.installment_number),
          due_on: row.installment_due_on,
          amount: moneyStr(row.installment_amount),
        }
      : null,
  };
}

export async function getPaymentReceipt(actor, paymentIdStr, db = prisma) {
  const detail = await getPaymentById(actor, paymentIdStr, db);
  const [settings, lines] = await Promise.all([
    model.loadAccountantTenantContext(db, actor.userId),
    model.listInvoiceLines(db, actor.tenantId, BigInt(detail.invoice.id)),
  ]);
  return {
    simulated: true,
    receipt_number: `RCPT-${detail.payment.id}`,
    issued_at: detail.payment.paid_at,
    school: {
      name: settings?.school_name ?? 'FirstGear Driving School',
      address: settings?.school_address ?? null,
      phone: settings?.contact_phone ?? null,
      currency: settings?.currency ?? 'INR',
    },
    learner: detail.learner,
    invoice: detail.invoice,
    line_breakdown: {
      school_charges: lines
        .filter((l) => l.charge_type !== 'government_fee')
        .map((l) => ({
          description: l.description,
          charge_type: l.charge_type,
          quantity: dec(l.quantity).toFixed(2),
          unit_price: moneyStr(l.unit_price),
          tax_rate: l.tax_rate != null ? moneyStr(l.tax_rate) : '0.00',
          tax_amount: moneyStr(l.tax_amount),
          line_total: moneyStr(l.line_total),
        })),
      government_fees: lines
        .filter((l) => l.charge_type === 'government_fee')
        .map((l) => ({
          description: l.description,
          quantity: dec(l.quantity).toFixed(2),
          unit_price: moneyStr(l.unit_price),
          line_total: moneyStr(l.line_total),
        })),
    },
    payment: detail.payment,
    installment: detail.installment,
    balance_after_payment: detail.invoice.outstanding_amount,
  };
}

export async function recordPayment(actor, body, headerIdempotencyKey = null) {
  const invoiceId = BigInt(body.invoice_id);
  const requestedKey = headerIdempotencyKey || body.idempotency_key || null;
  const paymentAmount = dec(body.amount);
  const paidAt = body.paid_at ?? new Date();

  if (paidAt > new Date()) {
    throw ApiError.conflict('Payment date cannot be in the future');
  }

  return model.runAccountantTx(async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const invoice = await model.findTenantRow(db, 'invoices', actor.tenantId, invoiceId, true);
    if (!invoice) throw ApiError.notFound('Invoice not found');

    // Check idempotency key on payments table safely inside transaction lock
    if (requestedKey) {
      const existingByKey = await model.findPaymentByIdempotencyKey(db, actor.tenantId, requestedKey);
      if (existingByKey) {
        const sameInvoice = existingByKey.invoice_id === invoiceId;
        const sameAmount = dec(existingByKey.amount).equals(paymentAmount);
        const sameMethod = existingByKey.payment_method === body.payment_method;
        if (!sameInvoice || !sameAmount || !sameMethod) {
          throw ApiError.conflict('This idempotency key has already been used for a different payment');
        }
        const detail = await getPaymentById(actor, String(existingByKey.id), db);
        return { ...detail.payment, invoice_status: detail.invoice.payment_status, outstanding_amount: detail.invoice.outstanding_amount, replayed: true };
      }
    }

    if (invoice.status !== 'issued') {
      throw ApiError.conflict('Payments can only be recorded against issued invoices');
    }

    if (body.payment_reference) {
      const duplicateRef = await model.findPaymentByReference(db, actor.tenantId, body.payment_method, body.payment_reference);
      if (duplicateRef) {
        throw ApiError.conflict('Duplicate payment reference for this payment method');
      }
    }

    const snapshot = await model.getInvoiceBalanceSnapshot(db, actor.tenantId, invoiceId);
    const outstanding = dec(snapshot.total_amount).minus(snapshot.paid_amount);

    if (paymentAmount.gt(outstanding)) {
      throw ApiError.conflict(`Payment amount (${moneyStr(paymentAmount)}) exceeds outstanding balance (${moneyStr(outstanding)})`);
    }

    let installmentId = null;
    if (body.installment_id) {
      installmentId = BigInt(body.installment_id);
      const installment = await model.findTenantRow(db, 'invoice_installments', actor.tenantId, installmentId, true);
      if (!installment || installment.invoice_id !== invoiceId) {
        throw ApiError.conflict('Installment does not belong to the selected invoice');
      }
      const instPaid = await model.getInstallmentPaidAmount(db, actor.tenantId, installmentId);
      if (dec(instPaid.paid_amount).plus(paymentAmount).gt(installment.amount)) {
        throw ApiError.conflict('Payment exceeds the remaining balance on the selected installment');
      }
    }

    const idempotencyKey = requestedKey || randomUUID();
    const paymentId = await model.insertTenantRow(db, 'payments', actor.tenantId, {
      invoice_id: invoiceId,
      installment_id: installmentId,
      recorded_by: actor.userId,
      amount: moneyStr(paymentAmount),
      payment_method: body.payment_method,
      payment_reference: body.payment_reference ?? null,
      idempotency_key: idempotencyKey,
      paid_at: paidAt,
      status: 'recorded',
      notes: body.notes ?? null,
    });

    const newPaid = dec(snapshot.paid_amount).plus(paymentAmount);
    const newOutstanding = dec(snapshot.total_amount).minus(newPaid);
    const dueOnStr = invoice.due_on
      ? (invoice.due_on instanceof Date ? invoice.due_on.toISOString().slice(0, 10) : String(invoice.due_on).slice(0, 10))
      : null;
    const today = localClock(new Date(), actor.timezone).date;
    const nextPaymentStatus = newOutstanding.lte(0)
      ? 'paid'
      : dueOnStr && dueOnStr < today
        ? 'overdue'
        : 'partially_paid';

    // Preserve extra lesson credit grant rule on full payment
    if (invoice.invoice_type === 'extra_lesson' && newOutstanding.lte(0) && invoice.enrollment_id) {
      const creditRow = await model.sumInvoiceExtraLessonCredits(db, actor.tenantId, invoiceId);
      const credits = Number(creditRow?.credits ?? 0);
      if (credits > 0) {
        await model.insertTenantRow(db, 'lesson_credit_entries', actor.tenantId, {
          enrollment_id: invoice.enrollment_id,
          entry_type: 'purchase',
          credit_delta: Math.round(credits),
          idempotency_key: `invoice:${invoiceId}`,
          created_by: actor.userId,
        });
      }
    }

    await model.writeAuditLog(db, actor, {
      entityType: 'payments',
      entityId: paymentId,
      operation: 'create',
      oldValues: {
        invoice_id: idStr(invoiceId),
        paid_amount: moneyStr(snapshot.paid_amount),
        outstanding_amount: moneyStr(outstanding),
      },
      newValues: {
        invoice_id: idStr(invoiceId),
        payment_amount: moneyStr(paymentAmount),
        payment_method: body.payment_method,
        payment_reference: body.payment_reference ?? null,
        paid_amount: moneyStr(newPaid),
        outstanding_amount: moneyStr(newOutstanding),
        payment_status: nextPaymentStatus,
      },
      reason: body.reason ?? 'Simulated payment recorded by accountant',
    });

    await model.writeActivityLog(db, actor, {
      action: 'payment.recorded',
      entityType: 'payments',
      entityId: paymentId,
      description: `Recorded simulated ${body.payment_method.toUpperCase()} payment of ${moneyStr(paymentAmount)} for invoice ${invoice.invoice_number}`,
      metadata: {
        invoice_id: idStr(invoiceId),
        invoice_number: invoice.invoice_number,
        amount: moneyStr(paymentAmount),
        payment_method: body.payment_method,
        outstanding_amount: moneyStr(newOutstanding),
        payment_status: nextPaymentStatus,
      },
    });

    return {
      id: idStr(paymentId),
      invoice_id: idStr(invoiceId),
      invoice_number: invoice.invoice_number,
      installment_id: idStr(installmentId),
      amount: moneyStr(paymentAmount),
      payment_method: body.payment_method,
      payment_method_label: PAYMENT_METHOD_LABELS[body.payment_method] ?? body.payment_method,
      payment_reference: body.payment_reference ?? null,
      idempotency_key: idempotencyKey,
      paid_at: paidAt.toISOString(),
      status: 'recorded',
      notes: body.notes ?? null,
      invoice_total: moneyStr(snapshot.total_amount),
      invoice_paid: moneyStr(newPaid),
      outstanding_amount: moneyStr(newOutstanding),
      payment_status: nextPaymentStatus,
      status_label: PAYMENT_STATUS_LABELS[nextPaymentStatus] ?? nextPaymentStatus,
      replayed: false,
    };
  });
}

// ---------------------------------------------------------------------------
// 4. Outstanding Fees & Installments Services
// ---------------------------------------------------------------------------

export async function listOutstanding(actor, query, db = prisma) {
  const { rows, summary, learnerDues, courseDues } = await model.listOutstandingInvoices(db, actor.tenantId, query);
  return {
    items: rows.map((row) => ({
      id: idStr(row.id),
      invoice_number: row.invoice_number,
      invoice_type: row.invoice_type,
      learner_id: idStr(row.learner_id),
      learner_code: row.learner_code ?? null,
      learner_name: row.learner_name,
      course_id: idStr(row.course_id),
      course_name: row.course_name ?? null,
      issued_on: row.issued_on,
      due_on: row.due_on ?? null,
      currency: row.currency,
      total_amount: moneyStr(row.total_amount),
      paid_amount: moneyStr(row.paid_amount),
      outstanding_amount: moneyStr(row.outstanding_amount),
      payment_status: row.payment_status,
      status_label: PAYMENT_STATUS_LABELS[row.payment_status] ?? row.payment_status,
    })),
    pagination: buildPagination(query.page, query.limit, summary?.invoice_count),
    totals: {
      invoice_count: Number(summary?.invoice_count ?? 0),
      total_outstanding: moneyStr(summary?.total_outstanding),
      overdue_total: moneyStr(summary?.overdue_total),
      partially_paid_total: moneyStr(summary?.partially_paid_total),
      unpaid_total: moneyStr(summary?.unpaid_total),
    },
    learner_dues: learnerDues.map((row) => ({
      learner_id: idStr(row.learner_id),
      learner_code: row.learner_code ?? null,
      learner_name: row.learner_name,
      invoice_count: Number(row.invoice_count ?? 0),
      outstanding_amount: moneyStr(row.outstanding_amount),
    })),
    course_dues: courseDues.map((row) => ({
      course_id: idStr(row.course_id),
      course_name: row.course_name,
      invoice_count: Number(row.invoice_count ?? 0),
      outstanding_amount: moneyStr(row.outstanding_amount),
    })),
  };
}

export async function listInstallments(actor, query, db = prisma) {
  const today = localClock(new Date(), actor.timezone).date;
  const rows = await model.listInstallmentsRaw(db, actor.tenantId, query);
  const cutoff = query.upcoming_days ? advanceDays(today, query.upcoming_days) : null;

  let items = rows.map((row) => {
    const paid = dec(row.paid_amount);
    const remaining = dec(row.amount).minus(paid);
    const status = deriveInstallmentStatus(row.amount, row.paid_amount, row.due_on, today);
    return {
      id: idStr(row.id),
      invoice_id: idStr(row.invoice_id),
      invoice_number: row.invoice_number,
      invoice_status: row.invoice_status,
      learner_id: idStr(row.learner_id),
      learner_code: row.learner_code ?? null,
      learner_name: row.learner_name,
      installment_number: Number(row.installment_number),
      due_on: row.due_on,
      currency: row.currency,
      amount: moneyStr(row.amount),
      paid_amount: moneyStr(paid),
      remaining_amount: moneyStr(remaining.lt(0) ? 0 : remaining),
      status,
    };
  });

  if (query.status) {
    items = items.filter((item) => item.status === query.status);
  }
  if (cutoff) {
    items = items.filter((item) => item.status !== 'paid' && item.due_on >= today && item.due_on <= cutoff);
  }

  if (query.sort) {
    const desc = query.sort.startsWith('-') || query.order === 'desc';
    const key = query.sort.replace(/^-/, '');
    if (['due_on', 'amount', 'paid_amount', 'remaining_amount', 'status', 'learner_name', 'invoice_number'].includes(key)) {
      items.sort((a, b) => {
        const numeric = ['amount', 'paid_amount', 'remaining_amount'].includes(key);
        const delta = numeric
          ? Number(dec(a[key]).minus(dec(b[key])))
          : String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
        return desc ? -delta : delta;
      });
    }
  }

  const total = items.length;
  const start = (query.page - 1) * query.limit;
  return {
    items: items.slice(start, start + query.limit),
    pagination: buildPagination(query.page, query.limit, total),
    summary: {
      total_amount: moneyStr(items.reduce((acc, i) => acc.plus(i.amount), dec(0))),
      paid_amount: moneyStr(items.reduce((acc, i) => acc.plus(i.paid_amount), dec(0))),
      remaining_amount: moneyStr(items.reduce((acc, i) => acc.plus(i.remaining_amount), dec(0))),
      overdue_count: items.filter((i) => i.status === 'overdue').length,
      upcoming_count: items.filter((i) => i.status === 'upcoming').length,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Expense Services
// ---------------------------------------------------------------------------

export async function listExpenses(actor, query, db = prisma) {
  const { rows, totals, byCategory, byVehicle } = await model.listExpenses(db, actor.tenantId, query);
  return {
    items: rows.map(formatExpenseRow),
    pagination: buildPagination(query.page, query.limit, totals?.total),
    summary: {
      total_amount: moneyStr(totals?.total_amount),
      by_category: byCategory.map((row) => ({
        category: row.category,
        category_label: EXPENSE_CATEGORY_LABELS[row.category] ?? row.category,
        amount: moneyStr(row.total),
      })),
      by_vehicle: byVehicle.map((row) => ({
        vehicle_id: idStr(row.vehicle_id),
        vehicle_name: row.vehicle_name,
        amount: moneyStr(row.total),
      })),
    },
  };
}

export async function getExpenseById(actor, expenseIdStr, db = prisma) {
  const row = await model.getExpenseDetailRow(db, actor.tenantId, BigInt(expenseIdStr));
  if (!row) throw ApiError.notFound('Expense not found');
  return {
    ...formatExpenseRow(row),
    maintenance_job: row.maintenance_job_id
      ? {
          id: idStr(row.maintenance_job_id),
          description: row.maintenance_description ?? null,
          status: row.maintenance_status ?? null,
        }
      : null,
  };
}

function validateExpenseRules(data) {
  const needsVehicle = ['fuel', 'service', 'repair', 'insurance'].includes(data.category);
  if (needsVehicle && !data.vehicle_id) {
    throw ApiError.conflict(`Expenses in category '${data.category}' require a vehicle_id`);
  }
  if (data.category === 'fuel' && !data.litres) {
    throw ApiError.conflict('Fuel expenses require litres');
  }
}

export async function createExpense(actor, body, idempotencyKey = null) {
  const createdId = await runOptionalIdempotent(actor, 'accountant.expense.create', idempotencyKey, body, async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    validateExpenseRules(body);

    let vehicleId = null;
    if (body.vehicle_id) {
      vehicleId = BigInt(body.vehicle_id);
      const vehicle = await model.findTenantRow(db, 'vehicles', actor.tenantId, vehicleId);
      if (!vehicle) throw ApiError.notFound('Vehicle not found');
    }

    let maintenanceJobId = null;
    if (body.maintenance_job_id) {
      maintenanceJobId = BigInt(body.maintenance_job_id);
      const job = await model.findTenantRow(db, 'maintenance_jobs', actor.tenantId, maintenanceJobId);
      if (!job) throw ApiError.notFound('Maintenance job not found');
      if (!vehicleId || job.vehicle_id !== vehicleId) {
        throw ApiError.conflict('Maintenance job belongs to a different vehicle');
      }
    }

    const expenseId = await model.insertTenantRow(db, 'expenses', actor.tenantId, {
      vehicle_id: vehicleId,
      maintenance_job_id: maintenanceJobId,
      recorded_by: actor.userId,
      category: body.category,
      description: body.description,
      amount: moneyStr(body.amount),
      expense_date: body.expense_date,
      litres: body.litres != null ? moneyStr(body.litres) : null,
      odometer_km: body.odometer_km != null ? dec(body.odometer_km).toFixed(1) : null,
      receipt_storage_key: body.receipt_storage_key ?? null,
      status: 'recorded',
    });

    const newValues = {
      category: body.category,
      description: body.description,
      amount: moneyStr(body.amount),
      expense_date: body.expense_date,
      vehicle_id: idStr(vehicleId),
      maintenance_job_id: idStr(maintenanceJobId),
      status: 'recorded',
    };

    await model.writeAuditLog(db, actor, {
      entityType: 'expenses',
      entityId: expenseId,
      operation: 'create',
      newValues,
      reason: body.reason ?? 'Expense recorded by accountant',
    });
    await model.writeActivityLog(db, actor, {
      action: 'expense.recorded',
      entityType: 'expenses',
      entityId: expenseId,
      description: `Recorded ${body.category} expense of ${moneyStr(body.amount)}: ${body.description}`,
      metadata: newValues,
    });

    return { id: idStr(expenseId) };
  });
  if (createdId?.replayed) {
    const detail = await getExpenseById(actor, String(createdId.id));
    return { ...detail, replayed: true };
  }
  return getExpenseById(actor, String(createdId.id));
}

export async function updateExpense(actor, expenseIdStr, body) {
  const expenseId = BigInt(expenseIdStr);
  await model.runAccountantTx(async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const existing = await model.findTenantRow(db, 'expenses', actor.tenantId, expenseId, true);
    if (!existing) throw ApiError.notFound('Expense not found');

    const linkedPayroll = await model.findLinkedPayrollForExpense(db, actor.tenantId, expenseId);
    if (linkedPayroll) {
      throw ApiError.conflict('Expenses generated by instructor payroll settlement cannot be modified or voided');
    }
    if (existing.status === 'voided' && body.status !== 'recorded') {
      throw ApiError.conflict('Voided expenses cannot be edited');
    }

    const nextCategory = body.category ?? existing.category;
    const nextVehicleId = body.vehicle_id !== undefined ? (body.vehicle_id ? BigInt(body.vehicle_id) : null) : existing.vehicle_id;
    const nextMaintenanceId = body.maintenance_job_id !== undefined ? (body.maintenance_job_id ? BigInt(body.maintenance_job_id) : null) : existing.maintenance_job_id;
    const nextLitres = body.litres !== undefined ? body.litres : existing.litres;

    validateExpenseRules({ category: nextCategory, vehicle_id: nextVehicleId, litres: nextLitres });

    if (nextVehicleId) {
      const vehicle = await model.findTenantRow(db, 'vehicles', actor.tenantId, nextVehicleId);
      if (!vehicle) throw ApiError.notFound('Vehicle not found');
    }
    if (nextMaintenanceId) {
      const job = await model.findTenantRow(db, 'maintenance_jobs', actor.tenantId, nextMaintenanceId);
      if (!job) throw ApiError.notFound('Maintenance job not found');
      if (!nextVehicleId || job.vehicle_id !== nextVehicleId) {
        throw ApiError.conflict('Maintenance job belongs to a different vehicle');
      }
    }

    const patchData = {};
    if (body.category !== undefined) patchData.category = body.category;
    if (body.description !== undefined) patchData.description = body.description;
    if (body.amount !== undefined) patchData.amount = moneyStr(body.amount);
    if (body.expense_date !== undefined) patchData.expense_date = body.expense_date;
    if (body.vehicle_id !== undefined) patchData.vehicle_id = nextVehicleId;
    if (body.maintenance_job_id !== undefined) patchData.maintenance_job_id = nextMaintenanceId;
    if (body.litres !== undefined) patchData.litres = body.litres != null ? moneyStr(body.litres) : null;
    if (body.odometer_km !== undefined) patchData.odometer_km = body.odometer_km != null ? dec(body.odometer_km).toFixed(1) : null;
    if (body.status !== undefined) patchData.status = body.status;

    if (Object.keys(patchData).length > 0) {
      await model.updateTenantRow(db, 'expenses', actor.tenantId, expenseId, patchData);
    }

    const oldValues = {
      category: existing.category,
      description: existing.description,
      amount: moneyStr(existing.amount),
      expense_date: existing.expense_date instanceof Date ? existing.expense_date.toISOString().slice(0, 10) : String(existing.expense_date).slice(0, 10),
      vehicle_id: idStr(existing.vehicle_id),
      status: existing.status,
    };

    const action = body.status === 'voided' ? 'expense.voided' : 'expense.updated';
    await model.writeAuditLog(db, actor, {
      entityType: 'expenses',
      entityId: expenseId,
      operation: body.status === 'voided' ? 'void' : 'update',
      oldValues,
      newValues: patchData,
      reason: body.reason ?? null,
    });
    await model.writeActivityLog(db, actor, {
      action,
      entityType: 'expenses',
      entityId: expenseId,
      description: `${action}: ${existing.description}`,
      metadata: { oldValues, newValues: patchData },
    });
  });
  return getExpenseById(actor, expenseIdStr);
}

// ---------------------------------------------------------------------------
// 6. Instructor Payroll Services
// ---------------------------------------------------------------------------

export function computePayrollFromLessons(instructorHourlyRate, lessons, periodStart, periodEnd, timezone, additionalPayment = '0.00') {
  const includedLessons = [];
  let teachingMinutes = 0;

  for (const lesson of lessons) {
    if (!lesson.actual_start_at || !lesson.actual_end_at) continue;
    const endDate = localClock(lesson.actual_end_at, timezone).date;
    if (endDate < periodStart || endDate > periodEnd) continue;
    const durationMin = Math.max(0, Math.floor((new Date(lesson.actual_end_at) - new Date(lesson.actual_start_at)) / 60000));
    teachingMinutes += durationMin;
    includedLessons.push({
      id: idStr(lesson.id),
      learner_id: idStr(lesson.learner_id),
      learner_name: lesson.learner_name ?? null,
      lesson_type: lesson.lesson_type,
      date: endDate,
      actual_start_at: lesson.actual_start_at,
      actual_end_at: lesson.actual_end_at,
      duration_minutes: durationMin,
    });
  }

  const rate = dec(instructorHourlyRate);
  const additional = dec(additionalPayment);
  const baseWages = rate.mul(teachingMinutes).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const totalWages = baseWages.plus(additional).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  if (totalWages.lt(0) || additional.lt(0) || rate.lt(0)) {
    throw ApiError.conflict('Payroll amounts and rates cannot be negative');
  }

  return {
    teaching_minutes: teachingMinutes,
    teaching_hours: dec(teachingMinutes).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2),
    hourly_rate: moneyStr(rate),
    base_wages: moneyStr(baseWages),
    additional_payment: moneyStr(additional),
    total_wages: moneyStr(totalWages),
    included_lessons: includedLessons,
  };
}

export async function listPayroll(actor, query, db = prisma) {
  const { rows, totals } = await model.listPayroll(db, actor.tenantId, query);
  return {
    items: rows.map(formatPayrollRow),
    pagination: buildPagination(query.page, query.limit, totals?.total),
    summary: {
      total_amount: moneyStr(totals?.total_amount),
      paid_amount: moneyStr(totals?.paid_amount),
      pending_amount: moneyStr(totals?.pending_amount),
      total_teaching_minutes: Number(totals?.total_teaching_minutes ?? 0),
      total_teaching_hours: dec(totals?.total_teaching_minutes ?? 0).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2),
    },
  };
}

export async function getPayrollById(actor, payrollIdStr, db = prisma) {
  const payrollId = BigInt(payrollIdStr);
  const row = await model.getPayrollDetailRow(db, actor.tenantId, payrollId);
  if (!row) throw ApiError.notFound('Payroll record not found');

  const fromUtc = new Date(Date.parse(`${row.period_start}T00:00:00Z`) - DAY_MS);
  const toUtc = new Date(Date.parse(`${row.period_end}T00:00:00Z`) + 2 * DAY_MS);
  const lessons = await model.listCompletedLessonsForPayroll(db, actor.tenantId, row.instructor_id, fromUtc, toUtc);
  const breakdown = computePayrollFromLessons(row.hourly_rate, lessons, row.period_start, row.period_end, actor.timezone, row.additional_payment);

  return {
    ...formatPayrollRow(row),
    instructor: {
      id: idStr(row.instructor_id),
      full_name: row.instructor_name,
      employee_code: row.employee_code ?? null,
      phone: row.instructor_phone ?? null,
    },
    expense: row.expense_id
      ? {
          id: idStr(row.expense_id),
          description: row.expense_description,
          amount: moneyStr(row.expense_amount),
          expense_date: row.expense_date,
          status: row.expense_status,
        }
      : null,
    lessons: breakdown.included_lessons,
  };
}

export async function calculatePayroll(actor, body, idempotencyKey = null) {
  const instructorId = BigInt(body.instructor_id);
  const fromUtc = new Date(Date.parse(`${body.period_start}T00:00:00Z`) - DAY_MS);
  const toUtc = new Date(Date.parse(`${body.period_end}T00:00:00Z`) + 2 * DAY_MS);

  if (!body.persist) {
    const instructor = await model.findTenantRow(prisma, 'instructors', actor.tenantId, instructorId);
    if (!instructor) throw ApiError.notFound('Instructor not found');
    const [lessons, overlap] = await Promise.all([
      model.listCompletedLessonsForPayroll(prisma, actor.tenantId, instructorId, fromUtc, toUtc),
      model.findPayrollOverlap(prisma, actor.tenantId, instructorId, body.period_start, body.period_end),
    ]);
    const calc = computePayrollFromLessons(instructor.hourly_rate, lessons, body.period_start, body.period_end, actor.timezone, body.additional_payment);
    return {
      persisted: false,
      instructor: {
        id: idStr(instructor.id),
        full_name: instructor.full_name,
        employee_code: instructor.employee_code ?? null,
      },
      period_start: body.period_start,
      period_end: body.period_end,
      has_overlap: Boolean(overlap),
      ...calc,
    };
  }

  return runOptionalIdempotent(actor, 'accountant.payroll.create', idempotencyKey, body, async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const instructor = await model.findTenantRow(db, 'instructors', actor.tenantId, instructorId);
    if (!instructor) throw ApiError.notFound('Instructor not found');

    const overlap = await model.findPayrollOverlap(db, actor.tenantId, instructorId, body.period_start, body.period_end);
    if (overlap) {
      throw ApiError.conflict(`Payroll period overlaps existing item (${overlap.period_start} to ${overlap.period_end})`);
    }

    const lessons = await model.listCompletedLessonsForPayroll(db, actor.tenantId, instructorId, fromUtc, toUtc);
    const calc = computePayrollFromLessons(instructor.hourly_rate, lessons, body.period_start, body.period_end, actor.timezone, body.additional_payment);

    const payrollId = await model.insertTenantRow(db, 'payroll_items', actor.tenantId, {
      instructor_id: instructorId,
      period_start: body.period_start,
      period_end: body.period_end,
      teaching_minutes: calc.teaching_minutes,
      hourly_rate: calc.hourly_rate,
      additional_payment: calc.additional_payment,
      amount: calc.total_wages,
      status: 'draft',
    });

    const newValues = {
      instructor_id: idStr(instructorId),
      period_start: body.period_start,
      period_end: body.period_end,
      teaching_minutes: calc.teaching_minutes,
      hourly_rate: calc.hourly_rate,
      additional_payment: calc.additional_payment,
      amount: calc.total_wages,
      status: 'draft',
    };

    await model.writeAuditLog(db, actor, {
      entityType: 'payroll_items',
      entityId: payrollId,
      operation: 'create',
      newValues,
      reason: body.reason ?? 'Payroll calculated by accountant',
    });
    await model.writeActivityLog(db, actor, {
      action: 'payroll.calculated',
      entityType: 'payroll_items',
      entityId: payrollId,
      description: `Calculated payroll for ${instructor.full_name} (${body.period_start} to ${body.period_end}): ${calc.total_wages}`,
      metadata: newValues,
    });

    return {
      persisted: true,
      id: idStr(payrollId),
      status: 'draft',
      instructor: {
        id: idStr(instructor.id),
        full_name: instructor.full_name,
        employee_code: instructor.employee_code ?? null,
      },
      period_start: body.period_start,
      period_end: body.period_end,
      ...calc,
    };
  });
}

export async function updatePayroll(actor, payrollIdStr, body) {
  const payrollId = BigInt(payrollIdStr);
  await model.runAccountantTx(async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const existing = await model.findTenantRow(db, 'payroll_items', actor.tenantId, payrollId, true);
    if (!existing) throw ApiError.notFound('Payroll record not found');

    if (existing.status === 'paid') {
      throw ApiError.conflict('Settled payroll records cannot be modified');
    }
    if (existing.status === 'cancelled' && body.status !== 'draft') {
      throw ApiError.conflict('Cancelled payroll records cannot be edited');
    }

    const additional = body.additional_payment !== undefined ? dec(body.additional_payment) : dec(existing.additional_payment);
    const baseWages = dec(existing.hourly_rate).mul(Number(existing.teaching_minutes)).div(60).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const newTotal = baseWages.plus(additional).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const nextStatus = body.status ?? existing.status;

    const patchData = {
      additional_payment: moneyStr(additional),
      amount: moneyStr(newTotal),
      status: nextStatus,
    };
    await model.updateTenantRow(db, 'payroll_items', actor.tenantId, payrollId, patchData);

    const oldValues = {
      additional_payment: moneyStr(existing.additional_payment),
      amount: moneyStr(existing.amount),
      status: existing.status,
    };

    await model.writeAuditLog(db, actor, {
      entityType: 'payroll_items',
      entityId: payrollId,
      operation: 'update',
      oldValues,
      newValues: patchData,
      reason: body.reason ?? null,
    });
    await model.writeActivityLog(db, actor, {
      action: 'payroll.updated',
      entityType: 'payroll_items',
      entityId: payrollId,
      description: `Updated payroll item #${payrollId} status=${nextStatus} amount=${moneyStr(newTotal)}`,
      metadata: { oldValues, newValues: patchData },
    });
  });
  return getPayrollById(actor, payrollIdStr);
}

export async function settlePayroll(actor, payrollIdStr, body, idempotencyKey = null) {
  const payrollId = BigInt(payrollIdStr);
  return runOptionalIdempotent(actor, 'accountant.payroll.settle', idempotencyKey, { payrollId: payrollIdStr, ...body }, async (db) => {
    const settings = await model.lockTenantSettings(db, actor.tenantId);
    assertDemoSchool(settings);

    const item = await model.findTenantRow(db, 'payroll_items', actor.tenantId, payrollId, true);
    if (!item) throw ApiError.notFound('Payroll record not found');

    if (item.status === 'paid' || item.expense_id != null) {
      throw ApiError.conflict('Payroll record has already been settled');
    }
    if (!['draft', 'approved'].includes(item.status) || dec(item.amount).lte(0)) {
      throw ApiError.conflict('Only draft or approved payroll records with a positive amount can be settled');
    }

    const instructor = await model.findTenantRow(db, 'instructors', actor.tenantId, item.instructor_id);
    const today = localClock(new Date(), actor.timezone).date;
    const paidAt = new Date();
    const startStr = item.period_start instanceof Date ? item.period_start.toISOString().slice(0, 10) : String(item.period_start).slice(0, 10);
    const endStr = item.period_end instanceof Date ? item.period_end.toISOString().slice(0, 10) : String(item.period_end).slice(0, 10);

    const expenseId = await model.insertTenantRow(db, 'expenses', actor.tenantId, {
      category: 'instructor_wages',
      description: `Instructor payroll #${payrollId} · ${instructor?.full_name ?? 'Instructor'} (${startStr} to ${endStr})`,
      amount: moneyStr(item.amount),
      expense_date: today,
      recorded_by: actor.userId,
      status: 'recorded',
    });

    await model.updateTenantRow(db, 'payroll_items', actor.tenantId, payrollId, {
      status: 'paid',
      expense_id: expenseId,
      paid_at: paidAt,
    });

    await model.writeAuditLog(db, actor, {
      entityType: 'payroll_items',
      entityId: payrollId,
      operation: 'settle',
      oldValues: { status: item.status, expense_id: null },
      newValues: { status: 'paid', expense_id: idStr(expenseId), paid_at: paidAt.toISOString(), amount: moneyStr(item.amount) },
      reason: body.reason ?? 'Simulated payroll settlement',
    });
    await model.writeActivityLog(db, actor, {
      action: 'payroll.settled',
      entityType: 'payroll_items',
      entityId: payrollId,
      description: `Settled simulated payroll #${payrollId} (${moneyStr(item.amount)}) and linked expense #${expenseId}`,
      metadata: { payroll_id: idStr(payrollId), expense_id: idStr(expenseId), amount: moneyStr(item.amount) },
    });

    return {
      id: idStr(payrollId),
      expense_id: idStr(expenseId),
      status: 'paid',
      amount: moneyStr(item.amount),
      paid_at: paidAt.toISOString(),
    };
  });
}

// ---------------------------------------------------------------------------
// 7. Vehicle Financial Costs (read-only)
// ---------------------------------------------------------------------------

export async function getVehicleCosts(actor, query, db = prisma) {
  const range = resolveDateRange(query, actor.timezone, 'this_month');
  const rows = await model.listVehicleFinancialCosts(db, actor.tenantId, query, range.from, range.to, range.startUtc, range.endUtc);

  let items = rows.map((row) => {
    const completedLessons = Number(row.completed_lessons ?? 0);
    const totalCost = dec(row.total_cost);
    return {
      id: idStr(row.id),
      vehicle_code: row.vehicle_code,
      name: row.name,
      registration_number: row.registration_number,
      vehicle_type: row.vehicle_type,
      status: row.status,
      fuel_cost: moneyStr(row.fuel_cost),
      service_cost: moneyStr(row.service_cost),
      repair_cost: moneyStr(row.repair_cost),
      insurance_cost: moneyStr(row.insurance_cost),
      other_cost: moneyStr(row.other_cost),
      total_cost: moneyStr(totalCost),
      litres_total: moneyStr(row.litres_total),
      completed_lessons: completedLessons,
      completed_maintenance_jobs: Number(row.completed_maintenance_jobs ?? 0),
      cost_per_lesson: completedLessons > 0 ? moneyStr(totalCost.div(completedLessons)) : null,
    };
  });

  if (query.sort) {
    const desc = query.sort.startsWith('-') || query.order === 'desc';
    const key = query.sort.replace(/^-/, '');
    if (['name', 'fuel_cost', 'service_cost', 'repair_cost', 'insurance_cost', 'total_cost', 'completed_lessons'].includes(key)) {
      items.sort((a, b) => {
        const delta = key === 'name'
          ? a.name.localeCompare(b.name)
          : key === 'completed_lessons'
            ? a.completed_lessons - b.completed_lessons
            : Number(dec(a[key]).minus(dec(b[key])));
        return desc ? -delta : delta;
      });
    }
  }

  const fleetTotals = {
    fuel_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.fuel_cost), dec(0))),
    service_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.service_cost), dec(0))),
    repair_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.repair_cost), dec(0))),
    insurance_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.insurance_cost), dec(0))),
    other_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.other_cost), dec(0))),
    total_cost: moneyStr(items.reduce((acc, v) => acc.plus(v.total_cost), dec(0))),
    litres_total: moneyStr(items.reduce((acc, v) => acc.plus(v.litres_total), dec(0))),
  };

  const total = items.length;
  const start = (query.page - 1) * query.limit;
  return {
    range: { preset: range.preset, from: range.from, to: range.to, currency: actor.currency },
    items: items.slice(start, start + query.limit),
    pagination: buildPagination(query.page, query.limit, total),
    totals: fleetTotals,
  };
}

// ---------------------------------------------------------------------------
// 8. Reports & Analytics + Safe CSV Export
// ---------------------------------------------------------------------------

function isoWeekKey(dateStr) {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  const dayNum = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  const weekNum = 1 + Math.round((dt - firstThursday) / (7 * DAY_MS));
  return `${dt.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

async function buildTimeSeries(actor, range, bucketFn, db) {
  const [payments, expenses] = await Promise.all([
    model.listDashboardPayments(db, actor.tenantId, range.startUtc, range.endUtc),
    model.listExpenses(db, actor.tenantId, { page: 1, limit: 1000, status: 'recorded', from: range.from, to: range.to }),
  ]);

  const buckets = new Map();
  const ensure = (key) => {
    if (!buckets.has(key)) buckets.set(key, { income: dec(0), expenses: dec(0) });
    return buckets.get(key);
  };

  for (const payment of payments) {
    const dayStr = localClock(payment.paid_at, actor.timezone).date;
    const bucket = ensure(bucketFn(dayStr));
    bucket.income = bucket.income.plus(payment.amount);
  }
  for (const expense of expenses.rows) {
    const bucket = ensure(bucketFn(expense.expense_date));
    bucket.expenses = bucket.expenses.plus(expense.amount);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, vals]) => ({
      period,
      income: moneyStr(vals.income),
      expenses: moneyStr(vals.expenses),
      net: moneyStr(vals.income.minus(vals.expenses)),
    }));
}

export async function getReports(actor, query, db = prisma) {
  const range = resolveDateRange(query, actor.timezone, 'this_month');
  let payload;
  let csvHeaders = null;
  let csvRows = null;

  switch (query.type) {
    case 'summary':
    case 'revenue': {
      const dash = await getDashboard(actor, query, db);
      payload = {
        type: query.type,
        range: dash.range,
        summary: dash.summary,
        revenue_by_course: dash.revenue_by_course,
        expense_distribution: dash.expense_distribution,
        collections_trend: dash.collections_trend,
        income_vs_expense: dash.income_vs_expense,
      };
      csvHeaders = [
        { key: 'course', label: 'Course' },
        { key: 'amount', label: 'Revenue' },
      ];
      csvRows = dash.revenue_by_course.map((r) => ({ course: r.name, amount: r.amount }));
      break;
    }
    case 'invoices': {
      const res = await listInvoices(actor, { ...query, from: range.from, to: range.to }, db);
      payload = { type: 'invoices', range: { preset: range.preset, from: range.from, to: range.to }, ...res };
      csvHeaders = [
        { key: 'invoice_number', label: 'Invoice Number' },
        { key: 'learner_name', label: 'Learner' },
        { key: 'issued_on', label: 'Issued On' },
        { key: 'due_on', label: 'Due On' },
        { key: 'school_charges_amount', label: 'School Charges' },
        { key: 'government_fee_amount', label: 'Government Fees' },
        { key: 'tax_amount', label: 'Tax' },
        { key: 'total_amount', label: 'Total' },
        { key: 'paid_amount', label: 'Paid' },
        { key: 'outstanding_amount', label: 'Balance' },
        { key: 'status_label', label: 'Status' },
      ];
      csvRows = res.items;
      break;
    }
    case 'payments': {
      const res = await listPayments(actor, { ...query, from: range.from, to: range.to }, db);
      payload = { type: 'payments', range: { preset: range.preset, from: range.from, to: range.to }, ...res };
      csvHeaders = [
        { key: 'id', label: 'Payment ID' },
        { key: 'invoice_number', label: 'Invoice Number' },
        { key: 'learner_name', label: 'Learner' },
        { key: 'payment_method_label', label: 'Method' },
        { key: 'payment_reference', label: 'Reference' },
        { key: 'amount', label: 'Amount' },
        { key: 'paid_at', label: 'Paid At' },
        { key: 'status', label: 'Status' },
      ];
      csvRows = res.items;
      break;
    }
    case 'outstanding': {
      const res = await listOutstanding(actor, { ...query, from: range.from, to: range.to }, db);
      payload = { type: 'outstanding', range: { preset: range.preset, from: range.from, to: range.to }, ...res };
      csvHeaders = [
        { key: 'invoice_number', label: 'Invoice Number' },
        { key: 'learner_name', label: 'Learner' },
        { key: 'course_name', label: 'Course' },
        { key: 'due_on', label: 'Due Date' },
        { key: 'total_amount', label: 'Total' },
        { key: 'paid_amount', label: 'Paid' },
        { key: 'outstanding_amount', label: 'Outstanding' },
        { key: 'status_label', label: 'Status' },
      ];
      csvRows = res.items;
      break;
    }
    case 'expenses': {
      const res = await listExpenses(actor, { ...query, from: range.from, to: range.to }, db);
      payload = { type: 'expenses', range: { preset: range.preset, from: range.from, to: range.to }, ...res };
      csvHeaders = [
        { key: 'expense_date', label: 'Date' },
        { key: 'category_label', label: 'Category' },
        { key: 'vehicle_name', label: 'Vehicle' },
        { key: 'description', label: 'Description' },
        { key: 'amount', label: 'Amount' },
        { key: 'status', label: 'Status' },
      ];
      csvRows = res.items;
      break;
    }
    case 'payroll': {
      const res = await listPayroll(actor, { ...query, from: range.from, to: range.to }, db);
      payload = { type: 'payroll', range: { preset: range.preset, from: range.from, to: range.to }, ...res };
      csvHeaders = [
        { key: 'instructor_name', label: 'Instructor' },
        { key: 'period_start', label: 'Period Start' },
        { key: 'period_end', label: 'Period End' },
        { key: 'teaching_hours', label: 'Hours' },
        { key: 'hourly_rate', label: 'Hourly Rate' },
        { key: 'additional_payment', label: 'Additional' },
        { key: 'amount', label: 'Total Wages' },
        { key: 'status', label: 'Status' },
      ];
      csvRows = res.items;
      break;
    }
    case 'course_revenue': {
      const dash = await getDashboard(actor, query, db);
      payload = { type: 'course_revenue', range: dash.range, items: dash.revenue_by_course };
      csvHeaders = [
        { key: 'name', label: 'Course' },
        { key: 'amount', label: 'Revenue' },
      ];
      csvRows = dash.revenue_by_course;
      break;
    }
    case 'vehicle_costs': {
      const res = await getVehicleCosts(actor, query, db);
      payload = { type: 'vehicle_costs', ...res };
      csvHeaders = [
        { key: 'name', label: 'Vehicle' },
        { key: 'registration_number', label: 'Registration' },
        { key: 'fuel_cost', label: 'Fuel' },
        { key: 'service_cost', label: 'Service' },
        { key: 'repair_cost', label: 'Repair' },
        { key: 'insurance_cost', label: 'Insurance' },
        { key: 'other_cost', label: 'Other' },
        { key: 'total_cost', label: 'Total Cost' },
      ];
      csvRows = res.items;
      break;
    }
    case 'daily': {
      const series = await buildTimeSeries(actor, range, (d) => d, db);
      payload = { type: 'daily', range: { preset: range.preset, from: range.from, to: range.to }, items: series };
      csvHeaders = [
        { key: 'period', label: 'Date' },
        { key: 'income', label: 'Income' },
        { key: 'expenses', label: 'Expenses' },
        { key: 'net', label: 'Net' },
      ];
      csvRows = series;
      break;
    }
    case 'weekly': {
      const series = await buildTimeSeries(actor, range, isoWeekKey, db);
      payload = { type: 'weekly', range: { preset: range.preset, from: range.from, to: range.to }, items: series };
      csvHeaders = [
        { key: 'period', label: 'Week' },
        { key: 'income', label: 'Income' },
        { key: 'expenses', label: 'Expenses' },
        { key: 'net', label: 'Net' },
      ];
      csvRows = series;
      break;
    }
    case 'monthly':
    case 'income_vs_expense': {
      const series = await buildTimeSeries(actor, range, (d) => d.slice(0, 7), db);
      payload = { type: query.type, range: { preset: range.preset, from: range.from, to: range.to }, items: series };
      csvHeaders = [
        { key: 'period', label: 'Month' },
        { key: 'income', label: 'Income' },
        { key: 'expenses', label: 'Expenses' },
        { key: 'net', label: 'Net' },
      ];
      csvRows = series;
      break;
    }
    default:
      throw ApiError.badRequest('Unsupported report type');
  }

  if (query.format === 'csv') {
    await model.writeActivityLog(db, actor, {
      action: 'report.exported',
      entityType: 'reports',
      description: `Exported ${query.type} report (${range.from} to ${range.to}) as CSV`,
      metadata: { type: query.type, from: range.from, to: range.to, rows: csvRows.length },
    });
    return {
      format: 'csv',
      filename: `accountant-${query.type}-${range.from}-to-${range.to}.csv`,
      csv: toCsv(csvHeaders, csvRows),
    };
  }

  return { format: 'json', data: payload };
}

export async function logSystemErrorSafe(err, req) {
  try {
    const statusCode = err?.statusCode ?? 500;
    const level = statusCode >= 500 ? 'error' : 'warn';
    const safeMessage = String(err?.message ?? 'Accountant API error').slice(0, 1000);
    await model.writeSystemLog({
      tenantId: req.accountant?.tenantId ?? null,
      userId: req.accountant?.userId ?? null,
      level,
      source: `accountant:${req.method}:${req.path}`,
      message: safeMessage,
      stackTrace: statusCode >= 500 && err?.stack ? String(err.stack).slice(0, 4000) : null,
      requestId: req.id ? String(req.id) : null,
      metadata: { statusCode, errorName: err?.name ?? 'Error' },
    });
  } catch {
    // Best-effort logging must never mask the primary error response.
  }
}
