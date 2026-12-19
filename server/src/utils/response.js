/**
 * Standardized API response helpers enforcing a single JSON envelope across controllers.
 */
export function sendSuccess(res, { statusCode = 200, message = 'Operation successful', data = {} } = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendCreated(res, { message = 'Resource created', data = {} } = {}) {
  return sendSuccess(res, { statusCode: 201, message, data });
}

export function sendNoContent(res) {
  return res.status(204).send();
}

export function sendError(res, { statusCode = 500, message = 'Something went wrong' } = {}) {
  return res.status(statusCode).json({
    success: false,
    message,
  });
}

export function sendValidationError(res, { message = 'Validation failed', errors = [] } = {}) {
  return res.status(422).json({
    success: false,
    message,
    errors,
  });
}
