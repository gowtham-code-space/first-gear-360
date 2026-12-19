import { one, sql } from '../../db/repository.js';

export const vehiclesResource = {
  table: 'vehicles',
  search: ['name', 'registration_number', 'vehicle_code'],
  serialize: true,
};

export const vehicleDocumentsResource = { table: 'vehicle_documents' };

export const breakdownsResource = { table: 'breakdowns' };

export const breakdownLessonsResource = { table: 'breakdown_affected_lessons' };

export const maintenanceResource = { table: 'maintenance_jobs', search: ['description'] };

export const vehicleUsageResource = { table: 'vehicle_usage' };

export const trafficFinesResource = { table: 'traffic_fines', search: ['fine_reference'] };

export function findUsageOverlap(db, tenantId, vehicleId, startsAt, endsAt) {
  return one(db, sql`SELECT id FROM vehicle_usage WHERE tenant_id = ${tenantId}
    AND vehicle_id = ${vehicleId} AND starts_at < ${endsAt} AND (ends_at IS NULL OR ends_at > ${startsAt})`);
}
