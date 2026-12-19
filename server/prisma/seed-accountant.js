import assert from 'node:assert/strict';
import { z } from 'zod';
import { prisma } from '../src/config/prisma.js';
import { one, sql } from '../src/db/repository.js';
import * as model from '../src/feature/accountant/accountant.model.js';
import * as finance from '../src/feature/accountant/accountant.service.js';
import * as schema from '../src/feature/accountant/accountant.validation.js';

// Run with SEED_ACCOUNTANT_EMAIL set to an existing demo school accountant.
async function seed() {
  const email = z.email().parse(process.env.SEED_ACCOUNTANT_EMAIL).toLowerCase();
  const user = await one(prisma, sql`SELECT u.id FROM users u
    JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id
    JOIN roles r ON r.id = ur.role_id AND r.tenant_id = u.tenant_id
    WHERE u.email = ${email} AND u.is_active = TRUE AND r.code = 'accountant'`);
  assert(user, 'Expected an active accountant');
  const school = await model.loadAccountantTenantContext(prisma, user.id);
  assert(Number(school?.is_demo) === 1 && school.currency === 'INR', 'Requires a demo INR school');
  const actor = {
    userId: user.id, tenantId: school.tenant_id, timezone: school.timezone,
    currency: school.currency, isDemo: true, ipAddress: '127.0.0.1',
  };
  const { tenantId } = actor;
  const { today } = finance.resolveDateRange({}, actor.timezone);
  const code = 'DEMO-ACCT-01';
  const name = 'Demo Learner - Accounts';
  const learner = await model.runAccountantTx(async (db) => {
    await model.lockTenantSettings(db, tenantId);
    const row = await one(db, sql`SELECT id, full_name FROM learners
      WHERE tenant_id = ${tenantId} AND learner_code = ${code}`);
    if (row) {
      assert.equal(row.full_name, name);
      return row.id;
    }
    return model.insertTenantRow(db, 'learners', tenantId, { learner_code: code, full_name: name });
  });

  // Keep stable references so a rerun never pays an existing invoice again.
  for (const [scenario, amount, payment] of [
    ['DRAFT', '1500', null], ['DUE', '3000', null],
    ['PART', '6000', '2000'], ['PAID', '4000', '4000'],
  ]) {
    const number = code + '-' + scenario;
    const existing = await one(prisma, sql`SELECT id FROM invoices
      WHERE tenant_id = ${tenantId} AND invoice_number = ${number}`);
    const invoice = existing || await finance.createInvoice(actor, schema.invoiceCreateBody.parse({
      learner_id: learner, invoice_number: number, invoice_type: 'enrollment',
      issued_on: today, due_on: finance.advanceDays(today, 7),
      lines: [{ description: 'Demo driving course ' + scenario, charge_type: 'course',
        quantity: '1', unit_price: amount, tax_rate: '0' }],
    }), number);
    const id = String(invoice.id);
    let detail = await finance.getInvoiceById(actor, id);
    assert.equal(detail.learner.id, String(learner));
    assert.equal(detail.invoice.total_amount, amount + '.00');
    if (!existing && scenario !== 'DRAFT') {
      detail = await finance.updateInvoice(actor, id, { status: 'issued' });
      if (payment) {
        await finance.recordPayment(actor, schema.paymentCreateBody.parse({
          invoice_id: id, amount: payment, payment_method: 'upi', payment_reference: number,
        }), number + '-payment');
        detail = await finance.getInvoiceById(actor, id);
      }
    }
    assert.equal(detail.payments.length, payment ? 1 : 0);
    assert.equal(detail.invoice.status, scenario === 'DRAFT' ? 'draft' : 'issued');
    assert.equal(detail.invoice.outstanding_amount, (Number(amount) - Number(payment)).toFixed(2));
    console.log(number, detail.invoice.payment_status, detail.invoice.outstanding_amount);
  }
  const description = 'Demo office supplies ' + code;
  const expense = await one(prisma, sql`SELECT id FROM expenses
    WHERE tenant_id = ${tenantId} AND description = ${description}`);
  if (!expense) await finance.createExpense(actor, schema.expenseCreateBody.parse({
    category: 'office', amount: '450.00', expense_date: today, description,
  }), code + '-office');
  const counts = await one(prisma, sql`SELECT
    (SELECT COUNT(*) FROM invoices WHERE tenant_id = ${tenantId} AND learner_id = ${learner}) invoices,
    (SELECT COUNT(*) FROM payments p JOIN invoices i ON i.id = p.invoice_id
      WHERE p.tenant_id = ${tenantId} AND i.learner_id = ${learner}) payments,
    (SELECT COUNT(*) FROM expenses WHERE tenant_id = ${tenantId}
      AND description = ${description} AND amount = 450) expenses`);
  assert.deepEqual([Number(counts.invoices), Number(counts.payments), Number(counts.expenses)], [4, 2, 1]);
  console.log('Verified demo records', counts);
  await finance.getDashboard(actor, {});
  console.log('Accountant dashboard loaded');
}

try {
  await seed();
} finally {
  await prisma.$disconnect();
}
