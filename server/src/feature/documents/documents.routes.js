import express from 'express';
import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { params } from '../../shared/school/school.validation.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  downloadLearnerDocument, downloadVehicleDocument, uploadLearnerDocument, uploadVehicleDocument,
} from './documents.controller.js';
import {
  documentMediaTypes, fileBytesSchema, learnerUploadQuery, uploadLimit, vehicleUploadQuery,
} from './documents.validation.js';

function requireDocumentMediaType(req, _res, next) {
  if (!req.is(documentMediaTypes)) return next(new ApiError(415, 'Upload a PDF, PNG or JPEG file'));
  next();
}

export function registerDocuments({ router }) {
  const parseFile = express.raw({ type: documentMediaTypes, limit: uploadLimit, inflate: false });
  const admissions = requirePermission('admissions.manage', 'learning.read_own');
  const fleet = requirePermission('fleet.manage');
  router.post('/enrollments/:id/documents/upload', admissions, requireDocumentMediaType, parseFile,
    validate({ params, query: learnerUploadQuery, body: fileBytesSchema }), uploadLearnerDocument);
  router.get('/learner-documents/:id/file', admissions, validate({ params }), downloadLearnerDocument);
  router.post('/vehicles/:id/documents/upload', fleet, requireDocumentMediaType, parseFile,
    validate({ params, query: vehicleUploadQuery, body: fileBytesSchema }), uploadVehicleDocument);
  router.get('/vehicle-documents/:id/file', fleet, validate({ params }), downloadVehicleDocument);
}
