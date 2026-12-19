import * as service from './fleet.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const vehicleDocument = commandController('vehicle-document', service.vehicleDocument, 201);
export const vehicleBreakdown = commandController('vehicle-breakdown', service.vehicleBreakdown, 201);
export const breakdownLessonReassign = commandController('breakdown-lesson-reassign', service.breakdownLessonReassign);
export const breakdownResolve = commandController('breakdown-resolve', service.breakdownResolve);
export const maintenanceCreate = commandController('maintenance-create', service.maintenanceCreate, 201);
export const maintenanceStatus = commandController('maintenance-status', service.maintenanceStatus);
export const vehicleUsage = commandController('vehicle-usage', service.vehicleUsage, 201);
export const trafficFineReview = commandController('traffic-fine-review', service.trafficFineReview);
