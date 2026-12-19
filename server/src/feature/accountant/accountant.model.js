import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { empty, identifier, join, one, sql } from '../../db/repository.js';

export async function runAccountantTx(task) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(task, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 10000,
        timeout: 30000,
      });
    } catch (error) {
      const driverCode = Number(error.meta?.code ?? error.meta?.driverAdapterError?.cause?.originalCode);
      if (attempt >= 2 || (error.code !== 'P2034' && ![1205, 1213, 9007].includes(driverCode))) throw error;
    }
  }
}

function toJsonSafe(value) {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') return item.toString();
    if (Prisma.Decimal.isDecimal(item)) return item.toFixed(2);
    if (item instanceof Date) return item.toISOString();
    return item;
  });
}

function escapeLike(value) {
  return value.replace(/[!%_]/g, '!$&');
}

function resolveSort(sortParam, orderParam, allowlist, defaultSql) {
  if (!sortParam) return defaultSql;
  const descending = sortParam.startsWith('-') || orderParam === 'desc';
  const key = sortParam.replace(/^-/, '');
  const columnSql = allowlist[key];
  if (!columnSql) return defaultSql;
  return sql`${columnSql} ${descending ? sql`DESC` : sql`ASC`}`;
}

export function loadAccountantTenantContext(db, userId) {
  return one(db, sql`SELECT u.tenant_id, s.timezone, s.currency, s.is_demo, s.school_name,
      s.school_address, s.contact_phone, s.gst_rate, s.prices_include_gst, s.default_extra_lesson_price
    FROM users u
    JOIN school_settings s ON s.tenant_id = u.tenant_id
    WHERE u.id = ${userId} AND u.is_active = TRUE`);
}

export function lockTenantSettings(db, tenantId) {
  return one(db, sql`SELECT id, tenant_id, timezone, currency, is_demo, gst_rate,
      prices_include_gst, default_extra_lesson_price
    FROM school_settings
    WHERE tenant_id = ${tenantId}
    FOR UPDATE`);
}

export function findTenantRow(db, table, tenantId, id, lock = false) {
  return one(db, sql`SELECT * FROM ${identifier(table)}
    WHERE tenant_id = ${tenantId} AND id = ${id}
    ${lock ? sql`FOR UPDATE` : empty}`);
}

export async function insertTenantRow(db, table, tenantId, data) {
  const payload = { tenant_id: tenantId, ...data };
  const keys = Object.keys(payload);
  await db.$executeRaw(sql`INSERT INTO ${identifier(table)} (${join(keys.map(identifier))})
    VALUES (${join(keys.map((key) => payload[key]))})`);
  const { id } = await one(db, sql`SELECT LAST_INSERT_ID() AS id`);
  return id;
}

export function updateTenantRow(db, table, tenantId, id, data) {
  const assignments = Object.entries(data).map(([key, value]) => sql`${identifier(key)} = ${value}`);
  return db.$executeRaw(sql`UPDATE ${identifier(table)}
    SET ${join(assignments)}
    WHERE tenant_id = ${tenantId} AND id = ${id}`);
}

export function writeAuditLog(db, actor, { entityType, entityId, operation, oldValues = null, newValues = null, reason = null }) {
  return db.$executeRaw(sql`INSERT INTO audit_logs
    (tenant_id, user_id, entity_type, entity_id, operation, old_values, new_values, reason)
    VALUES (${actor.tenantId}, ${actor.userId}, ${entityType}, ${entityId}, ${operation},
      ${toJsonSafe(oldValues)}, ${toJsonSafe(newValues)}, ${reason})`);
}

export function writeActivityLog(db, actor, { action, entityType, entityId = null, description, metadata = null }) {
  return db.$executeRaw(sql`INSERT INTO activity_logs
    (tenant_id, user_id, action, module, entity_type, entity_id, description, metadata, ip_address)
    VALUES (${actor.tenantId}, ${actor.userId}, ${action}, 'accountant', ${entityType},
      ${entityId}, ${description}, ${toJsonSafe(metadata)}, ${actor.ipAddress ?? null})`);
}

export function writeSystemLog({ tenantId = null, userId = null, level = 'error', source, message, stackTrace = null, requestId = null, metadata = null }) {
  return prisma.$executeRaw(sql`INSERT INTO system_logs
    (tenant_id, user_id, level, source, message, stack_trace, request_id, metadata)
    VALUES (${tenantId}, ${userId}, ${level}, ${source}, ${message},
      ${stackTrace}, ${requestId}, ${toJsonSafe(metadata)})`);
}

// ---------------------------------------------------------------------------
// Invoice balance helpers (live, transaction-safe inside FOR UPDATE locks)
// ---------------------------------------------------------------------------

export function getInvoiceBalanceSnapshot(db, tenantId, invoiceId) {
  return one(db, sql`SELECT
      COALESCE(l.net_amount, 0) AS net_amount,
      COALESCE(l.tax_amount, 0) AS tax_amount,
      COALESCE(l.government_fee_amount, 0) AS government_fee_amount,
      COALESCE(l.school_net_amount, 0) AS school_net_amount,
      COALESCE(l.net_amount, 0) + COALESCE(l.tax_amount, 0) AS total_amount,
      COALESCE(p.paid_amount, 0) AS paid_amount
    FROM invoices i
    LEFT JOIN (
      SELECT tenant_id, invoice_id,
        SUM(ROUND(quantity * unit_price, 2)) AS net_amount,
        SUM(tax_amount) AS tax_amount,
        SUM(CASE WHEN charge_type = 'government_fee' THEN ROUND(quantity * unit_price, 2) ELSE 0 END) AS government_fee_amount,
        SUM(CASE WHEN charge_type <> 'government_fee' THEN ROUND(quantity * unit_price, 2) ELSE 0 END) AS school_net_amount
      FROM invoice_lines
      WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId}
      GROUP BY tenant_id, invoice_id
    ) l ON l.tenant_id = i.tenant_id AND l.invoice_id = i.id
    LEFT JOIN (
      SELECT tenant_id, invoice_id, SUM(amount) AS paid_amount
      FROM payments
      WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId} AND status = 'recorded'
      GROUP BY tenant_id, invoice_id
    ) p ON p.tenant_id = i.tenant_id AND p.invoice_id = i.id
    WHERE i.tenant_id = ${tenantId} AND i.id = ${invoiceId}`);
}

