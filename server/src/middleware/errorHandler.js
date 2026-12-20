import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { isDatabaseUnavailable } from '../db/database-errors.js';
import { ApiError } from '../utils/ApiError.js';
import { sendError, sendValidationError } from '../utils/response.js';

export function notFoundHandler(req, res) {
  return sendError(res, {
    statusCode: 404,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

function normalizeError(err) {
  if (err instanceof ApiError) {
    return err;
  }

  if (err?.name === 'ZodError') {
    const errors = (err.issues || []).map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
      code: issue.code,
    }));
    return ApiError.validation(errors, 'Validation failed');
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return ApiError.unauthorized('Invalid or expired authentication token');
  }

  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'Request body exceeds the upload limit');
  }

  if (err?.type === 'encoding.unsupported') {
    return new ApiError(415, 'Compressed request bodies are unsupported');
  }

  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return ApiError.badRequest('Malformed JSON request payload');
  }

  if (err?.message === 'Not allowed by CORS') {
    return ApiError.forbidden('Origin is not allowed by CORS policy');
  }

  if (isDatabaseUnavailable(err)) {
    return new ApiError(503, 'Database temporarily unavailable. Please try again.');
  }

  // Prisma known request errors
  if (err?.code === 'P2002') {
    return ApiError.conflict('A record with the provided unique field already exists');
  }
  if (err?.code === 'P2025') {
    return ApiError.notFound('Requested record was not found');
  }
  const driverCode = Number(err?.meta?.code ?? err?.meta?.driverAdapterError?.cause?.originalCode);
  if ([1062, 1451, 1452, 3819, 4025, 8231, 1205, 1213, 9007].includes(driverCode) || err?.code === 'P2003') {
    return ApiError.conflict('The request conflicts with existing records or a database constraint');
  }

  return null;
}

export function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);

  if (normalized) {
    if (normalized.statusCode >= 500) {
      logger.error({ err, requestId: req.id }, normalized.message);
    } else {
      logger.warn({ statusCode: normalized.statusCode, requestId: req.id }, normalized.message);
    }

    if (normalized.statusCode === 422) {
      return sendValidationError(res, {
        message: normalized.message,
        errors: normalized.errors || [],
      });
    }

    return sendError(res, {
      statusCode: normalized.statusCode,
      message: normalized.message,
    });
  }

  logger.error({ err, requestId: req.id }, 'Unhandled server error');

  const message =
    env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error';

  return sendError(res, {
    statusCode: 500,
    message,
  });
}
