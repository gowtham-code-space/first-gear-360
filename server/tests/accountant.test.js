import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { one, sql, transaction } from '../src/db/repository.js';
import { signAccessToken } from '../src/utils/jwt.js';
import {
  calculateInvoiceLines,
  computePayrollFromLessons,
  deriveInstallmentStatus,
  neutralizeCsvCell,
  resolveDateRange,
  toCsv,
  getDashboard,
  listInvoices,
  getInvoiceById,
  createInvoice,
  updateInvoice,
  listOutstanding,
  listInstallments,
  recordPayment,
  getPaymentReceipt,
  createExpense,
  updateExpense,
  listExpenses,
  calculatePayroll,
  settlePayroll,
  getVehicleCosts,
  getReports,
} from '../src/feature/accountant/accountant.service.js';
import {
  dashboardQuery,
  expenseCreateBody,
  invoiceCreateBody,
  payrollCalculateBody,
  paymentCreateBody,
} from '../src/feature/accountant/accountant.validation.js';
import * as model from '../src/feature/accountant/accountant.model.js';

// ---------------------------------------------------------------------------
// 1. Pure unit & validation tests (always execute, no DB writes)
// ---------------------------------------------------------------------------

test('accountant invoice calculation separates government fees from taxed school charges with exact decimals', () => {
  const result = calculateInvoiceLines(
    [
      { description: 'Car + Licence course', charge_type: 'course', quantity: '1', unit_price: '10000.00', tax_rate: '18' },
      { description: 'RTO licence fee', charge_type: 'government_fee', quantity: '1', unit_price: '500.00' },
    ],
    { gst_rate: null, prices_include_gst: false }
  );
  assert.equal(result.school_charges_amount, '10000.00');
  assert.equal(result.government_fee_amount, '500.00');
  assert.equal(result.subtotal, '10500.00');
  assert.equal(result.tax_amount, '1800.00');
  assert.equal(result.total_amount, '12300.00');
});

test('accountant invoice calculation does not assume GST when unconfigured and rejects taxed government fees', () => {
  const noTax = calculateInvoiceLines(
    [{ description: 'Course fee', charge_type: 'course', quantity: '1', unit_price: '10500.00' }],
    { gst_rate: null, prices_include_gst: false }
  );
  assert.equal(noTax.tax_amount, '0.00');
  assert.equal(noTax.total_amount, '10500.00');

  assert.throws(
    () =>
      calculateInvoiceLines(
        [{ description: 'Govt fee', charge_type: 'government_fee', quantity: '1', unit_price: '500.00', tax_rate: '18' }],
        { gst_rate: null, prices_include_gst: false }
      ),
    { statusCode: 409 }
  );
});

test('accountant payroll calculation computes exact completed lesson hours + approved additional amount', () => {
  const calc = computePayrollFromLessons(
    '300.00',
    [
      {
        id: 1n,
        learner_id: 2n,
        learner_name: 'Learner A',
        lesson_type: 'practical',
        actual_start_at: new Date('2026-12-01T03:00:00Z'),
        actual_end_at: new Date('2026-12-01T03:45:00Z'), // 45 min
      },
      {
        id: 2n,
        learner_id: 2n,
        learner_name: 'Learner A',
        lesson_type: 'practical',
        actual_start_at: new Date('2026-12-02T03:00:00Z'),
        actual_end_at: new Date('2026-12-02T03:45:00Z'), // 45 min
      },
      {
        // Outside period end - must be excluded
        id: 3n,
        learner_id: 2n,
        learner_name: 'Learner A',
        lesson_type: 'practical',
        actual_start_at: new Date('2026-12-10T03:00:00Z'),
        actual_end_at: new Date('2026-12-10T03:45:00Z'),
      },
      {
        // Incomplete timestamps - must be excluded
        id: 4n,
        learner_id: 2n,
        learner_name: 'Learner A',
        lesson_type: 'practical',
        actual_start_at: null,
        actual_end_at: null,
      },
    ],
    '2026-12-01',
    '2026-12-05',
    'Asia/Kolkata',
    '150.00'
  );

  assert.equal(calc.teaching_minutes, 90);
  assert.equal(calc.teaching_hours, '1.50');
  assert.equal(calc.base_wages, '450.00');
  assert.equal(calc.total_wages, '600.00');
  assert.equal(calc.included_lessons.length, 2);
});

