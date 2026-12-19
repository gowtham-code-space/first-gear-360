import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import { writeSystemLog } from './mechanic.model.js';
import * as service from './mechanic.service.js';

function withSystemLogging(handler, source) {
  return asyncHandler(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (err) {
      await writeSystemLog({
        userId: req.membership?.userId ?? null,
        level: err?.statusCode && err.statusCode < 500 ? 'warn' : 'error',
        source,
        message: err?.message || 'Unexpected mechanic error',
        stackTrace: err?.stack || null,
        requestId: req.id ? String(req.id) : null,
        metadata: { method: req.method, path: req.originalUrl },
      });
      throw err;
    }
  });
}

export const getDashboard = withSystemLogging(async (_req, res) => {
  const data = await service.getDashboard();
  return sendSuccess(res, { message: 'Mechanic dashboard retrieved', data });
}, 'mechanic.dashboard');

export const listVehicles = withSystemLogging(async (req, res) => {
  const data = await service.listVehicles(req.validated?.query || req.query);
  return sendSuccess(res, { message: 'Mechanic vehicles retrieved', data });
}, 'mechanic.vehicles.list');

export const getVehicleDetail = withSystemLogging(async (req, res) => {
  const vehicleId = BigInt(req.validated?.params?.id || req.params.id);
  const data = await service.getVehicleDetail(vehicleId);
  return sendSuccess(res, { message: 'Vehicle detail retrieved', data });
}, 'mechanic.vehicles.detail');

export const getVehicleMaintenance = withSystemLogging(async (req, res) => {
  const vehicleId = BigInt(req.validated?.params?.id || req.params.id);
  const data = await service.getVehicleMaintenance(vehicleId);
  return sendSuccess(res, { message: 'Vehicle maintenance details retrieved', data });
}, 'mechanic.vehicles.maintenance');

export const updateVehicleRepair = withSystemLogging(async (req, res) => {
  const vehicleId = BigInt(req.validated?.params?.id || req.params.id);
  const body = req.validated?.body || req.body;
  const data = await service.updateVehicleRepair(req.membership, vehicleId, body, {
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Vehicle repair updated', data });
}, 'mechanic.vehicles.repair');

export const updateMaintenanceCost = withSystemLogging(async (req, res) => {
  const jobId = BigInt(req.validated?.params?.id || req.params.id);
  const body = req.validated?.body || req.body;
  const data = await service.updateMaintenanceCost(req.membership, jobId, body, {
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Repair cost updated', data });
}, 'mechanic.maintenance.cost');

export const completeMaintenance = withSystemLogging(async (req, res) => {
  const jobId = BigInt(req.validated?.params?.id || req.params.id);
  const body = req.validated?.body || req.body;
  const data = await service.completeMaintenance(req.membership, jobId, body, {
    ipAddress: req.ip,
  });
  return sendSuccess(res, { message: 'Maintenance job completed', data });
}, 'mechanic.maintenance.complete');
