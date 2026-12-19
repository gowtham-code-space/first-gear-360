import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { healthController } from './health.controller.js';

export function createHealthRouter() {
  const router = Router();

  router.get('/', healthController.liveness);
  router.get('/ready', asyncHandler(healthController.readiness));

  return router;
}
