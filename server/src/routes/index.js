import { Router } from 'express';
import { createAccountantRouter } from '../feature/accountant/accountant.routes.js';
import { createAuthRouter } from '../feature/auth/auth.routes.js';
import { createHealthRouter } from '../feature/health/health.routes.js';
import { createMechanicRouter } from '../feature/mechanic/mechanic.routes.js';
import { createSchoolApiRouter } from './school.js';

export function createApiRouter({ authLimiter } = {}) {
  const router = Router();

  router.use('/health', createHealthRouter());
  router.use('/v1/auth', createAuthRouter({ authLimiter }));
  router.use('/accountant', createAccountantRouter());
  router.use('/v1/mechanic', createMechanicRouter());
  router.use('/v1', createSchoolApiRouter());

  return router;
}