export function findPaymentByIdempotencyKey(db, tenantId, key) {
  return one(db, sql`SELECT * FROM payments WHERE tenant_id = ${tenantId} AND idempotency_key = ${key}`);
}

export function findPaymentByReference(db, tenantId, method, reference) {
  return one(db, sql`SELECT id FROM payments
    WHERE tenant_id = ${tenantId} AND payment_method = ${method} AND payment_reference = ${reference}`);
}

export function getInstallmentPaidAmount(db, tenantId, installmentId) {
  return one(db, sql`SELECT COALESCE(SUM(amount), 0) AS paid_amount
    FROM payments
    WHERE tenant_id = ${tenantId} AND installment_id = ${installmentId} AND status = 'recorded'`);
}

export function sumInvoiceExtraLessonCredits(db, tenantId, invoiceId) {
  return one(db, sql`SELECT COALESCE(SUM(quantity), 0) AS credits
    FROM invoice_lines
    WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId} AND charge_type = 'extra_lesson'`);
}

// ---------------------------------------------------------------------------
// Dashboard Queries
// ---------------------------------------------------------------------------

export function getDashboardCounts(db, tenantId, today, startUtc, endUtc) {
  return one(db, sql`SELECT
    (SELECT COUNT(*) FROM learners WHERE tenant_id = ${tenantId} AND status = 'active') AS active_learners,
    (SELECT COUNT(*) FROM enquiries WHERE tenant_id = ${tenantId}
      AND created_at >= ${startUtc} AND created_at < ${endUtc}) AS new_enquiries,
    (SELECT COUNT(*) FROM enquiries WHERE tenant_id = ${tenantId}
      AND created_at >= ${startUtc} AND created_at < ${endUtc} AND status = 'enrolled') AS converted_enquiries,
    (SELECT COUNT(*) FROM lessons WHERE tenant_id = ${tenantId}
      AND starts_at >= ${startUtc} AND starts_at < ${endUtc}
      AND status NOT IN ('cancelled','late_cancelled','completed','no_show')) AS lessons_scheduled_range,
    (SELECT COUNT(*) FROM lessons WHERE tenant_id = ${tenantId}
      AND status = 'completed'
      AND COALESCE(actual_end_at, ends_at) >= ${startUtc} AND COALESCE(actual_end_at, ends_at) < ${endUtc}) AS completed_lessons,
    (SELECT COUNT(*) FROM vehicles WHERE tenant_id = ${tenantId} AND status = 'available') AS available_vehicles,
    (SELECT COUNT(*) FROM instructors i WHERE i.tenant_id = ${tenantId} AND i.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM instructor_attendance a
        WHERE a.tenant_id = i.tenant_id AND a.instructor_id = i.id
          AND a.attendance_date = ${today} AND a.status IN ('absent','leave')
      )) AS available_instructors,
    (SELECT COUNT(*) FROM rto_tests WHERE tenant_id = ${tenantId}
      AND attempt_number = 1 AND result IN ('passed','failed')
      AND scheduled_at >= ${startUtc} AND scheduled_at < ${endUtc}) AS first_attempts,
    (SELECT COUNT(*) FROM rto_tests WHERE tenant_id = ${tenantId}
      AND attempt_number = 1 AND result = 'passed'
      AND scheduled_at >= ${startUtc} AND scheduled_at < ${endUtc}) AS first_attempt_passes,
    (SELECT COUNT(*) FROM licence_records WHERE tenant_id = ${tenantId}
      AND status = 'licence_completed') AS licence_completions`);
}

export function getTodayScheduledLessonsCount(db, tenantId, dayStartUtc, dayEndUtc) {
  return one(db, sql`SELECT COUNT(*) AS count FROM lessons
    WHERE tenant_id = ${tenantId}
      AND starts_at < ${dayEndUtc} AND ends_at > ${dayStartUtc}
      AND status NOT IN ('cancelled','late_cancelled','completed','no_show')`);
}

export function getInvoiceRangeSummary(db, tenantId, from, to) {
  const dateFilter = from && to ? sql`AND i.issued_on BETWEEN ${from} AND ${to}` : empty;
  return one(db, sql`SELECT
      COALESCE(SUM(b.total_amount), 0) AS total_billed,
      COALESCE(SUM(b.outstanding_amount), 0) AS total_outstanding,
      SUM(CASE WHEN b.outstanding_amount > 0 THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN b.payment_status = 'overdue' THEN 1 ELSE 0 END) AS overdue_count,
      SUM(CASE WHEN b.payment_status = 'partially_paid' THEN 1 ELSE 0 END) AS partially_paid_count
    FROM v_invoice_balances b
    JOIN invoices i ON i.tenant_id = b.tenant_id AND i.id = b.invoice_id
    WHERE b.tenant_id = ${tenantId} AND i.status = 'issued' ${dateFilter}`);
}

export function getPaymentsRangeTotal(db, tenantId, startUtc, endUtc) {
  return one(db, sql`SELECT COALESCE(SUM(amount), 0) AS total
    FROM payments
    WHERE tenant_id = ${tenantId} AND status = 'recorded'
      AND paid_at >= ${startUtc} AND paid_at < ${endUtc}`);
}

