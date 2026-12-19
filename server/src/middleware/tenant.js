import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { sql } from '../db/repository.js';
import { ApiError } from '../utils/ApiError.js';

export async function loadMembership(req, _res, next) {
  if (!env.DB_ENABLED) throw new ApiError(503, 'Database features are disabled');
  if (![req.user?.id, req.user?.tenantId].every((id) => typeof id === 'string' && /^[1-9]\d*$/.test(id))) {
    throw ApiError.unauthorized('Sign in again to select a school');
  }

  const userId = BigInt(req.user.id);
  const tenantId = BigInt(req.user.tenantId);
  const rows = await prisma.$queryRaw(sql`SELECT u.id, t.timezone, r.code AS role, p.code AS permission
    FROM users u JOIN tenants t ON t.id = u.tenant_id AND t.is_active = TRUE
    LEFT JOIN user_roles ur ON ur.tenant_id = u.tenant_id AND ur.user_id = u.id
    LEFT JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id
    LEFT JOIN role_permissions rp ON rp.tenant_id = r.tenant_id AND rp.role_id = r.id
    LEFT JOIN permissions p ON p.tenant_id = rp.tenant_id AND p.id = rp.permission_id
    WHERE u.tenant_id = ${tenantId} AND u.id = ${userId} AND u.is_active = TRUE`);
  if (!rows.length || !rows.some((row) => row.role)) throw ApiError.forbidden('School membership is inactive');

  req.membership = {
    tenantId, userId, timezone: rows[0].timezone,
    roles: new Set(rows.map((row) => row.role).filter(Boolean)),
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
