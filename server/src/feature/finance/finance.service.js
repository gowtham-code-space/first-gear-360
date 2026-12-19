import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';
import { localClock } from '../scheduling/scheduling.service.js';
import { getReportSummary, listCourseRevenue, listVehicleCosts, findPayrollOverlap } from './finance.model.js';

const decimal = (value) => new Prisma.Decimal(value);

const amount = (value) => decimal(value).toFixed(2);

const simulatedOnly = async (db, actor) => {
  const tenant = await one(db, sql`SELECT is_demo, currency FROM tenants WHERE id = ${actor.tenantId}`);
  if (!tenant?.is_demo) throw ApiError.forbidden('Simulated finance operations require a demo school');
  return tenant;
};

export async function invoiceCreate(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  const tenant = await simulatedOnly(db, actor);
  if (body.due_on && body.due_on < body.issued_on) throw ApiError.conflict('Invoice due date precedes the issue date');
  const learner = await requireRow(db, 'learners', actor.tenantId, BigInt(body.learner_id));
  const enrollment = body.enrollment_id && await requireRow(db, 'enrollments', actor.tenantId, BigInt(body.enrollment_id));
  if (enrollment && enrollment.learner_id !== learner.id) throw ApiError.conflict('Enrolment belongs to another learner');
  const taxDetails = await one(db, sql`SELECT gst_rate, prices_include_gst, default_extra_lesson_price FROM school_settings
    WHERE tenant_id = ${actor.tenantId}`);
  if (body.invoice_type === 'extra_lesson' && (!enrollment || !taxDetails ||
    body.lines.some((line) => line.charge_type !== 'extra_lesson'
      || !decimal(line.unit_price).equals(taxDetails.default_extra_lesson_price))
    || body.lines.reduce((sum, item) => sum + item.quantity, 0) > 32767)) {
    throw ApiError.conflict('An extra lesson invoice must use the school rate and belong to an enrolment');
  }
  const invoiceId = await insert(db, 'invoices', {
    tenant_id: actor.tenantId, learner_id: learner.id, enrollment_id: enrollment?.id ?? null,
    invoice_number: body.invoice_number, invoice_type: body.invoice_type, issued_on: body.issued_on,
    due_on: body.due_on ?? null, currency: tenant.currency, issued_by: actor.userId,
  });
  let total = decimal(0);
  for (const item of body.lines) {
    if (item.charge_type === 'government_fee' && item.tax_rate && Number(item.tax_rate) !== 0) {
      throw ApiError.conflict('Simulated government fee lines must have zero school tax');
    }
    const rate = decimal(item.charge_type === 'government_fee' ? 0 : item.tax_rate ?? taxDetails?.gst_rate ?? 0);
    const grossUnit = decimal(item.unit_price);
    const netUnit = taxDetails?.prices_include_gst && rate.gt(0)
      ? grossUnit.div(decimal(1).plus(rate.div(100))).toDecimalPlaces(2) : grossUnit;
    const net = netUnit.mul(item.quantity);
    const tax = net.mul(rate).div(100).toDecimalPlaces(2);
    total = total.plus(net).plus(tax);
    if (total.gt('9999999999.99')) throw ApiError.conflict('Invoice total exceeds the supported amount');
    await insert(db, 'invoice_lines', {
      tenant_id: actor.tenantId, invoice_id: invoiceId, description: item.description, charge_type: item.charge_type,
      quantity: item.quantity, unit_price: amount(netUnit), tax_rate: amount(rate), tax_amount: amount(tax),
    });
  }
  if (body.installments.length) {
    const sum = body.installments.reduce((value, item) => value.plus(item.amount), decimal(0));
    if (!total.equals(sum) || body.installments.some((item, index) => item.due_on < body.issued_on ||
        (index > 0 && item.due_on < body.installments[index - 1].due_on))) {
      throw ApiError.conflict('Installments must total the invoice balance and be in due-date order');
    }
    for (const [index, installment] of body.installments.entries()) {
      await insert(db, 'invoice_installments', { tenant_id: actor.tenantId, invoice_id: invoiceId,
        installment_number: index + 1, ...installment });
    }
  }
  await audit(db, actor, 'invoices', invoiceId, 'create');
  return { id: invoiceId, total: amount(total), status: 'draft' };
}

export async function invoiceStatus(db, actor, body, invoiceId) {
  await simulatedOnly(db, actor);
  const invoice = await requireRow(db, 'invoices', actor.tenantId, invoiceId, true);
  const balance = await one(db, sql`SELECT paid_amount FROM v_invoice_balances WHERE tenant_id = ${actor.tenantId} AND invoice_id = ${invoiceId}`);
  if (invoice.status === 'cancelled' || (body.status === 'issued' && invoice.status !== 'draft')
      || (body.status === 'cancelled' && decimal(balance.paid_amount).gt(0))) throw ApiError.conflict('Invalid invoice transition');
  await update(db, 'invoices', actor.tenantId, invoiceId, body);
  await audit(db, actor, 'invoices', invoiceId, 'update');
  return { id: invoiceId, status: body.status };
}