export function getExpensesRangeTotal(db, tenantId, from, to) {
  return one(db, sql`SELECT
      COALESCE(SUM(amount), 0) AS total,
      COALESCE(SUM(CASE WHEN vehicle_id IS NOT NULL THEN amount ELSE 0 END), 0) AS vehicle_total
    FROM expenses
    WHERE tenant_id = ${tenantId} AND status = 'recorded'
      AND expense_date BETWEEN ${from} AND ${to}`);
}

export function getPayrollRangeSummary(db, tenantId, from, to) {
  return one(db, sql`SELECT
      COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN amount ELSE 0 END), 0) AS total_amount,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid_amount,
      COALESCE(SUM(CASE WHEN status IN ('draft','approved') THEN amount ELSE 0 END), 0) AS pending_amount,
      COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN teaching_minutes ELSE 0 END), 0) AS total_teaching_minutes
    FROM payroll_items
    WHERE tenant_id = ${tenantId} AND period_end >= ${from} AND period_start <= ${to}`);
}

export function listDashboardPayments(db, tenantId, startUtc, endUtc) {
  return db.$queryRaw(sql`SELECT p.id, p.amount, p.paid_at, p.payment_method,
      i.invoice_number, l.full_name AS learner_name, c.id AS course_id, c.name AS course_name
    FROM payments p
    JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id
    JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
    LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
    LEFT JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
    WHERE p.tenant_id = ${tenantId} AND p.status = 'recorded'
      AND p.paid_at >= ${startUtc} AND p.paid_at < ${endUtc}
    ORDER BY p.paid_at DESC, p.id DESC`);
}

export function listAllRecordedPaymentsSummary(db, tenantId) {
  return db.$queryRaw(sql`SELECT paid_at, amount
    FROM payments
    WHERE tenant_id = ${tenantId} AND status = 'recorded'
    ORDER BY paid_at ASC`);
}

export function listAllRecordedExpensesSummary(db, tenantId) {
  return db.$queryRaw(sql`SELECT expense_date, category, amount
    FROM expenses
    WHERE tenant_id = ${tenantId} AND status = 'recorded'
    ORDER BY expense_date ASC`);
}

export function listExpenseDistribution(db, tenantId, from, to) {
  return db.$queryRaw(sql`SELECT category, COALESCE(SUM(amount), 0) AS total
    FROM expenses
    WHERE tenant_id = ${tenantId} AND status = 'recorded'
      AND expense_date BETWEEN ${from} AND ${to}
    GROUP BY category
    ORDER BY total DESC, category ASC`);
}

export function listEnrollmentsByCourse(db, tenantId, startUtc, endUtc) {
  return db.$queryRaw(sql`SELECT c.id, c.name, COUNT(e.id) AS count
    FROM courses c
    LEFT JOIN enrollments e ON e.tenant_id = c.tenant_id AND e.course_id = c.id
      AND e.enrolled_at >= ${startUtc} AND e.enrolled_at < ${endUtc}
    WHERE c.tenant_id = ${tenantId}
    GROUP BY c.id, c.name
    ORDER BY c.name ASC, c.id ASC`);
}

export function listCoursesForTenant(db, tenantId) {
  return db.$queryRaw(sql`SELECT id, name FROM courses WHERE tenant_id = ${tenantId} ORDER BY name ASC, id ASC`);
}

export function listRecentTransactions(db, tenantId, limit = 12) {
  return db.$queryRaw(sql`SELECT * FROM (
      SELECT 'payment' AS kind, p.id, p.amount, p.paid_at AS occurred_at,
        CAST(DATE(p.paid_at) AS CHAR) AS transaction_date, p.payment_method AS reference_type,
        p.payment_reference AS reference, p.status,
        CONCAT('Payment for ', i.invoice_number, ' (', l.full_name, ')') AS description
      FROM payments p
      JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      WHERE p.tenant_id = ${tenantId}
      UNION ALL
      SELECT 'expense' AS kind, e.id, e.amount, e.created_at AS occurred_at,
        CAST(e.expense_date AS CHAR) AS transaction_date, e.category AS reference_type,
        NULL AS reference, e.status, e.description
      FROM expenses e
      WHERE e.tenant_id = ${tenantId}
    ) t
    ORDER BY t.occurred_at DESC, t.id DESC
    LIMIT ${limit}`);
}

// ---------------------------------------------------------------------------
// Invoice list & detail queries
// ---------------------------------------------------------------------------

const INVOICE_SORTS = {
  id: sql`i.id`,
  invoice_number: sql`i.invoice_number`,
  issued_on: sql`i.issued_on`,
  due_on: sql`i.due_on`,
  status: sql`i.status`,
  payment_status: sql`b.payment_status`,
  total_amount: sql`b.total_amount`,
  paid_amount: sql`b.paid_amount`,
  outstanding_amount: sql`b.outstanding_amount`,
  created_at: sql`i.created_at`,
  learner_name: sql`l.full_name`,
};

function buildInvoiceWhere(tenantId, query) {
  const parts = [sql`i.tenant_id = ${tenantId}`];
  if (query.status) parts.push(sql`i.status = ${query.status}`);
  if (query.payment_status) parts.push(sql`b.payment_status = ${query.payment_status}`);
  if (query.invoice_type) parts.push(sql`i.invoice_type = ${query.invoice_type}`);
  if (query.learner_id) parts.push(sql`i.learner_id = ${BigInt(query.learner_id)}`);
  if (query.course_id) parts.push(sql`e.course_id = ${BigInt(query.course_id)}`);
  if (query.from) parts.push(sql`i.issued_on >= ${query.from}`);
  if (query.to) parts.push(sql`i.issued_on <= ${query.to}`);
  if (query.due_from) parts.push(sql`i.due_on >= ${query.due_from}`);
  if (query.due_to) parts.push(sql`i.due_on <= ${query.due_to}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(
      i.invoice_number LIKE ${pattern} ESCAPE '!'
      OR l.full_name LIKE ${pattern} ESCAPE '!'
      OR EXISTS (
        SELECT 1 FROM invoice_lines il
        WHERE il.tenant_id = i.tenant_id AND il.invoice_id = i.id
          AND il.description LIKE ${pattern} ESCAPE '!'
      )
    )`);
  }
  return join(parts, ' AND ');
}

