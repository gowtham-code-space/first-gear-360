import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { insert, requireRow } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit } from '../../shared/school/school.model.js';
import { findOwnedEnrollment } from '../scheduling/scheduling.model.js';
import { findLearnerFile, findVehicleFile, storeLearnerFile, storeVehicleFile } from './documents.model.js';

const signatures = {
  'application/pdf': { signature: Buffer.from('%PDF-'), extensions: /\.pdf$/i },
  'image/jpeg': { signature: Buffer.from([0xff, 0xd8, 0xff]), extensions: /\.jpe?g$/i },
  'image/png': { signature: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), extensions: /\.png$/i },
};

export function validateDocumentType(mediaType, fileName, bytes) {
  const format = Object.hasOwn(signatures, mediaType) ? signatures[mediaType] : undefined;
  if (!format || !format.extensions.test(fileName)
      || bytes.length <= format.signature.length || !bytes.subarray(0, format.signature.length).equals(format.signature)) {
    throw new ApiError(415, 'File name, content and media type must match a PDF, PNG or JPEG file');
  }
}

export async function uploadLearnerFile(db, actor, enrollmentId, metadata, mediaType, bytes) {
  validateDocumentType(mediaType, metadata.file_name, bytes);
  if (!actor.permissions.has('admissions.manage') && !await findOwnedEnrollment(db, actor, enrollmentId)) {
    throw ApiError.notFound('Enrolment not found');
  }
  const enrollment = await requireRow(db, 'enrollments', actor.tenantId, enrollmentId, true);
  const id = await insert(db, 'learner_documents', {
    tenant_id: actor.tenantId, learner_id: enrollment.learner_id, enrollment_id: enrollmentId,
    ...metadata, storage_key: `private/${randomUUID()}`, mime_type: mediaType, uploaded_by: actor.userId,
  });
  await storeLearnerFile(db, actor.tenantId, id, metadata.file_name, mediaType, bytes);
  await audit(db, actor, 'learner_documents', id, 'create');
  return { id };
}

export async function uploadVehicleFile(db, actor, vehicleId, metadata, mediaType, bytes) {
  const { file_name, ...details } = metadata;
  validateDocumentType(mediaType, file_name, bytes);
  await requireRow(db, 'vehicles', actor.tenantId, vehicleId);
  const id = await insert(db, 'vehicle_documents', {
    tenant_id: actor.tenantId, vehicle_id: vehicleId, ...details, storage_key: `private/${randomUUID()}`,
  });
  await storeVehicleFile(db, actor.tenantId, id, file_name, mediaType, bytes);
  await audit(db, actor, 'vehicle_documents', id, 'create');
  return { id };
}

export async function getLearnerFile(actor, documentId, db = prisma) {
  const file = await findLearnerFile(db, actor, documentId);
  if (!file) throw ApiError.notFound('Document file not found');
  return file;
}

export async function getVehicleFile(actor, documentId) {
  const file = await findVehicleFile(prisma, actor.tenantId, documentId);
  if (!file) throw ApiError.notFound('Document file not found');
  return file;
}
