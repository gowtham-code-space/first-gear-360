import { randomUUID } from 'node:crypto';
import { one, sql } from '../../db/repository.js';

export function findAuthUser(db, userId) {
  return one(db, sql`SELECT CAST(id AS CHAR) AS id, email, full_name AS name,
    is_active AS isActive, last_login_at AS lastLoginAt, created_at AS createdAt
    FROM users WHERE id = ${userId}`);
}

export async function findUserRoles(db, userId) {
  const rows = await db.$queryRaw(sql`SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ${userId} ORDER BY r.code`);
  return rows.map(({ code }) => code);
}

export function findUserByGoogleIdentity(db, subject) {
  return one(db, sql`SELECT user_id FROM oauth_identities WHERE provider = 'google' AND provider_subject = ${subject}`);
}

export function findGoogleAccountByEmail(db, email) {
  if (!email.endsWith('@gmail.com')) {
    return one(db, sql`SELECT id FROM users WHERE email = ${email}`);
  }
  const local = email.split('@', 1)[0].replaceAll('.', '');
  return one(db, sql`SELECT id FROM users WHERE SUBSTRING_INDEX(email, '@', -1) = 'gmail.com'
    AND REPLACE(SUBSTRING_INDEX(email, '@', 1), '.', '') = ${local}`);
}

export function findAuthAccountByEmail(db, email) {
  if (!email.endsWith('@gmail.com')) {
    return one(db, sql`SELECT id, email, full_name AS fullName, password_hash AS passwordHash, is_active AS isActive
      FROM users WHERE email = ${email}`);
  }
  const local = email.split('@', 1)[0].replaceAll('.', '');
  return one(db, sql`SELECT id, email, full_name AS fullName, password_hash AS passwordHash, is_active AS isActive
    FROM users WHERE SUBSTRING_INDEX(email, '@', -1) = 'gmail.com'
      AND REPLACE(SUBSTRING_INDEX(email, '@', 1), '.', '') = ${local}`);
}

export function updatePasswordAndName(db, userId, fullName, passwordHash) {
  return db.$executeRaw(sql`UPDATE users SET full_name = ${fullName}, password_hash = ${passwordHash},
    is_active = TRUE, last_login_at = UTC_TIMESTAMP(3) WHERE id = ${userId}`);
}

export async function isSessionFamilyActive(db, userId, familyId) {
  const row = await one(db, sql`SELECT id FROM refresh_sessions
    WHERE family_id = ${familyId} AND user_id = ${BigInt(userId)}
      AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) LIMIT 1`);
  return Boolean(row);
}

export function findLinkedGoogleIdentity(db, userId) {
  return one(db, sql`SELECT provider_subject FROM oauth_identities WHERE user_id = ${userId} AND provider = 'google'`);
}

export function linkGoogleIdentity(db, userId, subject) {
  return db.$executeRaw(sql`INSERT INTO oauth_identities (user_id, provider, provider_subject)
    VALUES (${userId}, 'google', ${subject})`);
}

export function updateLogin(db, userId, name) {
  return db.$executeRaw(sql`UPDATE users SET last_login_at = UTC_TIMESTAMP(3),
    full_name = COALESCE(${name}, full_name) WHERE id = ${userId}`);
}

export async function addSession(db, data) {
  const id = randomUUID();
  await db.$executeRaw(sql`INSERT INTO refresh_sessions
    (id, user_id, token_hash, family_id, user_agent, ip_address, expires_at)
    VALUES (${id}, ${data.userId}, ${data.tokenHash}, ${data.familyId},
      ${data.userAgent?.slice(0, 512) ?? null}, ${data.ipAddress?.slice(0, 64) ?? null}, ${data.expiresAt})`);
  return id;
}

export function findRefreshTokenByHash(db, tokenHash) {
  return one(db, sql`SELECT id, CAST(user_id AS CHAR) AS userId, family_id AS familyId, user_agent AS userAgent,
    ip_address AS ipAddress, expires_at AS expiresAt, revoked_at AS revokedAt
    FROM refresh_sessions WHERE token_hash = ${tokenHash}`);
}

export async function rotateRefreshToken(db, { oldTokenId, newTokenData }) {
  const claimed = await db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE id = ${oldTokenId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)`);
  if (!claimed) return false;
  const id = await addSession(db, newTokenData);
  await db.$executeRaw(sql`UPDATE refresh_sessions SET replaced_by_token_id = ${id} WHERE id = ${oldTokenId}`);
  return true;
}

export function revokeRefreshTokenByHash(db, hash) {
  return db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE token_hash = ${hash} AND revoked_at IS NULL`);
}

export function revokeTokenFamily(db, familyId) {
  return db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE family_id = ${familyId} AND revoked_at IS NULL`);
}

export function listActiveUserSessions(db, userId) {
  return db.$queryRaw(sql`SELECT id, user_agent AS userAgent, ip_address AS ipAddress,
    created_at AS createdAt, expires_at AS expiresAt FROM refresh_sessions
    WHERE user_id = ${userId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)
    ORDER BY created_at DESC`);
}

export function revokeSessionByIdForUser(db, id, userId) {
  return db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
    WHERE id = ${id} AND user_id = ${userId} AND revoked_at IS NULL`);
}