export async function listInvoices(db, tenantId, query) {
  const where = buildInvoiceWhere(tenantId, query);
  const orderBy = resolveSort(query.sort, query.order, INVOICE_SORTS, sql`i.issued_on DESC, i.id DESC`);
  const offset = (query.page - 1) * query.limit;

  const [rows, totals] = await Promise.all([
    db.$queryRaw(sql`SELECT
        i.id, i.tenant_id, i.learner_id, i.enrollment_id, i.invoice_number, i.invoice_type,
        CAST(i.issued_on AS CHAR) AS issued_on,
        CAST(i.due_on AS CHAR) AS due_on,
        i.currency, i.status, i.issued_by, i.created_at, i.updated_at,
        l.full_name AS learner_name, l.learner_code,
        e.enrollment_code, c.id AS course_id, c.name AS course_name,
        b.net_amount, b.tax_amount, b.government_fee_amount,
        (b.net_amount - b.government_fee_amount) AS school_charges_amount,
        b.total_amount, b.paid_amount, b.outstanding_amount, b.payment_status
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      LEFT JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${query.limit} OFFSET ${offset}`),
    one(db, sql`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN i.status <> 'cancelled' THEN b.total_amount ELSE 0 END), 0) AS total_amount,
        COALESCE(SUM(b.paid_amount), 0) AS paid_amount,
        COALESCE(SUM(CASE WHEN i.status = 'issued' THEN b.outstanding_amount ELSE 0 END), 0) AS outstanding_amount
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      WHERE ${where}`),
  ]);
  return { rows, totals };
}

export function getInvoiceDetailRow(db, tenantId, invoiceId) {
  return one(db, sql`SELECT
      i.id, i.tenant_id, i.learner_id, i.enrollment_id, i.invoice_number, i.invoice_type,
      CAST(i.issued_on AS CHAR) AS issued_on,
      CAST(i.due_on AS CHAR) AS due_on,
      i.currency, i.status, i.issued_by, i.created_at, i.updated_at,
      l.full_name AS learner_name, l.learner_code, l.phone AS learner_phone, l.email AS learner_email,
      e.enrollment_code, e.status AS enrollment_status,
      c.id AS course_id, c.name AS course_name,
      b.net_amount, b.tax_amount, b.government_fee_amount,
      (b.net_amount - b.government_fee_amount) AS school_charges_amount,
      b.total_amount, b.paid_amount, b.outstanding_amount, b.payment_status
    FROM invoices i
    JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
    JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
    LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
    LEFT JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
    WHERE i.tenant_id = ${tenantId} AND i.id = ${invoiceId}`);
}

export function listInvoiceLines(db, tenantId, invoiceId) {
  return db.$queryRaw(sql`SELECT id, invoice_id, course_id, lesson_id, charge_type, description,
      quantity, unit_price, tax_rate, tax_amount,
      ROUND(quantity * unit_price, 2) AS line_subtotal,
      ROUND(quantity * unit_price, 2) + tax_amount AS line_total
    FROM invoice_lines
    WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId}
    ORDER BY id ASC`);
}

export function listInvoiceInstallmentsByInvoice(db, tenantId, invoiceId) {
  return db.$queryRaw(sql`SELECT ii.id, ii.invoice_id, ii.installment_number,
      CAST(ii.due_on AS CHAR) AS due_on, ii.amount,
      COALESCE((
        SELECT SUM(p.amount) FROM payments p
        WHERE p.tenant_id = ii.tenant_id AND p.installment_id = ii.id AND p.status = 'recorded'
      ), 0) AS paid_amount
    FROM invoice_installments ii
    WHERE ii.tenant_id = ${tenantId} AND ii.invoice_id = ${invoiceId}
    ORDER BY ii.installment_number ASC`);
}

export function listPaymentsByInvoice(db, tenantId, invoiceId) {
  return db.$queryRaw(sql`SELECT p.id, p.invoice_id, p.installment_id, p.amount,
      p.payment_method, p.payment_reference, p.idempotency_key, p.paid_at,
      p.status, p.notes, p.recorded_by, u.full_name AS recorded_by_name, p.created_at
    FROM payments p
    LEFT JOIN users u ON u.tenant_id = p.tenant_id AND u.id = p.recorded_by
    WHERE p.tenant_id = ${tenantId} AND p.invoice_id = ${invoiceId}
    ORDER BY p.paid_at DESC, p.id DESC`);
}

export function deleteInvoiceLines(db, tenantId, invoiceId) {
  return db.$executeRaw(sql`DELETE FROM invoice_lines WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId}`);
}

export function deleteInvoiceInstallments(db, tenantId, invoiceId) {
  return db.$executeRaw(sql`DELETE FROM invoice_installments WHERE tenant_id = ${tenantId} AND invoice_id = ${invoiceId}`);
}

// ---------------------------------------------------------------------------
// Payment list & detail queries
// ---------------------------------------------------------------------------

const PAYMENT_SORTS = {
  id: sql`p.id`,
  paid_at: sql`p.paid_at`,
  amount: sql`p.amount`,
  payment_method: sql`p.payment_method`,
  status: sql`p.status`,
  created_at: sql`p.created_at`,
  invoice_number: sql`i.invoice_number`,
  learner_name: sql`l.full_name`,
};

