import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { sql } from '../db/repository.js';
import { ApiError } from '../utils/ApiError.js';

export async function loadMembership(req, _res, next) {
  if (!env.DB_ENABLED) throw new ApiError(503, 'Database features are disabled');
  if (typeof req.user?.id !== 'string' || !/^[1-9]\d{0,18}$/.test(req.user.id)) {
    throw ApiError.unauthorized('Sign in again');
  }
  const userId = BigInt(req.user.id);
  if (userId > 9223372036854775807n) throw ApiError.unauthorized('Sign in again');
  if (req.user.familyId) {
    const activeSessions = await prisma.$queryRaw(sql`SELECT id FROM refresh_sessions
      WHERE family_id = ${req.user.familyId} AND user_id = ${userId}
        AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) LIMIT 1`);
    if (!activeSessions.length) throw ApiError.unauthorized('Session has been revoked; please sign in again');
  }
  const rows = await prisma.$queryRaw(sql`SELECT s.timezone, r.code AS role, p.code AS permission
    FROM users u JOIN school_settings s ON s.id = 1
    JOIN user_roles ur ON ur.user_id = u.id
    JOIN roles r ON r.id = ur.role_id
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE u.id = ${userId} AND u.is_active = TRUE`);
  if (!rows.length) throw ApiError.forbidden('School membership is inactive');
  req.membership = {
    userId,
    timezone: rows[0].timezone,
    roles: new Set(rows.map((row) => row.role)),
    permissions: new Set(rows.map((row) => row.permission).filter(Boolean)),
  };
  next();
}

export function requirePermission(...permissions) {
  return (req, _res, next) => {
    if (!permissions.some((permission) => req.membership.permissions.has(permission))) {
      return next(ApiError.forbidden());
    }
    next();
  };
}
