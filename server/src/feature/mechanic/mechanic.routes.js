import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { loadMembership, requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import * as controllers from './mechanic.controller.js';
import {
  mechanicCompleteBody,
  mechanicCostBody,
  mechanicMaintenanceParams,
  mechanicRepairBody,
  mechanicVehicleParams,
  mechanicVehiclesQuery,
} from './mechanic.validation.js';

function requireMechanicRole(req, _res, next) {
  if (!req.membership?.roles?.has('fleet_manager')) {
    return next(ApiError.forbidden('Mechanic role is required'));
  }
  return next();
}

function rejectVehicleMutation(_req, _res, next) {
  return next(ApiError.forbidden('Mechanics are not authorized to create or delete vehicles'));
}

export function createMechanicRouter() {
  const router = Router();

  router.use(
    authenticate,
    loadMembership,
    requireMechanicRole,
    requirePermission('fleet.manage'),
  );

  router.get('/dashboard', controllers.getDashboard);

  router.get(
    '/vehicles',
    validate({ query: mechanicVehiclesQuery }),
    controllers.listVehicles,
  );
  router.post('/vehicles', rejectVehicleMutation);
  router.delete('/vehicles/:id', rejectVehicleMutation);

  router.get(
    '/vehicles/:id',
    validate({ params: mechanicVehicleParams }),
    controllers.getVehicleDetail,
  );
  router.get(
    '/vehicles/:id/maintenance',
    validate({ params: mechanicVehicleParams }),
    controllers.getVehicleMaintenance,
  );
  router.patch(
    '/vehicles/:id/repair',
    validate({ params: mechanicVehicleParams, body: mechanicRepairBody }),
    controllers.updateVehicleRepair,
  );

  router.patch(
    '/maintenance/:id/cost',
    validate({ params: mechanicMaintenanceParams, body: mechanicCostBody }),
    controllers.updateMaintenanceCost,
  );
  router.post(
    '/maintenance/:id/complete',
    validate({ params: mechanicMaintenanceParams, body: mechanicCompleteBody }),
    controllers.completeMaintenance,
  );

  return router;
}