function buildPaymentWhere(tenantId, query, startUtc, endUtc) {
  const parts = [sql`p.tenant_id = ${tenantId}`];
  if (query.payment_method) parts.push(sql`p.payment_method = ${query.payment_method}`);
  if (query.status) parts.push(sql`p.status = ${query.status}`);
  if (query.invoice_id) parts.push(sql`p.invoice_id = ${BigInt(query.invoice_id)}`);
  if (query.learner_id) parts.push(sql`i.learner_id = ${BigInt(query.learner_id)}`);
  if (startUtc) parts.push(sql`p.paid_at >= ${startUtc}`);
  if (endUtc) parts.push(sql`p.paid_at < ${endUtc}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(
      COALESCE(p.payment_reference, '') LIKE ${pattern} ESCAPE '!'
      OR i.invoice_number LIKE ${pattern} ESCAPE '!'
      OR l.full_name LIKE ${pattern} ESCAPE '!'
      OR COALESCE(p.notes, '') LIKE ${pattern} ESCAPE '!'
    )`);
  }
  return join(parts, ' AND ');
}

export async function listPayments(db, tenantId, query, startUtc = null, endUtc = null) {
  const where = buildPaymentWhere(tenantId, query, startUtc, endUtc);
  const orderBy = resolveSort(query.sort, query.order, PAYMENT_SORTS, sql`p.paid_at DESC, p.id DESC`);
  const offset = (query.page - 1) * query.limit;

  const [rows, totals] = await Promise.all([
    db.$queryRaw(sql`SELECT
        p.id, p.invoice_id, p.installment_id, p.amount, p.payment_method,
        p.payment_reference, p.idempotency_key, p.paid_at, p.status, p.notes,
        p.recorded_by, u.full_name AS recorded_by_name, p.created_at,
        i.invoice_number, i.learner_id, i.currency,
        l.full_name AS learner_name, l.learner_code,
        b.total_amount AS invoice_total, b.paid_amount AS invoice_paid,
        b.outstanding_amount AS invoice_outstanding, b.payment_status
      FROM payments p
      JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN users u ON u.tenant_id = p.tenant_id AND u.id = p.recorded_by
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${query.limit} OFFSET ${offset}`),
    one(db, sql`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN p.status = 'recorded' THEN p.amount ELSE 0 END), 0) AS total_amount
      FROM payments p
      JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      WHERE ${where}`),
  ]);
  return { rows, totals };
}

export function getPaymentDetailRow(db, tenantId, paymentId) {
  return one(db, sql`SELECT
      p.id, p.invoice_id, p.installment_id, p.amount, p.payment_method,
      p.payment_reference, p.idempotency_key, p.paid_at, p.status, p.notes,
      p.recorded_by, u.full_name AS recorded_by_name, p.created_at,
      i.invoice_number, i.invoice_type, i.currency,
      CAST(i.issued_on AS CHAR) AS invoice_issued_on,
      CAST(i.due_on AS CHAR) AS invoice_due_on,
      i.learner_id, l.full_name AS learner_name, l.learner_code, l.phone AS learner_phone, l.email AS learner_email,
      b.net_amount, b.tax_amount, b.government_fee_amount,
      (b.net_amount - b.government_fee_amount) AS school_charges_amount,
      b.total_amount AS invoice_total, b.paid_amount AS invoice_paid,
      b.outstanding_amount AS invoice_outstanding, b.payment_status,
      ii.installment_number, CAST(ii.due_on AS CHAR) AS installment_due_on, ii.amount AS installment_amount
    FROM payments p
    JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id
    JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
    JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
    LEFT JOIN invoice_installments ii ON ii.tenant_id = p.tenant_id AND ii.id = p.installment_id
    LEFT JOIN users u ON u.tenant_id = p.tenant_id AND u.id = p.recorded_by
    WHERE p.tenant_id = ${tenantId} AND p.id = ${paymentId}`);
}

// ---------------------------------------------------------------------------
// Outstanding & Installments queries
// ---------------------------------------------------------------------------

export async function listOutstandingInvoices(db, tenantId, query) {
  const parts = [
    sql`i.tenant_id = ${tenantId}`,
    sql`i.status = 'issued'`,
    sql`b.outstanding_amount > 0`,
  ];
  if (query.status) parts.push(sql`b.payment_status = ${query.status}`);
  if (query.learner_id) parts.push(sql`i.learner_id = ${BigInt(query.learner_id)}`);
  if (query.course_id) parts.push(sql`e.course_id = ${BigInt(query.course_id)}`);
  if (query.from) parts.push(sql`i.issued_on >= ${query.from}`);
  if (query.to) parts.push(sql`i.issued_on <= ${query.to}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(i.invoice_number LIKE ${pattern} ESCAPE '!' OR l.full_name LIKE ${pattern} ESCAPE '!')`);
  }
  const where = join(parts, ' AND ');
  const orderBy = resolveSort(
    query.sort,
    query.order,
    INVOICE_SORTS,
    sql`FIELD(b.payment_status, 'overdue', 'partially_paid', 'unpaid'), i.due_on ASC, i.id ASC`
  );
  const offset = (query.page - 1) * query.limit;

  const [rows, summary, learnerDues, courseDues] = await Promise.all([
    db.$queryRaw(sql`SELECT
        i.id, i.invoice_number, i.invoice_type, i.learner_id, l.full_name AS learner_name,
        l.learner_code, c.id AS course_id, c.name AS course_name,
        CAST(i.issued_on AS CHAR) AS issued_on,
        CAST(i.due_on AS CHAR) AS due_on,
        i.currency, b.total_amount, b.paid_amount, b.outstanding_amount, b.payment_status
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      LEFT JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${query.limit} OFFSET ${offset}`),
    one(db, sql`SELECT
        COUNT(*) AS invoice_count,
        COALESCE(SUM(b.outstanding_amount), 0) AS total_outstanding,
        COALESCE(SUM(CASE WHEN b.payment_status = 'overdue' THEN b.outstanding_amount ELSE 0 END), 0) AS overdue_total,
        COALESCE(SUM(CASE WHEN b.payment_status = 'partially_paid' THEN b.outstanding_amount ELSE 0 END), 0) AS partially_paid_total,
        COALESCE(SUM(CASE WHEN b.payment_status = 'unpaid' THEN b.outstanding_amount ELSE 0 END), 0) AS unpaid_total
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      WHERE ${where}`),
    db.$queryRaw(sql`SELECT i.learner_id, l.full_name AS learner_name, l.learner_code,
        COUNT(*) AS invoice_count, SUM(b.outstanding_amount) AS outstanding_amount
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      WHERE ${where}
      GROUP BY i.learner_id, l.full_name, l.learner_code
      ORDER BY outstanding_amount DESC, l.full_name ASC`),
    db.$queryRaw(sql`SELECT c.id AS course_id, COALESCE(c.name, 'Unassigned') AS course_name,
        COUNT(*) AS invoice_count, SUM(b.outstanding_amount) AS outstanding_amount
      FROM invoices i
      JOIN v_invoice_balances b ON b.tenant_id = i.tenant_id AND b.invoice_id = i.id
      JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
      LEFT JOIN enrollments e ON e.tenant_id = i.tenant_id AND e.id = i.enrollment_id
      LEFT JOIN courses c ON c.tenant_id = e.tenant_id AND c.id = e.course_id
      WHERE ${where}
      GROUP BY c.id, c.name
      ORDER BY outstanding_amount DESC, course_name ASC`),
  ]);

  return { rows, summary, learnerDues, courseDues };
}

