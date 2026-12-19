import { requirePermission } from '../../middleware/tenant.js';
import {
  invoiceCreateBody,
  invoiceStatusBody,
  invoicePaymentBody,
  expenseRecordBody,
  payrollCreateBody,
  payrollSettleBody,
} from './finance.validation.js';
import {
  invoicesResource,
  invoiceLinesResource,
  invoiceInstallmentsResource,
  paymentsResource,
  expensesResource,
  payrollResource,
} from './finance.model.js';
import * as controllers from './finance.controller.js';

const finance = 'finance.manage';

const readers = [finance, 'finance.read_own', 'learning.read_authorized'];

export function registerFinance({ router, browse, catalog, command, searchLimiter }) {
  browse('/invoices', readers, invoicesResource);
  browse('/invoice-lines', readers, invoiceLinesResource);
  browse('/invoice-installments', readers, invoiceInstallmentsResource);
  browse('/payments', readers, paymentsResource);
  command('/invoices', finance, invoiceCreateBody, controllers.invoiceCreate);
  command('/invoices/:id/status', finance, invoiceStatusBody, controllers.invoiceStatus);
  command('/invoices/:id/payments', finance, invoicePaymentBody, controllers.invoicePayment);
  browse('/expenses', finance, expensesResource);
  command('/expenses', finance, expenseRecordBody, controllers.expenseRecord);
  browse('/payroll', finance, payrollResource);
  command('/payroll', finance, payrollCreateBody, controllers.payrollCreate);
  command('/payroll/:id/settle', finance, payrollSettleBody, controllers.payrollSettle);
  router.get('/reports/overview', requirePermission('reports.read'), searchLimiter, controllers.overview);
}