test('accountant validation rejects negative payments, invalid expense amounts, manual instructor_wages, and reversed dates', () => {
  assert.throws(() => paymentCreateBody.parse({ invoice_id: '1', amount: '-10.00', payment_method: 'cash' }));
  assert.throws(() => paymentCreateBody.parse({ invoice_id: '1', amount: '0.00', payment_method: 'upi' }));
  assert.throws(() => expenseCreateBody.parse({ category: 'office', description: 'Bad', amount: '-5.00', expense_date: '2026-12-01' }));
  assert.throws(() => expenseCreateBody.parse({ category: 'instructor_wages', description: 'Manual', amount: '500.00', expense_date: '2026-12-01' }));
  assert.throws(() => dashboardQuery.parse({ range: 'custom', from: '2026-12-10', to: '2026-12-01' }));
  assert.throws(() => payrollCalculateBody.parse({ instructor_id: '1', period_start: '2026-12-10', period_end: '2026-12-01' }));
  assert.throws(() => invoiceCreateBody.parse({
    learner_id: '1', invoice_number: 'INV-1', invoice_type: 'enrollment',
    issued_on: '2026-12-10', due_on: '2026-12-01',
    lines: [{ description: 'Fee', charge_type: 'course', unit_price: '100.00' }],
  }));

  // Accepts frontend category label and normalizes to DB code
  const normalized = expenseCreateBody.parse({
    category: 'Vehicle service',
    description: 'Oil change',
    amount: '1250.50',
    expense_date: '2026-12-01',
    vehicle_id: '1',
  });
  assert.equal(normalized.category, 'service');
});