export function listInstallmentsRaw(db, tenantId, query) {
  const parts = [sql`ii.tenant_id = ${tenantId}`];
  if (query.invoice_id) parts.push(sql`ii.invoice_id = ${BigInt(query.invoice_id)}`);
  if (query.learner_id) parts.push(sql`i.learner_id = ${BigInt(query.learner_id)}`);
  if (query.from) parts.push(sql`ii.due_on >= ${query.from}`);
  if (query.to) parts.push(sql`ii.due_on <= ${query.to}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(i.invoice_number LIKE ${pattern} ESCAPE '!' OR l.full_name LIKE ${pattern} ESCAPE '!')`);
  }
  const where = join(parts, ' AND ');
  return db.$queryRaw(sql`SELECT
      ii.id, ii.invoice_id, ii.installment_number,
      CAST(ii.due_on AS CHAR) AS due_on, ii.amount,
      i.invoice_number, i.status AS invoice_status, i.currency,
      i.learner_id, l.full_name AS learner_name, l.learner_code,
      COALESCE((
        SELECT SUM(p.amount) FROM payments p
        WHERE p.tenant_id = ii.tenant_id AND p.installment_id = ii.id AND p.status = 'recorded'
      ), 0) AS paid_amount
    FROM invoice_installments ii
    JOIN invoices i ON i.tenant_id = ii.tenant_id AND i.id = ii.invoice_id
    JOIN learners l ON l.tenant_id = i.tenant_id AND l.id = i.learner_id
    WHERE ${where}
    ORDER BY ii.due_on ASC, ii.id ASC`);
}

// ---------------------------------------------------------------------------
// Expense list & detail queries
// ---------------------------------------------------------------------------

const EXPENSE_SORTS = {
  id: sql`e.id`,
  expense_date: sql`e.expense_date`,
  amount: sql`e.amount`,
  category: sql`e.category`,
  status: sql`e.status`,
  created_at: sql`e.created_at`,
  vehicle_name: sql`v.name`,
};

function buildExpenseWhere(tenantId, query) {
  const parts = [sql`e.tenant_id = ${tenantId}`];
  if (query.category) parts.push(sql`e.category = ${query.category}`);
  if (query.vehicle_id) parts.push(sql`e.vehicle_id = ${BigInt(query.vehicle_id)}`);
  if (query.maintenance_job_id) parts.push(sql`e.maintenance_job_id = ${BigInt(query.maintenance_job_id)}`);
  if (query.status) parts.push(sql`e.status = ${query.status}`);
  if (query.from) parts.push(sql`e.expense_date >= ${query.from}`);
  if (query.to) parts.push(sql`e.expense_date <= ${query.to}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(
      e.description LIKE ${pattern} ESCAPE '!'
      OR COALESCE(v.name, '') LIKE ${pattern} ESCAPE '!'
      OR COALESCE(v.registration_number, '') LIKE ${pattern} ESCAPE '!'
    )`);
  }
  return join(parts, ' AND ');
}

