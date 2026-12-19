import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { one, sql, transaction } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';

const userFields = sql`CAST(u.id AS CHAR) AS id, CAST(u.tenant_id AS CHAR) AS tenantId,
  u.email, u.full_name AS name, u.is_active AS isActive, u.last_login_at AS lastLoginAt, u.created_at AS createdAt,
  IF(EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id
  WHERE ur.tenant_id = u.tenant_id AND ur.user_id = u.id AND r.code = 'owner'), 'ADMIN', 'USER') AS role`;

async function addSession(db, data) {
  const id = randomUUID();
  await db.$executeRaw(sql`INSERT INTO refresh_sessions
    (id, tenant_id, user_id, token_hash, family_id, user_agent, ip_address, expires_at)
    VALUES (${id}, ${data.tenantId}, ${data.userId}, ${data.tokenHash}, ${data.familyId},
      ${data.userAgent?.slice(0, 512) ?? null}, ${data.ipAddress?.slice(0, 64) ?? null}, ${data.expiresAt})`);
  return id;
}

export const authRepository = {
  findUserById(id, tenantId) {
    if (!tenantId) return undefined;
    return one(prisma, sql`SELECT ${userFields} FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.id = ${id} AND u.tenant_id = ${tenantId} AND t.is_active = TRUE`);
  },

  upsertGoogleUser({ googleId, email }) {
    return transaction(async (db) => {
      const tenant = await one(db, sql`SELECT id FROM tenants WHERE slug = ${env.GOOGLE_TENANT_SLUG} AND is_active = TRUE`);
      if (!tenant) throw ApiError.forbidden('School membership is unavailable');
      const identity = await one(db, sql`SELECT user_id FROM oauth_identities WHERE tenant_id = ${tenant.id}
        AND provider = 'google' AND provider_subject = ${googleId}`);
      const match = identity ? sql`id = ${identity.user_id}` : sql`email = ${email.toLowerCase()}`;
      const account = await one(db, sql`SELECT id FROM users WHERE tenant_id = ${tenant.id} AND ${match}
        AND is_active = TRUE AND EXISTS (
          SELECT 1 FROM user_roles WHERE tenant_id = users.tenant_id AND user_id = users.id
        ) FOR UPDATE`);
      if (!account) throw ApiError.forbidden('Sign-in requires an active school membership');
      if (!identity) {
        const linked = await one(db, sql`SELECT provider_subject FROM oauth_identities WHERE tenant_id = ${tenant.id}
          AND user_id = ${account.id} AND provider = 'google' FOR UPDATE`);
        if (linked && linked.provider_subject !== googleId) throw ApiError.forbidden('School membership is already linked');
        if (!linked) await db.$executeRaw(sql`INSERT INTO oauth_identities
          (tenant_id, user_id, provider, provider_subject) VALUES (${tenant.id}, ${account.id}, 'google', ${googleId})`);
      }
      await db.$executeRaw(sql`UPDATE users SET last_login_at = UTC_TIMESTAMP(3) WHERE tenant_id = ${tenant.id} AND id = ${account.id}`);
      return one(db, sql`SELECT ${userFields} FROM users u WHERE u.tenant_id = ${tenant.id} AND u.id = ${account.id}`);
    });
  },

  createRefreshToken: (data) => addSession(prisma, data),

  async findRefreshTokenByHash(tokenHash) {
    const token = await one(prisma, sql`SELECT id, CAST(tenant_id AS CHAR) AS tenantId,
      CAST(user_id AS CHAR) AS userId, family_id AS familyId, user_agent AS userAgent,
      ip_address AS ipAddress, expires_at AS expiresAt, revoked_at AS revokedAt
      FROM refresh_sessions WHERE token_hash = ${tokenHash}`);
    return token && { ...token, user: await this.findUserById(token.userId, token.tenantId) };
  },

  rotateRefreshToken({ oldTokenId, newTokenData }) {
    return transaction(async (db) => {
      const claimed = await db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
        WHERE id = ${oldTokenId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)`);
      if (!claimed) return false;
      const id = await addSession(db, newTokenData);
      await db.$executeRaw(sql`UPDATE refresh_sessions SET replaced_by_token_id = ${id} WHERE id = ${oldTokenId}`);
      return true;
    });
  },

  revokeRefreshTokenByHash: (hash) => prisma.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE token_hash = ${hash} AND revoked_at IS NULL`),

  revokeTokenFamily: (familyId) => prisma.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE family_id = ${familyId} AND revoked_at IS NULL`),

  listActiveUserSessions: (userId, tenantId) => prisma.$queryRaw(sql`SELECT id, user_agent AS userAgent,
    ip_address AS ipAddress, created_at AS createdAt, expires_at AS expiresAt FROM refresh_sessions
    WHERE tenant_id = ${tenantId} AND user_id = ${userId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)
    ORDER BY created_at DESC`),

  revokeSessionByIdForUser: (id, userId, tenantId) => prisma.$executeRaw(sql`UPDATE refresh_sessions
    SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ${id} AND tenant_id = ${tenantId} AND user_id = ${userId} AND revoked_at IS NULL`),
};
