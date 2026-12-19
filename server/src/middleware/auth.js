import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../utils/jwt.js';

/**
 * Verify Bearer access JWT in Authorization header and attach req.user.
 */
export function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(ApiError.unauthorized('Missing or invalid Authorization Bearer token'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(ApiError.unauthorized('Missing access token'));
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      ...(payload.familyId ? { familyId: payload.familyId } : {}),
    };
    return next();
  } catch (_error) {
    return next(ApiError.unauthorized('Access token is invalid or expired'));
  }
}

/**
 * Enforce role-based access control (RBAC) for authenticated routes.
 */
export function authorize(...allowedRoles) {
  return function requireRoles(req, _res, next) {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return next(ApiError.forbidden('Insufficient role permissions'));
    }

    return next();
  };
}
