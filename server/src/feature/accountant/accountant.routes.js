import { Router } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { loadMembership, requirePermission } from '../../middleware/membership.js';
import { createRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { loadAccountantTenantContext } from './accountant.model.js';
import { logSystemErrorSafe } from './accountant.service.js';
import * as controllers from './accountant.controller.js';
import * as schemas from './accountant.validation.js';

async function requireAccountantContext(req, _res, next) {
  const membership = req.membership;
  if (!membership?.roles?.has('accountant')) {
    return next(ApiError.forbidden('Accountant role is required'));
  }
  if (!membership.permissions?.has('finance.manage')) {
    return next(ApiError.forbidden('Finance management permission is required'));
  }

  const context = await loadAccountantTenantContext(prisma, membership.userId);
  if (!context) {
    return next(ApiError.forbidden('Active tenant context not found for accountant'));
  }

  req.accountant = {
    userId: membership.userId,
    tenantId: BigInt(context.tenant_id),
    timezone: context.timezone || membership.timezone || 'Asia/Kolkata',
    currency: context.currency || 'INR',
    isDemo: Boolean(context.is_demo),
    ipAddress: req.ip ? String(req.ip).slice(0, 45) : null,
    roles: membership.roles,
    permissions: membership.permissions,
  };
  return next();
}

export function createAccountantRouter() {
  const router = Router();
  const searchLimiter = createRateLimiter({
    max: env.SEARCH_RATE_LIMIT_MAX,
    keyGenerator: (req) => String(req.membership?.userId ?? req.ip),
  });
  const limitSearch = (req, res, next) => (Object.hasOwn(req.query, 'q') ? searchLimiter(req, res, next) : next());

  router.use(authenticate, loadMembership, requireAccountantContext);

  // Dashboard
  router.get(
    '/dashboard',
    requirePermission('reports.read'),
    validate({ query: schemas.dashboardQuery }),
    controllers.getDashboard
  );

  // Invoices
  router.get('/invoices', limitSearch, validate({ query: schemas.invoiceListQuery }), controllers.listInvoices);
  router.get('/invoices/:id', validate({ params: schemas.idParams }), controllers.getInvoiceById);
  router.post('/invoices', validate({ body: schemas.invoiceCreateBody }), controllers.createInvoice);
  router.patch(
    '/invoices/:id',
    validate({ params: schemas.idParams, body: schemas.invoiceUpdateBody }),
    controllers.updateInvoice
  );
  router.post(
    '/invoices/:id/cancel',
    validate({ params: schemas.idParams, body: schemas.invoiceCancelBody }),
    controllers.cancelInvoice
  );

  // Payments
  router.get('/payments', limitSearch, validate({ query: schemas.paymentListQuery }), controllers.listPayments);
  router.get('/payments/:id', validate({ params: schemas.idParams }), controllers.getPaymentById);
  router.get('/payments/:id/receipt', validate({ params: schemas.idParams }), controllers.getPaymentReceipt);
  router.post('/payments', validate({ body: schemas.paymentCreateBody }), controllers.recordPayment);

  // Outstanding fees & installments
  router.get('/outstanding', limitSearch, validate({ query: schemas.outstandingListQuery }), controllers.listOutstanding);
  router.get('/installments', limitSearch, validate({ query: schemas.installmentListQuery }), controllers.listInstallments);

  // Expenses
  router.get('/expenses', limitSearch, validate({ query: schemas.expenseListQuery }), controllers.listExpenses);
  router.get('/expenses/:id', validate({ params: schemas.idParams }), controllers.getExpenseById);
  router.post('/expenses', validate({ body: schemas.expenseCreateBody }), controllers.createExpense);
  router.patch(
    '/expenses/:id',
    validate({ params: schemas.idParams, body: schemas.expenseUpdateBody }),
    controllers.updateExpense
  );

  // Instructor payroll
  router.get('/payroll', limitSearch, validate({ query: schemas.payrollListQuery }), controllers.listPayroll);
  router.get('/payroll/:id', validate({ params: schemas.idParams }), controllers.getPayrollById);
  router.post('/payroll/calculate', validate({ body: schemas.payrollCalculateBody }), controllers.calculatePayroll);
  router.post('/payroll', validate({ body: schemas.payrollCalculateBody }), controllers.createPayroll);
  router.patch(
    '/payroll/:id',
    validate({ params: schemas.idParams, body: schemas.payrollUpdateBody }),
    controllers.updatePayroll
  );
  router.post(
    '/payroll/:id/settle',
    validate({ params: schemas.idParams, body: schemas.payrollSettleBody }),
    controllers.settlePayroll
  );

  // Vehicle financial reports (read-only)
  router.get(
    '/vehicle-costs',
    requirePermission('reports.read'),
    limitSearch,
    validate({ query: schemas.vehicleCostsQuery }),
    controllers.getVehicleCosts
  );

  // Financial reports & CSV export
  router.get(
    '/reports',
    requirePermission('reports.read'),
    limitSearch,
    validate({ query: schemas.reportsQuery }),
    controllers.getReports
  );

  // Record technical & validation failures for accountant routes in system_logs (best-effort)
  router.use((err, req, _res, next) => {
    const status = err?.statusCode ?? (err?.name === 'ZodError' ? 422 : 500);
    if (status >= 500 || status === 422 || err?.code?.startsWith?.('P')) {
      void logSystemErrorSafe(err, req);
    }
    return next(err);
  });

  return router;
}
