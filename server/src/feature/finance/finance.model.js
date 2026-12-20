import { prisma } from '../../config/prisma.js';
import { one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

export const invoicesResource = {
  table: 'invoices',
  search: ['invoice_number'],
  scope: (actor) => ownedLearnerScope(actor, 'finance.manage'),
  projection: sql`id, learner_id, enrollment_id, invoice_number, invoice_type, issued_on, due_on, currency, status,
      (SELECT total_amount FROM v_invoice_balances b WHERE b.invoice_id = invoices.id) AS total_amount,
      (SELECT paid_amount FROM v_invoice_balances b WHERE b.invoice_id = invoices.id) AS paid_amount,
      (SELECT outstanding_amount FROM v_invoice_balances b WHERE b.invoice_id = invoices.id) AS outstanding_amount,
      (SELECT payment_status FROM v_invoice_balances b WHERE b.invoice_id = invoices.id) AS payment_status`,
};

const invoiceScope = (actor) => sql`AND invoice_id IN (
  SELECT id FROM invoices WHERE TRUE ${ownedLearnerScope(actor, 'finance.manage')}
)`;

export const invoiceLinesResource = { table: 'invoice_lines', scope: invoiceScope };

export const invoiceInstallmentsResource = { table: 'invoice_installments', scope: invoiceScope };

export const paymentsResource = {
  table: 'payments',
  scope: invoiceScope,
  projection: sql`id, invoice_id, installment_id, amount, payment_method, payment_reference, paid_at, status,
    (SELECT invoice_number FROM invoices WHERE id = payments.invoice_id) AS invoice_number`,
};

export const expensesResource = { table: 'expenses', search: ['description'] };

export const payrollResource = { table: 'payroll_items' };

export function getReportSummary() {
  return one(prisma, sql`SELECT
    (SELECT COUNT(*) FROM enquiries WHERE TRUE) AS enquiries,
    (SELECT COUNT(*) FROM enquiries WHERE status = 'enrolled') AS converted,
    (SELECT COUNT(*) FROM rto_tests WHERE attempt_number = 1 AND result IN ('passed','failed')) AS first_attempts,
    (SELECT COUNT(*) FROM rto_tests WHERE attempt_number = 1 AND result = 'passed') AS first_attempt_passes,
    (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status = 'recorded') AS recorded_payments`);
}

export function listCourseRevenue() {
  return prisma.$queryRaw(sql`SELECT c.id, c.name, COUNT(DISTINCT e.id) AS invoiced_enrollments, SUM(b.paid_amount) AS received
    FROM courses c JOIN enrollments e ON e.course_id = c.id
    JOIN invoices i ON i.enrollment_id = e.id
    JOIN v_invoice_balances b ON b.invoice_id = i.id
    WHERE i.status = 'issued' GROUP BY c.id, c.name ORDER BY c.id`);
}

export function listVehicleCosts() {
  return prisma.$queryRaw(sql`SELECT v.id, v.name, COALESCE(SUM(e.amount),0) AS recorded_cost
    FROM vehicles v LEFT JOIN expenses e ON e.vehicle_id = v.id AND e.status = 'recorded'
    GROUP BY v.id, v.name ORDER BY v.id`);
}

export function findPayrollOverlap(db, instructorId, periodStart, periodEnd) {
  return one(db, sql`SELECT id FROM payroll_items WHERE instructor_id = ${instructorId}
    AND status <> 'cancelled' AND period_start <= ${periodEnd} AND period_end >= ${periodStart}`);
}