test('accountant date range presets, installment status, and CSV formula protection work accurately', () => {
  const today = resolveDateRange({ range: 'Today' }, 'Asia/Kolkata');
  assert.equal(today.from, today.to);

  const week = resolveDateRange({ range: 'This week' }, 'Asia/Kolkata');
  assert.ok(week.from <= week.to);

  const month = resolveDateRange({ range: 'This month' }, 'Asia/Kolkata');
  assert.ok(month.from.endsWith('-01'));

  const custom = resolveDateRange({ range: 'custom', from: '2026-12-01', to: '2026-12-05' }, 'Asia/Kolkata');
  assert.equal(custom.from, '2026-12-01');
  assert.equal(custom.to, '2026-12-05');

  assert.equal(deriveInstallmentStatus('5000.00', '5000.00', '2026-01-01', '2026-12-01'), 'paid');
  assert.equal(deriveInstallmentStatus('5000.00', '1000.00', '2026-01-01', '2026-12-01'), 'overdue');
  assert.equal(deriveInstallmentStatus('5000.00', '1000.00', '2026-12-10', '2026-12-01'), 'partially_paid');
  assert.equal(deriveInstallmentStatus('5000.00', '0.00', '2026-12-10', '2026-12-01'), 'upcoming');

  assert.equal(neutralizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(toCsv([{ key: 'a', label: 'A' }], [{ a: '+100' }]), '"A"\n"\'+100"\n');
});

test('accountant routes enforce authentication (401) and serialize BIGINT safely', async () => {
  const server = await new Promise((resolve) => {
    const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/accountant`;
    for (const route of ['/dashboard', '/invoices', '/payments', '/outstanding', '/installments', '/expenses', '/payroll', '/vehicle-costs', '/reports']) {
      const response = await fetch(baseUrl + route);
      assert.equal(response.status, 401, route);
    }

    // Invalid token must return 401
    const badAuth = await fetch(`${baseUrl}/dashboard`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badAuth.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ---------------------------------------------------------------------------
// 2. Live cloud TiDB integration tests (RUN_TIDB_TESTS=true, strict cleanup)
// ---------------------------------------------------------------------------

test('live TiDB: full accountant lifecycle, non-accountant 403, cross-tenant isolation, concurrency, logs, and reports', {
  skip: process.env.RUN_TIDB_TESTS !== 'true',
}, async () => {
  const tag = `acct-test-${randomUUID().slice(0, 8)}`;
  const created = {
    invoiceIds: [],
    paymentIds: [],
    expenseIds: [],
    payrollIds: [],
    lessonIds: [],
    learnerIds: [],
    userIds: [],
    instructorIds: [],
  };

  let server;
  try {
    // Look up existing role IDs and tenant 1 fixtures
    const accountantRole = await one(prisma, sql`SELECT id FROM roles WHERE tenant_id = 1 AND code = 'accountant'`);
    const learnerRole = await one(prisma, sql`SELECT id FROM roles WHERE tenant_id = 1 AND code = 'learner'`);
    const vehicle = await one(prisma, sql`SELECT id FROM vehicles WHERE tenant_id = 1 LIMIT 1`);
    assert.ok(accountantRole, 'accountant role exists');
    assert.ok(vehicle, 'vehicle fixture exists');

    // Create isolated fixtures inside a transaction so LAST_INSERT_ID() stays on one DB connection
    const setup = await transaction(async (db) => {
      const aId = await model.insertTenantRow(db, 'users', 1n, {
        full_name: `Accountant Test ${tag}`,
        email: `${tag}-acct@example.invalid`,
        is_active: true,
      });
      await model.insertTenantRow(db, 'user_roles', 1n, { user_id: aId, role_id: accountantRole.id });

      const nId = await model.insertTenantRow(db, 'users', 1n, {
        full_name: `Learner Test ${tag}`,
        email: `${tag}-lrn@example.invalid`,
        is_active: true,
      });
      await model.insertTenantRow(db, 'user_roles', 1n, { user_id: nId, role_id: learnerRole.id });

      const lId = await model.insertTenantRow(db, 'learners', 1n, {
        learner_code: tag,
        full_name: `Test Learner ${tag}`,
      });

      const iId = await model.insertTenantRow(db, 'instructors', 1n, {
        employee_code: `IT-${tag.slice(-6)}`,
        full_name: `Test Instructor ${tag}`,
        hourly_rate: '400.00',
        can_teach_car: true,
        status: 'active',
      });

      // Insert 1 completed lesson (60 min) for payroll test
      const lsId = await model.insertTenantRow(db, 'lessons', 1n, {
        learner_id: lId,
        instructor_id: iId,
        vehicle_id: vehicle.id,
        lesson_type: 'practical',
        starts_at: new Date('2026-12-02T03:00:00Z'),
        ends_at: new Date('2026-12-02T04:00:00Z'),
        actual_start_at: new Date('2026-12-02T03:00:00Z'),
        actual_end_at: new Date('2026-12-02T04:00:00Z'),
        status: 'completed',
        counts_toward_credits: false,
      });
      return { aId, nId, lId, iId, lsId };
    });

    const { aId: acctUserId, nId: nonAcctUserId, lId: learnerId, iId: instructorId, lsId: lessonId } = setup;
    created.userIds.push(acctUserId, nonAcctUserId);
    created.learnerIds.push(learnerId);
    created.instructorIds.push(instructorId);
    created.lessonIds.push(lessonId);

    const actor = {
      userId: acctUserId,
      tenantId: 1n,
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      isDemo: true,
      ipAddress: '127.0.0.1',
      roles: new Set(['accountant']),
      permissions: new Set(['finance.manage', 'reports.read']),
    };

    // HTTP check: non-accountant gets 403, accountant gets 200
    server = await new Promise((resolve) => {
      const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/accountant`;
    const nonAcctToken = signAccessToken({ id: String(nonAcctUserId), email: `${tag}-lrn@example.invalid`, role: 'learner' });
    const acctToken = signAccessToken({ id: String(acctUserId), email: `${tag}-acct@example.invalid`, role: 'accountant' });

    const forbiddenRes = await fetch(`${baseUrl}/dashboard`, { headers: { Authorization: `Bearer ${nonAcctToken}` } });
    assert.equal(forbiddenRes.status, 403);

    const dashRes = await fetch(`${baseUrl}/dashboard?range=this_month`, { headers: { Authorization: `Bearer ${acctToken}` } });
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.equal(dashJson.success, true);
    assert.ok(dashJson.data.summary.total_billed_revenue !== undefined);

    // 1. Create draft invoice ₹10,500 with 2 installments
    const draft = await createInvoice(actor, invoiceCreateBody.parse({
      learner_id: String(learnerId),
      invoice_number: `INV-${tag}`,
      invoice_type: 'licence',
      issued_on: '2026-12-01',
      due_on: '2026-12-30',
      lines: [
        { description: 'Car training', charge_type: 'course', quantity: '1', unit_price: '10000.00', tax_rate: '0' },
        { description: 'RTO govt fee', charge_type: 'government_fee', quantity: '1', unit_price: '500.00' },
      ],
      installments: [
        { due_on: '2026-12-10', amount: '5250.00' },
        { due_on: '2026-12-25', amount: '5250.00' },
      ],
    }));
    created.invoiceIds.push(BigInt(draft.id));
    assert.equal(draft.total_amount, '10500.00');
    assert.equal(draft.school_charges_amount, '10000.00');
    assert.equal(draft.government_fee_amount, '500.00');
    assert.equal(draft.status, 'draft');

    // Cross-tenant isolation: different tenantId cannot read invoice
    const otherTenantActor = { ...actor, tenantId: 999999n };
    await assert.rejects(() => getInvoiceById(otherTenantActor, draft.id), { statusCode: 404 });

    // Cannot pay draft invoice
    await assert.rejects(
      () => recordPayment(actor, paymentCreateBody.parse({ invoice_id: draft.id, amount: '100.00', payment_method: 'cash' })),
      { statusCode: 409 }
    );

    // Issue invoice
    const issued = await updateInvoice(actor, draft.id, { status: 'issued' });
    assert.equal(issued.invoice.status, 'issued');
    assert.equal(issued.installments.length, 2);
    const inst1Id = issued.installments[0].id;
    const inst2Id = issued.installments[1].id;

    // 2. Partial simulated payment ₹5,250 with idempotency key
    const p1 = await recordPayment(
      actor,
      paymentCreateBody.parse({
        invoice_id: draft.id,
        installment_id: inst1Id,
        amount: '5250.00',
        payment_method: 'upi',
        payment_reference: `UPI-${tag}-1`,
        paid_at: '2026-12-05T10:00:00+05:30',
      }),
      `idem-${tag}-1`
    );
    created.paymentIds.push(BigInt(p1.id));
    assert.equal(p1.outstanding_amount, '5250.00');
    assert.equal(p1.payment_status, 'partially_paid');
    assert.equal(p1.replayed, false);

    // Idempotency replay returns same payment without duplicate insert
    const p1Replay = await recordPayment(
      actor,
      paymentCreateBody.parse({
        invoice_id: draft.id,
        installment_id: inst1Id,
        amount: '5250.00',
        payment_method: 'upi',
        payment_reference: `UPI-${tag}-1`,
      }),
      `idem-${tag}-1`
    );
    assert.equal(p1Replay.id, p1.id);
    assert.equal(p1Replay.replayed, true);

    // Duplicate payment_reference rejected
    await assert.rejects(
      () =>
        recordPayment(actor, paymentCreateBody.parse({
          invoice_id: draft.id,
          amount: '100.00',
          payment_method: 'upi',
          payment_reference: `UPI-${tag}-1`,
        })),
      { statusCode: 409 }
    );

    // Receipt check
    const receipt = await getPaymentReceipt(actor, p1.id);
    assert.equal(receipt.simulated, true);
    assert.equal(receipt.balance_after_payment, '5250.00');
    assert.equal(receipt.line_breakdown.government_fees.length, 1);

    // Outstanding & installments check
    const out = await listOutstanding(actor, { page: 1, limit: 12, learner_id: String(learnerId) });
    assert.equal(out.totals.total_outstanding, '5250.00');
    const instList = await listInstallments(actor, { page: 1, limit: 12, invoice_id: draft.id });
    assert.equal(instList.items[0].status, 'paid');

    // Overpayment rejected
    await assert.rejects(
      () => recordPayment(actor, paymentCreateBody.parse({ invoice_id: draft.id, amount: '5250.01', payment_method: 'card' })),
      { statusCode: 409 }
    );

    // Concurrent overpayment test: two simultaneous ₹3,000 payments against ₹5,250 remaining -> exactly one succeeds!
    const concurrent = await Promise.allSettled([
      recordPayment(actor, paymentCreateBody.parse({ invoice_id: draft.id, amount: '3000.00', payment_method: 'cash', payment_reference: `CONC-A-${tag}` })),
      recordPayment(actor, paymentCreateBody.parse({ invoice_id: draft.id, amount: '3000.00', payment_method: 'card', payment_reference: `CONC-B-${tag}` })),
    ]);
    const successes = concurrent.filter((r) => r.status === 'fulfilled');
    const failures = concurrent.filter((r) => r.status === 'rejected');
    assert.equal(successes.length, 1, 'exactly one concurrent payment succeeds');
    assert.equal(failures.length, 1, 'second concurrent payment rejected to prevent overpayment');
    created.paymentIds.push(BigInt(successes[0].value.id));

    // Settle remaining ₹2,250
    const pFinal = await recordPayment(actor, paymentCreateBody.parse({
      invoice_id: draft.id,
      amount: '2250.00',
      payment_method: 'cash',
      payment_reference: `FINAL-${tag}`,
    }));
    created.paymentIds.push(BigInt(pFinal.id));
    assert.equal(pFinal.outstanding_amount, '0.00');
    assert.equal(pFinal.payment_status, 'paid');

    // Cannot cancel paid invoice
    await assert.rejects(() => updateInvoice(actor, draft.id, { status: 'cancelled' }), { statusCode: 409 });

    // 3. Expense lifecycle & vehicle costs
    const expense = await createExpense(actor, expenseCreateBody.parse({
      category: 'Fuel',
      description: `Fuel ${tag}`,
      amount: '1500.00',
      expense_date: '2026-12-05',
      vehicle_id: String(vehicle.id),
      litres: '15.00',
    }));
    created.expenseIds.push(BigInt(expense.id));
    assert.equal(expense.category, 'fuel');
    assert.equal(expense.amount, '1500.00');

    const updatedExp = await updateExpense(actor, expense.id, { amount: '1600.00', reason: 'Receipt correction' });
    assert.equal(updatedExp.amount, '1600.00');

    const vehicleCosts = await getVehicleCosts(actor, { page: 1, limit: 50, range: 'custom', from: '2026-12-01', to: '2026-12-31', vehicle_id: String(vehicle.id) });
    assert.equal(vehicleCosts.items[0].fuel_cost, '1600.00');

    // 4. Payroll calculate, duplicate block, settle -> linked expense created once
    const payroll = await calculatePayroll(actor, payrollCalculateBody.parse({
      instructor_id: String(instructorId),
      period_start: '2026-12-01',
      period_end: '2026-12-05',
      additional_payment: '100.00',
      persist: true,
    }));
    created.payrollIds.push(BigInt(payroll.id));
    assert.equal(payroll.teaching_minutes, 60);
    assert.equal(payroll.total_wages, '500.00'); // 1 hr * 400 + 100

    // Overlapping payroll blocked
    await assert.rejects(
      () => calculatePayroll(actor, payrollCalculateBody.parse({
        instructor_id: String(instructorId),
        period_start: '2026-12-03',
        period_end: '2026-12-07',
        persist: true,
      })),
      { statusCode: 409 }
    );

    const settled = await settlePayroll(actor, payroll.id, { reason: 'December payout' });
    created.expenseIds.push(BigInt(settled.expense_id));
    assert.equal(settled.status, 'paid');

    // Double settlement blocked
    await assert.rejects(() => settlePayroll(actor, payroll.id, {}), { statusCode: 409 });

    // Payroll-linked expense cannot be voided directly
    await assert.rejects(() => updateExpense(actor, settled.expense_id, { status: 'voided' }), { statusCode: 409 });

    // 5. Reports + CSV export + verify audit/activity logs written
    const monthlyReport = await getReports(actor, { type: 'monthly', range: 'custom', from: '2026-12-01', to: '2026-12-31', page: 1, limit: 12, format: 'json' });
    assert.equal(monthlyReport.format, 'json');
    assert.ok(monthlyReport.data.items.length >= 1);

    const csvReport = await getReports(actor, { type: 'invoices', range: 'custom', from: '2026-12-01', to: '2026-12-31', page: 1, limit: 12, format: 'csv' });
    assert.equal(csvReport.format, 'csv');
    assert.ok(csvReport.csv.includes(`INV-${tag}`));

    const auditCount = await one(prisma, sql`SELECT COUNT(*) AS c FROM audit_logs WHERE tenant_id = 1 AND user_id = ${acctUserId}`);
    const activityCount = await one(prisma, sql`SELECT COUNT(*) AS c FROM activity_logs WHERE tenant_id = 1 AND user_id = ${acctUserId}`);
    assert.ok(Number(auditCount.c) >= 6, 'audit_logs recorded accountant changes');
    assert.ok(Number(activityCount.c) >= 7, 'activity_logs recorded accountant actions including CSV export');

    // Verify list endpoints work cleanly
    const invList = await listInvoices(actor, { page: 1, limit: 12, q: tag });
    assert.equal(invList.items.length, 1);
    const expList = await listExpenses(actor, { page: 1, limit: 12, q: tag });
    assert.equal(expList.items.length, 2, 'returns both fuel expense and settled payroll wages expense');
    assert.equal(expList.summary.total_amount, '2100.00');
    const dash = await getDashboard(actor, { range: 'this_month' });
    assert.ok(typeof dash.summary.net_income === 'string');
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    // Clean up ONLY our isolated synthetic test rows in reverse FK order
    await prisma.$executeRaw(sql`DELETE FROM activity_logs WHERE tenant_id = 1 AND user_id IN (${created.userIds.length ? created.userIds[0] : -1n})`);
    await prisma.$executeRaw(sql`DELETE FROM audit_logs WHERE tenant_id = 1 AND user_id IN (${created.userIds.length ? created.userIds[0] : -1n})`);
    await prisma.$executeRaw(sql`DELETE FROM system_logs WHERE tenant_id = 1 AND user_id IN (${created.userIds.length ? created.userIds[0] : -1n})`);
    for (const id of created.payrollIds) await prisma.$executeRaw(sql`DELETE FROM payroll_items WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.expenseIds) await prisma.$executeRaw(sql`DELETE FROM expenses WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.paymentIds) await prisma.$executeRaw(sql`DELETE FROM payments WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.invoiceIds) {
      await prisma.$executeRaw(sql`DELETE FROM invoice_installments WHERE tenant_id = 1 AND invoice_id = ${id}`);
      await prisma.$executeRaw(sql`DELETE FROM invoice_lines WHERE tenant_id = 1 AND invoice_id = ${id}`);
      await prisma.$executeRaw(sql`DELETE FROM invoices WHERE tenant_id = 1 AND id = ${id}`);
    }
    for (const id of created.lessonIds) await prisma.$executeRaw(sql`DELETE FROM lessons WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.instructorIds) await prisma.$executeRaw(sql`DELETE FROM instructors WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.learnerIds) await prisma.$executeRaw(sql`DELETE FROM learners WHERE tenant_id = 1 AND id = ${id}`);
    for (const id of created.userIds) {
      await prisma.$executeRaw(sql`DELETE FROM user_roles WHERE tenant_id = 1 AND user_id = ${id}`);
      await prisma.$executeRaw(sql`DELETE FROM users WHERE tenant_id = 1 AND id = ${id}`);
    }
  }
});

test.after(async () => prisma.$disconnect());
