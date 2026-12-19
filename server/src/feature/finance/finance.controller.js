import { sendSuccess } from '../../utils/response.js';
import { getOverview } from './finance.service.js';
import * as service from './finance.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const invoiceCreate = commandController('invoice-create', service.invoiceCreate, 201);
export const invoiceStatus = commandController('invoice-status', service.invoiceStatus);
export const invoicePayment = commandController('invoice-payment', service.invoicePayment, 201);
export const expenseRecord = commandController('expense-record', service.expenseRecord, 201);
export const payrollCreate = commandController('payroll-create', service.payrollCreate, 201);
export const payrollSettle = commandController('payroll-settle', service.payrollSettle);

export async function overview(req, res) {
  const data = await getOverview(req.membership);
  sendSuccess(res, { data });
}
