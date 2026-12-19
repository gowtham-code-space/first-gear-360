import { one, sql } from '../../db/repository.js';

export function storeLearnerFile(db, documentId, fileName, mediaType, bytes) {
  return db.$executeRaw(sql`INSERT INTO document_files (learner_document_id, content, file_name, media_type)
    VALUES (${documentId}, ${bytes}, ${fileName}, ${mediaType})`);
}

export function storeVehicleFile(db, documentId, fileName, mediaType, bytes) {
  return db.$executeRaw(sql`INSERT INTO document_files (vehicle_document_id, content, file_name, media_type)
    VALUES (${documentId}, ${bytes}, ${fileName}, ${mediaType})`);
}

export function findLearnerFile(db, actor, documentId) {
  const ownership = actor.permissions.has('admissions.manage') ? sql`` : sql`AND l.user_id = ${actor.userId} AND l.status = 'active'`;
  return one(db, sql`SELECT d.file_name, f.media_type, f.content FROM document_files f
    JOIN learner_documents d ON d.id = f.learner_document_id
    JOIN learners l ON l.id = d.learner_id
    WHERE d.id = ${documentId} ${ownership}`);
}

export function findVehicleFile(db, documentId) {
  return one(db, sql`SELECT f.file_name, f.media_type, f.content FROM document_files f
    JOIN vehicle_documents d ON d.id = f.vehicle_document_id
    WHERE d.id = ${documentId}`);
}
