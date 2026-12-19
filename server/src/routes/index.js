import { Router } from 'express';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createHealthRouter } from '../modules/health/health.routes.js';

export function createApiRouter({ authLimiter } = {}) {
  const router = Router();

  router.use('/health', createHealthRouter());
  router.use('/v1/auth', createAuthRouter({ authLimiter }));

  return router;
}
