import { one, sql } from '../../db/repository.js';

export const vehiclesResource = {
  table: 'vehicles',
  search: ['name', 'registration_number', 'vehicle_code'],
  serialize: true,
};

export const vehicleDocumentsResource = {
  table: 'vehicle_documents',
  projection: sql`vehicle_documents.*,
    (SELECT file_name FROM document_files WHERE vehicle_document_id = vehicle_documents.id) AS file_name`,
};

export const breakdownsResource = { table: 'breakdowns' };

export const breakdownLessonsResource = { table: 'breakdown_affected_lessons' };

export const maintenanceResource = { table: 'maintenance_jobs', search: ['description'] };

export const vehicleUsageResource = { table: 'vehicle_usage' };

export const trafficFinesResource = { table: 'traffic_fines', search: ['fine_reference'] };

export function findUsageOverlap(db, vehicleId, startsAt, endsAt) {
  return one(db, sql`SELECT id FROM vehicle_usage WHERE vehicle_id = ${vehicleId} AND starts_at < ${endsAt} AND (ends_at IS NULL OR ends_at > ${startsAt})`);
}