export async function invoicePayment(db, actor, body, invoiceId) {
  await lockTenant(db, actor.tenantId);
  await simulatedOnly(db, actor);
  const invoice = await requireRow(db, 'invoices', actor.tenantId, invoiceId, true);
  const balance = await one(db, sql`SELECT outstanding_amount FROM v_invoice_balances
    WHERE tenant_id = ${actor.tenantId} AND invoice_id = ${invoiceId}`);
  const payment = decimal(body.amount);
  const paidAt = body.paid_at ?? new Date();
  if (invoice.status !== 'issued' || payment.gt(balance.outstanding_amount) || paidAt > new Date()) {
    throw ApiError.conflict('Payment requires an issued invoice, a current date and sufficient outstanding balance');
  }
  if (body.installment_id) {
    const installment = await requireRow(db, 'invoice_installments', actor.tenantId, BigInt(body.installment_id));
    const paid = await one(db, sql`SELECT COALESCE(SUM(amount),0) AS amount FROM payments WHERE tenant_id = ${actor.tenantId}
      AND installment_id = ${installment.id} AND status = 'recorded'`);
    if (installment.invoice_id !== invoiceId || payment.plus(paid.amount).gt(installment.amount)) {
      throw ApiError.conflict('Payment exceeds the selected installment or belongs to another invoice');
    }
  }
  const paymentId = await insert(db, 'payments', {
    tenant_id: actor.tenantId, invoice_id: invoiceId, ...body, paid_at: paidAt,
    recorded_by: actor.userId, idempotency_key: randomUUID(),
  });
  if (invoice.invoice_type === 'extra_lesson' && payment.equals(balance.outstanding_amount)) {
    const { credits } = await one(db, sql`SELECT SUM(quantity) AS credits FROM invoice_lines
      WHERE tenant_id = ${actor.tenantId} AND invoice_id = ${invoiceId} AND charge_type = 'extra_lesson'`);
    if (Number(credits) > 0) await insert(db, 'lesson_credit_entries', {
      tenant_id: actor.tenantId, enrollment_id: invoice.enrollment_id, entry_type: 'purchase',
      credit_delta: Number(credits), idempotency_key: `invoice:${invoiceId}`, created_by: actor.userId,
    });
  }
  await audit(db, actor, 'payments', paymentId, 'create');
  return { id: paymentId, outstanding_amount: amount(decimal(balance.outstanding_amount).minus(payment)) };
}

export async function expenseRecord(db, actor, body) {
  await simulatedOnly(db, actor);
  if ((['fuel', 'service', 'repair', 'insurance'].includes(body.category) && !body.vehicle_id)
     || (body.category === 'fuel' && !body.litres)) throw ApiError.conflict('Vehicle expenses require a vehicle and fuel requires litres');
  if (body.maintenance_job_id) {
    const job = await requireRow(db, 'maintenance_jobs', actor.tenantId, BigInt(body.maintenance_job_id));
    if (String(job.vehicle_id) !== body.vehicle_id) throw ApiError.conflict('Maintenance job belongs to a different vehicle');
  }
  const expenseId = await insert(db, 'expenses', { tenant_id: actor.tenantId, recorded_by: actor.userId, ...body });
  await audit(db, actor, 'expenses', expenseId, 'create');
  return { id: expenseId };
}

export async function payrollCreate(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  await simulatedOnly(db, actor);
  const instructor = await requireRow(db, 'instructors', actor.tenantId, BigInt(body.instructor_id));
  const overlap = await findPayrollOverlap(db, actor.tenantId, instructor.id, body.period_start, body.period_end);
  if (overlap) throw ApiError.conflict('Payroll period overlaps an existing item');
  const from = new Date(Date.parse(body.period_start) - 86400000);
  const to = new Date(Date.parse(body.period_end) + 172800000);
  const lessons = await db.$queryRaw(sql`SELECT actual_start_at, actual_end_at FROM lessons
    WHERE tenant_id = ${actor.tenantId} AND instructor_id = ${instructor.id} AND status = 'completed'
    AND actual_start_at IS NOT NULL AND actual_end_at >= ${from} AND actual_end_at < ${to}`);
  const minutes = lessons.reduce((total, lesson) => {
    const day = localClock(lesson.actual_end_at, actor.timezone).date;
    return day >= body.period_start && day <= body.period_end
      ? total + Math.floor((lesson.actual_end_at - lesson.actual_start_at) / 60000)
      : total;
  }, 0);
  const payout = decimal(instructor.hourly_rate).mul(minutes).div(60).plus(body.additional_payment);
  const record = await insert(db, 'payroll_items', {
    tenant_id: actor.tenantId, ...body, teaching_minutes: Number(minutes), hourly_rate: amount(instructor.hourly_rate),
    amount: amount(payout),
  });
  await audit(db, actor, 'payroll_items', record, 'create');
  return { id: record, amount: amount(payout) };
}

export async function payrollSettle(db, actor, _body, payrollId) {
  await lockTenant(db, actor.tenantId);
  await simulatedOnly(db, actor);
  const item = await requireRow(db, 'payroll_items', actor.tenantId, payrollId, true);
  if (!['draft', 'approved'].includes(item.status) || decimal(item.amount).lte(0)) throw ApiError.conflict('Item cannot be paid');
  const expenseId = await insert(db, 'expenses', {
    tenant_id: actor.tenantId, category: 'instructor_wages', description: `Instructor payroll ${payrollId}`,
    amount: amount(item.amount), expense_date: localClock(new Date(), actor.timezone).date, recorded_by: actor.userId,
  });
  await update(db, 'payroll_items', actor.tenantId, payrollId, { status: 'paid', expense_id: expenseId, paid_at: new Date() });
  await audit(db, actor, 'payroll_items', payrollId, 'update');
  return { id: payrollId, expense_id: expenseId, status: 'paid' };
}

export async function getOverview({ tenantId }) {
  const [summary, courseRevenue, vehicleCosts] = await Promise.all([
    getReportSummary(tenantId), listCourseRevenue(tenantId), listVehicleCosts(tenantId),
  ]);
  return { ...summary, courseRevenue, vehicleCosts };
}
