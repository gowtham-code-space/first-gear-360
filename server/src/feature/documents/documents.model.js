import { one, sql } from '../../db/repository.js';

export function storeLearnerFile(db, tenantId, documentId, fileName, mediaType, bytes) {
  return db.$executeRaw(sql`INSERT INTO document_files (tenant_id, learner_document_id, content, file_name, media_type)
    VALUES (${tenantId}, ${documentId}, ${bytes}, ${fileName}, ${mediaType})`);
}

export function storeVehicleFile(db, tenantId, documentId, fileName, mediaType, bytes) {
  return db.$executeRaw(sql`INSERT INTO document_files (tenant_id, vehicle_document_id, content, file_name, media_type)
    VALUES (${tenantId}, ${documentId}, ${bytes}, ${fileName}, ${mediaType})`);
}

export function findLearnerFile(db, actor, documentId) {
  const ownership = actor.permissions.has('admissions.manage') ? sql`` : sql`AND l.user_id = ${actor.userId} AND l.status = 'active'`;
  return one(db, sql`SELECT d.file_name, f.media_type, f.content FROM document_files f
    JOIN learner_documents d ON d.tenant_id = f.tenant_id AND d.id = f.learner_document_id
    JOIN learners l ON l.tenant_id = d.tenant_id AND l.id = d.learner_id
    WHERE f.tenant_id = ${actor.tenantId} AND d.id = ${documentId} ${ownership}`);
}

export function findVehicleFile(db, tenantId, documentId) {
  return one(db, sql`SELECT f.file_name, f.media_type, f.content FROM document_files f
    JOIN vehicle_documents d ON d.tenant_id = f.tenant_id AND d.id = f.vehicle_document_id
    WHERE f.tenant_id = ${tenantId} AND d.id = ${documentId}`);
}