export async function listExpenses(db, tenantId, query) {
  const where = buildExpenseWhere(tenantId, query);
  const orderBy = resolveSort(query.sort, query.order, EXPENSE_SORTS, sql`e.expense_date DESC, e.id DESC`);
  const offset = (query.page - 1) * query.limit;

  const [rows, totals, byCategory, byVehicle] = await Promise.all([
    db.$queryRaw(sql`SELECT
        e.id, e.vehicle_id, e.maintenance_job_id, e.recorded_by,
        e.category, e.description, e.amount,
        CAST(e.expense_date AS CHAR) AS expense_date,
        e.litres, e.odometer_km, e.receipt_storage_key, e.status,
        e.created_at, e.updated_at,
        v.name AS vehicle_name, v.registration_number,
        u.full_name AS recorded_by_name,
        pi.id AS payroll_item_id
      FROM expenses e
      LEFT JOIN vehicles v ON v.tenant_id = e.tenant_id AND v.id = e.vehicle_id
      LEFT JOIN users u ON u.tenant_id = e.tenant_id AND u.id = e.recorded_by
      LEFT JOIN payroll_items pi ON pi.tenant_id = e.tenant_id AND pi.expense_id = e.id
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${query.limit} OFFSET ${offset}`),
    one(db, sql`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN e.status = 'recorded' THEN e.amount ELSE 0 END), 0) AS total_amount
      FROM expenses e
      LEFT JOIN vehicles v ON v.tenant_id = e.tenant_id AND v.id = e.vehicle_id
      WHERE ${where}`),
    db.$queryRaw(sql`SELECT e.category, COALESCE(SUM(e.amount), 0) AS total
      FROM expenses e
      LEFT JOIN vehicles v ON v.tenant_id = e.tenant_id AND v.id = e.vehicle_id
      WHERE ${where} AND e.status = 'recorded'
      GROUP BY e.category
      ORDER BY total DESC, e.category ASC`),
    db.$queryRaw(sql`SELECT v.id AS vehicle_id, v.name AS vehicle_name, COALESCE(SUM(e.amount), 0) AS total
      FROM expenses e
      JOIN vehicles v ON v.tenant_id = e.tenant_id AND v.id = e.vehicle_id
      WHERE ${where} AND e.status = 'recorded'
      GROUP BY v.id, v.name
      ORDER BY total DESC, v.name ASC`),
  ]);

  return { rows, totals, byCategory, byVehicle };
}

export function getExpenseDetailRow(db, tenantId, expenseId) {
  return one(db, sql`SELECT
      e.id, e.vehicle_id, e.maintenance_job_id, e.recorded_by,
      e.category, e.description, e.amount,
      CAST(e.expense_date AS CHAR) AS expense_date,
      e.litres, e.odometer_km, e.receipt_storage_key, e.status,
      e.created_at, e.updated_at,
      v.name AS vehicle_name, v.registration_number,
      mj.description AS maintenance_description, mj.status AS maintenance_status,
      u.full_name AS recorded_by_name,
      pi.id AS payroll_item_id
    FROM expenses e
    LEFT JOIN vehicles v ON v.tenant_id = e.tenant_id AND v.id = e.vehicle_id
    LEFT JOIN maintenance_jobs mj ON mj.tenant_id = e.tenant_id AND mj.id = e.maintenance_job_id
    LEFT JOIN users u ON u.tenant_id = e.tenant_id AND u.id = e.recorded_by
    LEFT JOIN payroll_items pi ON pi.tenant_id = e.tenant_id AND pi.expense_id = e.id
    WHERE e.tenant_id = ${tenantId} AND e.id = ${expenseId}`);
}

export function findLinkedPayrollForExpense(db, tenantId, expenseId) {
  return one(db, sql`SELECT id FROM payroll_items WHERE tenant_id = ${tenantId} AND expense_id = ${expenseId}`);
}

// ---------------------------------------------------------------------------
// Payroll queries
// ---------------------------------------------------------------------------

const PAYROLL_SORTS = {
  id: sql`pi.id`,
  period_start: sql`pi.period_start`,
  period_end: sql`pi.period_end`,
  teaching_minutes: sql`pi.teaching_minutes`,
  hourly_rate: sql`pi.hourly_rate`,
  amount: sql`pi.amount`,
  status: sql`pi.status`,
  instructor_name: sql`i.full_name`,
};

