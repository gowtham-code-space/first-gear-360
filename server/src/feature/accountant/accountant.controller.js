import { sendCreated, sendSuccess } from '../../utils/response.js';
import * as service from './accountant.service.js';

export async function getDashboard(req, res) {
  const data = await service.getDashboard(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function listInvoices(req, res) {
  const data = await service.listInvoices(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function getInvoiceById(req, res) {
  const data = await service.getInvoiceById(req.accountant, req.validated.params.id);
  return sendSuccess(res, { data });
}

export async function createInvoice(req, res) {
  const data = await service.createInvoice(req.accountant, req.validated.body, req.get('Idempotency-Key') || null);
  if (data.replayed) return sendSuccess(res, { message: 'Idempotent replay', data });
  return sendCreated(res, { message: 'Draft invoice created', data });
}

export async function updateInvoice(req, res) {
  const data = await service.updateInvoice(req.accountant, req.validated.params.id, req.validated.body);
  return sendSuccess(res, { message: 'Invoice updated', data });
}

export async function cancelInvoice(req, res) {
  const data = await service.cancelInvoice(req.accountant, req.validated.params.id, req.validated.body);
  return sendSuccess(res, { message: 'Invoice cancelled', data });
}

export async function listPayments(req, res) {
  const data = await service.listPayments(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function getPaymentById(req, res) {
  const data = await service.getPaymentById(req.accountant, req.validated.params.id);
  return sendSuccess(res, { data });
}

export async function getPaymentReceipt(req, res) {
  const data = await service.getPaymentReceipt(req.accountant, req.validated.params.id);
  return sendSuccess(res, { data });
}

export async function recordPayment(req, res) {
  const data = await service.recordPayment(req.accountant, req.validated.body, req.get('Idempotency-Key') || null);
  if (data.replayed) return sendSuccess(res, { message: 'Payment already recorded', data });
  return sendCreated(res, { message: 'Simulated payment recorded', data });
}

export async function listOutstanding(req, res) {
  const data = await service.listOutstanding(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function listInstallments(req, res) {
  const data = await service.listInstallments(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function listExpenses(req, res) {
  const data = await service.listExpenses(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function getExpenseById(req, res) {
  const data = await service.getExpenseById(req.accountant, req.validated.params.id);
  return sendSuccess(res, { data });
}

export async function createExpense(req, res) {
  const data = await service.createExpense(req.accountant, req.validated.body, req.get('Idempotency-Key') || null);
  if (data.replayed) return sendSuccess(res, { message: 'Idempotent replay', data });
  return sendCreated(res, { message: 'Expense recorded', data });
}

export async function updateExpense(req, res) {
  const data = await service.updateExpense(req.accountant, req.validated.params.id, req.validated.body);
  return sendSuccess(res, { message: 'Expense updated', data });
}

export async function listPayroll(req, res) {
  const data = await service.listPayroll(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function getPayrollById(req, res) {
  const data = await service.getPayrollById(req.accountant, req.validated.params.id);
  return sendSuccess(res, { data });
}

export async function calculatePayroll(req, res) {
  const data = await service.calculatePayroll(req.accountant, req.validated.body, req.get('Idempotency-Key') || null);
  if (data.replayed) return sendSuccess(res, { message: 'Idempotent replay', data });
  const statusCode = data.persisted ? 201 : 200;
  return sendSuccess(res, {
    statusCode,
    message: data.persisted ? 'Payroll record created' : 'Payroll calculated',
    data,
  });
}

export async function createPayroll(req, res) {
  const data = await service.calculatePayroll(
    req.accountant,
    { ...req.validated.body, persist: true },
    req.get('Idempotency-Key') || null
  );
  if (data.replayed) return sendSuccess(res, { message: 'Idempotent replay', data });
  return sendCreated(res, { message: 'Payroll record created', data });
}

export async function updatePayroll(req, res) {
  const data = await service.updatePayroll(req.accountant, req.validated.params.id, req.validated.body);
  return sendSuccess(res, { message: 'Payroll updated', data });
}

export async function settlePayroll(req, res) {
  const data = await service.settlePayroll(
    req.accountant,
    req.validated.params.id,
    req.validated.body,
    req.get('Idempotency-Key') || null
  );
  if (data.replayed) return sendSuccess(res, { message: 'Payroll already settled', data });
  return sendSuccess(res, { message: 'Simulated payroll settlement recorded', data });
}

export async function getVehicleCosts(req, res) {
  const data = await service.getVehicleCosts(req.accountant, req.validated.query);
  return sendSuccess(res, { data });
}

export async function getReports(req, res) {
  const result = await service.getReports(req.accountant, req.validated.query);
  if (result.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.status(200).send(result.csv);
  }
  return sendSuccess(res, { data: result.data });
}
