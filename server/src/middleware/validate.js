import { ApiError } from '../utils/ApiError.js';

/**
 * Format Zod validation issues into a consistent field-level error array.
 */
function formatZodIssues(issues, source) {
  return issues.map((issue) => ({
    location: source,
    field: issue.path.length > 0 ? issue.path.join('.') : source,
    message: issue.message,
    code: issue.code,
  }));
}

/**
 * Validate request body, query, and/or params with Zod schemas.
 * Responds with HTTP 422 via error middleware on validation failure.
 */
export function validate(schemas = {}) {
  return async function validateRequest(req, _res, next) {
    try {
      const errors = [];
      const validated = {};

      for (const target of ['params', 'query', 'body']) {
        const schema = schemas[target];
        if (!schema) continue;

        const result = await schema.safeParseAsync(req[target]);
        if (!result.success) {
          errors.push(...formatZodIssues(result.error.issues, target));
        } else {
          validated[target] = result.data;
        }
      }

      if (errors.length > 0) {
        return next(ApiError.validation(errors, 'Validation failed'));
      }

      req.validated = { ...(req.validated || {}), ...validated };
      // Only reassign req.body; Express 5 defines req.query and req.params via getters
      if (validated.body !== undefined) {
        req.body = validated.body;
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