function buildPayrollWhere(tenantId, query) {
  const parts = [sql`pi.tenant_id = ${tenantId}`];
  if (query.instructor_id) parts.push(sql`pi.instructor_id = ${BigInt(query.instructor_id)}`);
  if (query.status) parts.push(sql`pi.status = ${query.status}`);
  if (query.from) parts.push(sql`pi.period_end >= ${query.from}`);
  if (query.to) parts.push(sql`pi.period_start <= ${query.to}`);
  if (query.month) {
    const start = `${query.month}-01`;
    const endDate = new Date(`${start}T00:00:00Z`);
    endDate.setUTCMonth(endDate.getUTCMonth() + 1);
    endDate.setUTCDate(0);
    const end = endDate.toISOString().slice(0, 10);
    parts.push(sql`pi.period_end >= ${start} AND pi.period_start <= ${end}`);
  }
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(i.full_name LIKE ${pattern} ESCAPE '!' OR i.employee_code LIKE ${pattern} ESCAPE '!')`);
  }
  return join(parts, ' AND ');
}

export async function listPayroll(db, tenantId, query) {
  const where = buildPayrollWhere(tenantId, query);
  const orderBy = resolveSort(query.sort, query.order, PAYROLL_SORTS, sql`pi.period_start DESC, pi.id DESC`);
  const offset = (query.page - 1) * query.limit;

  const [rows, totals] = await Promise.all([
    db.$queryRaw(sql`SELECT
        pi.id, pi.instructor_id, i.full_name AS instructor_name, i.employee_code,
        CAST(pi.period_start AS CHAR) AS period_start,
        CAST(pi.period_end AS CHAR) AS period_end,
        pi.teaching_minutes, pi.hourly_rate, pi.additional_payment, pi.amount,
        pi.status, pi.paid_at, pi.expense_id, pi.created_at, pi.updated_at
      FROM payroll_items pi
      JOIN instructors i ON i.tenant_id = pi.tenant_id AND i.id = pi.instructor_id
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${query.limit} OFFSET ${offset}`),
    one(db, sql`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN pi.status <> 'cancelled' THEN pi.amount ELSE 0 END), 0) AS total_amount,
        COALESCE(SUM(CASE WHEN pi.status = 'paid' THEN pi.amount ELSE 0 END), 0) AS paid_amount,
        COALESCE(SUM(CASE WHEN pi.status IN ('draft','approved') THEN pi.amount ELSE 0 END), 0) AS pending_amount,
        COALESCE(SUM(CASE WHEN pi.status <> 'cancelled' THEN pi.teaching_minutes ELSE 0 END), 0) AS total_teaching_minutes
      FROM payroll_items pi
      JOIN instructors i ON i.tenant_id = pi.tenant_id AND i.id = pi.instructor_id
      WHERE ${where}`),
  ]);
  return { rows, totals };
}

export function getPayrollDetailRow(db, tenantId, payrollId) {
  return one(db, sql`SELECT
      pi.id, pi.instructor_id, i.full_name AS instructor_name, i.employee_code, i.phone AS instructor_phone,
      CAST(pi.period_start AS CHAR) AS period_start,
      CAST(pi.period_end AS CHAR) AS period_end,
      pi.teaching_minutes, pi.hourly_rate, pi.additional_payment, pi.amount,
      pi.status, pi.paid_at, pi.expense_id, pi.created_at, pi.updated_at,
      e.description AS expense_description, e.amount AS expense_amount,
      CAST(e.expense_date AS CHAR) AS expense_date, e.status AS expense_status
    FROM payroll_items pi
    JOIN instructors i ON i.tenant_id = pi.tenant_id AND i.id = pi.instructor_id
    LEFT JOIN expenses e ON e.tenant_id = pi.tenant_id AND e.id = pi.expense_id
    WHERE pi.tenant_id = ${tenantId} AND pi.id = ${payrollId}`);
}

export function findPayrollOverlap(db, tenantId, instructorId, periodStart, periodEnd, excludeId = null) {
  return one(db, sql`SELECT id, CAST(period_start AS CHAR) AS period_start, CAST(period_end AS CHAR) AS period_end
    FROM payroll_items
    WHERE tenant_id = ${tenantId}
      AND instructor_id = ${instructorId}
      AND status <> 'cancelled'
      AND period_start <= ${periodEnd}
      AND period_end >= ${periodStart}
      ${excludeId ? sql`AND id <> ${excludeId}` : empty}`);
}

export function listCompletedLessonsForPayroll(db, tenantId, instructorId, fromUtc, toUtc) {
  return db.$queryRaw(sql`SELECT l.id, l.learner_id, lr.full_name AS learner_name,
      l.lesson_type, l.actual_start_at, l.actual_end_at, l.starts_at, l.ends_at
    FROM lessons l
    LEFT JOIN learners lr ON lr.tenant_id = l.tenant_id AND lr.id = l.learner_id
    WHERE l.tenant_id = ${tenantId}
      AND l.instructor_id = ${instructorId}
      AND l.status = 'completed'
      AND l.actual_start_at IS NOT NULL
      AND l.actual_end_at IS NOT NULL
      AND l.actual_end_at >= ${fromUtc}
      AND l.actual_end_at < ${toUtc}
    ORDER BY l.actual_start_at ASC, l.id ASC`);
}

// ---------------------------------------------------------------------------
// Vehicle financial cost reports (read-only)
// ---------------------------------------------------------------------------

export function listVehicleFinancialCosts(db, tenantId, query, from, to, startUtc, endUtc) {
  const parts = [sql`v.tenant_id = ${tenantId}`];
  if (query.vehicle_id) parts.push(sql`v.id = ${BigInt(query.vehicle_id)}`);
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    parts.push(sql`(v.name LIKE ${pattern} ESCAPE '!' OR v.registration_number LIKE ${pattern} ESCAPE '!')`);
  }
  const where = join(parts, ' AND ');
  return db.$queryRaw(sql`SELECT
      v.id, v.vehicle_code, v.name, v.registration_number, v.vehicle_type, v.status,
      COALESCE(ex.fuel_cost, 0) AS fuel_cost,
      COALESCE(ex.service_cost, 0) AS service_cost,
      COALESCE(ex.repair_cost, 0) AS repair_cost,
      COALESCE(ex.insurance_cost, 0) AS insurance_cost,
      COALESCE(ex.other_cost, 0) AS other_cost,
      COALESCE(ex.total_cost, 0) AS total_cost,
      COALESCE(ex.litres_total, 0) AS litres_total,
      (SELECT COUNT(*) FROM maintenance_jobs mj
        WHERE mj.tenant_id = v.tenant_id AND mj.vehicle_id = v.id
          AND mj.status = 'completed'
          AND mj.completed_at >= ${startUtc} AND mj.completed_at < ${endUtc}
      ) AS completed_maintenance_jobs,
      (SELECT COUNT(*) FROM lessons l
        WHERE l.tenant_id = v.tenant_id AND l.vehicle_id = v.id
          AND l.status = 'completed'
          AND COALESCE(l.actual_end_at, l.ends_at) >= ${startUtc}
          AND COALESCE(l.actual_end_at, l.ends_at) < ${endUtc}
      ) AS completed_lessons
    FROM vehicles v
    LEFT JOIN (
      SELECT tenant_id, vehicle_id,
        SUM(CASE WHEN category = 'fuel' THEN amount ELSE 0 END) AS fuel_cost,
        SUM(CASE WHEN category = 'service' THEN amount ELSE 0 END) AS service_cost,
        SUM(CASE WHEN category = 'repair' THEN amount ELSE 0 END) AS repair_cost,
        SUM(CASE WHEN category = 'insurance' THEN amount ELSE 0 END) AS insurance_cost,
        SUM(CASE WHEN category NOT IN ('fuel','service','repair','insurance') THEN amount ELSE 0 END) AS other_cost,
        SUM(amount) AS total_cost,
        SUM(COALESCE(litres, 0)) AS litres_total
      FROM expenses
      WHERE tenant_id = ${tenantId} AND status = 'recorded'
        AND expense_date BETWEEN ${from} AND ${to}
      GROUP BY tenant_id, vehicle_id
    ) ex ON ex.tenant_id = v.tenant_id AND ex.vehicle_id = v.id
    WHERE ${where}
    ORDER BY total_cost DESC, v.name ASC, v.id ASC`);
}
