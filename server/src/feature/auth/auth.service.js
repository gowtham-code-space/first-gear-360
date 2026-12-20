import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import { insert, one, sql, transaction } from '../../db/repository.js';
import { lockSchool } from '../../shared/school/school.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { hashToken, parseDurationToMs, signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../../utils/jwt.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import * as model from './auth.model.js';

const otherRoles = new Set(['fleet_manager', 'accountant', 'instructor', 'receptionist']);

export function allowsPortal(roles, portal) {
  if (portal === 'other') return roles.some((role) => otherRoles.has(role));
  return (portal === 'learner' || portal === 'owner') && roles.includes(portal);
}

async function getUser(db, userId) {
  const user = await model.findAuthUser(db, userId);
  if (!user?.isActive) return null;
  const roles = await model.findUserRoles(db, userId);
  if (!roles.length) return null;
  return { ...user, roles, role: roles.includes('owner') ? 'ADMIN' : 'USER' };
}

function refreshExpiry() {
  return new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));
}

async function registerAccount(db, email, name, roleCode, passwordHash = null) {
  const role = await one(db, sql`SELECT id FROM roles WHERE code = ${roleCode}`);
  if (!role) throw new ApiError(503, 'Account registration is unavailable');
  const userId = await insert(db, 'users', {
    full_name: name,
    email,
    ...(passwordHash ? { password_hash: passwordHash } : {}),
    is_active: true,
  });
  await insert(db, 'user_roles', { user_id: userId, role_id: role.id });
  return userId;
}

async function ensureLearnerProfile(db, userId, name, email) {
  const existing = await one(db, sql`SELECT id FROM learners WHERE user_id = ${userId}`);
  if (!existing) {
    await insert(db, 'learners', {
      user_id: userId,
      learner_code: `LRN-${randomUUID()}`,
      full_name: name,
      email,
      eligibility_status: 'pending',
    });
  }
}

export async function resolveGoogleAccount(db, profile, intent) {
  const email = profile?.emails?.[0]?.value?.trim().toLowerCase();
  if (!email || !profile?.id || (profile.emails[0].verified ?? profile._json?.email_verified) !== true) {
    throw ApiError.forbidden('Google account requires a verified email address');
  }
  const name = profile.displayName?.trim().slice(0, 150) || email.split('@', 1)[0].slice(0, 150);
  const domain = email.split('@').at(-1);
  const authoritativeEmail = domain === 'gmail.com' || Boolean(profile._json?.hd);
  await lockSchool(db);
  const identity = await model.findUserByGoogleIdentity(db, profile.id);
  const account = await model.findGoogleAccountByEmail(db, email);
  if (identity && identity.user_id !== account?.id) {
    throw ApiError.forbidden('Google account email does not match the school account');
  }
  let userId = identity?.user_id ?? account?.id;
  if (!userId && intent.portal === 'learner' && intent.mode === 'signup') {
    userId = await registerAccount(db, email, name, 'learner');
  }
  if (!userId && intent.portal === 'owner' && intent.mode === 'signup') {
    const existingOwner = await one(db, sql`SELECT ur.user_id FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id WHERE r.code = 'owner' LIMIT 1`);
    if (existingOwner) throw ApiError.forbidden('An Owner account already exists');
    userId = await registerAccount(db, email, name, 'owner');
  }
  const user = userId && await getUser(db, userId);
  if (!user || (intent.portal && !allowsPortal(user.roles, intent.portal))) {
    throw ApiError.forbidden('Account is unavailable for this login option');
  }

  if (!identity) {
    if (account && !authoritativeEmail) {
      throw ApiError.forbidden('Google must verify the school email domain before linking an existing account');
    }
    const linked = await model.findLinkedGoogleIdentity(db, userId);
    if (linked) throw ApiError.forbidden('Account is already linked');
    if (Number(account?.passwordConfigured)) {
      throw ApiError.forbidden('Sign in with the password already configured for this account');
    }
    await model.linkGoogleIdentity(db, userId, profile.id);
  }
  if (user.roles.includes('learner') && !identity) {
    await ensureLearnerProfile(db, userId, name, user.email);
  }
  await model.updateLogin(db, userId, identity ? null : name);
  return getUser(db, userId);
}

export async function signupAccount(db, { fullName, email, password, portal }) {
  if (portal !== 'learner') {
    throw ApiError.forbidden('Use Sign up with Google on the Owner tab to set up the first Owner.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim().slice(0, 150);
  const passwordHash = await hashPassword(password);

  await lockSchool(db);
  const existing = await model.findAuthAccountByEmail(db, normalizedEmail);
  if (existing) {
    throw ApiError.conflict('An account with this email already exists. Sign in with your password or Google.');
  }
  const userId = await registerAccount(db, normalizedEmail, cleanName, 'learner', passwordHash);
  const user = await getUser(db, userId);
  if (!user) throw ApiError.forbidden('Account is unavailable');
  await ensureLearnerProfile(db, userId, cleanName, user.email);
  return user;
}

export async function loginAccount(db, { email, password, portal }) {
  const normalizedEmail = email.trim().toLowerCase();
  const account = await model.findAuthAccountByEmail(db, normalizedEmail);
  if (!account || !account.isActive) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (!account.passwordHash) {
    throw ApiError.unauthorized('Password sign-in is not set for this account. Sign in with Google.');
  }
  const matches = await verifyPassword(password, account.passwordHash);
  if (!matches) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  const user = await getUser(db, account.id);
  if (!user) {
    throw ApiError.forbidden('Account is inactive or has no assigned role');
  }
  if (portal && !allowsPortal(user.roles, portal)) {
    throw ApiError.forbidden('Account does not match the selected login option');
  }
  await model.updateLogin(db, account.id, null);
  return getUser(db, account.id);
}

export const authService = {
  resolveGoogleUser(profile, intent) {
    return transaction((db) => resolveGoogleAccount(db, profile, intent));
  },

  signupWithPassword(payload) {
    return transaction((db) => signupAccount(db, payload));
  },

  loginWithPassword(payload) {
    return loginAccount(prisma, payload);
  },

  async issueSessionTokens(user, metadata = {}) {
    const familyId = randomUUID();
    const accessToken = signAccessToken(user, familyId);
    const refreshToken = signRefreshToken({ userId: user.id, familyId });
    await model.addSession(prisma, { ...metadata, tokenHash: hashToken(refreshToken), familyId,
      userId: user.id, expiresAt: refreshExpiry() });
    return { accessToken, refreshToken, user };
  },

  async refreshSession(rawRefreshToken, metadata = {}) {
    if (!rawRefreshToken) throw ApiError.unauthorized('Refresh token missing');
    let payload;
    try {
      payload = verifyRefreshToken(rawRefreshToken);
    } catch {
      throw ApiError.unauthorized('Refresh token is invalid or expired');
    }
    const tokenHash = hashToken(rawRefreshToken);
    const stored = await model.findRefreshTokenByHash(prisma, tokenHash);
    if (!stored || payload.sub !== stored.userId || payload.familyId !== stored.familyId) {
      throw ApiError.unauthorized('Refresh session does not match the token');
    }
    if (stored.revokedAt !== null) {
      await model.revokeTokenFamily(prisma, stored.familyId);
      logger.warn({ userId: stored.userId }, 'Refresh token reuse detected');
      throw ApiError.unauthorized('Refresh token reuse detected; please sign in again');
    }
    if (stored.expiresAt <= new Date()) {
      await model.revokeRefreshTokenByHash(prisma, tokenHash);
      throw ApiError.unauthorized('Refresh token expired');
    }
    const user = await getUser(prisma, stored.userId);
    if (!user) {
      await model.revokeTokenFamily(prisma, stored.familyId);
      throw ApiError.forbidden('User account is disabled');
    }
    const refreshToken = signRefreshToken({ userId: user.id, familyId: stored.familyId });
    const rotated = await transaction((db) => model.rotateRefreshToken(db, {
      oldTokenId: stored.id,
      newTokenData: {
        tokenHash: hashToken(refreshToken), familyId: stored.familyId, userId: user.id,
        userAgent: metadata.userAgent ?? stored.userAgent, ipAddress: metadata.ipAddress ?? stored.ipAddress,
        expiresAt: refreshExpiry(),
      },
    }));
    if (!rotated) throw ApiError.conflict('Refresh token was already rotated');
    return { accessToken: signAccessToken(user, stored.familyId), refreshToken, user };
  },

  async logout(rawRefreshToken, rawAccessToken = null) {
    const families = new Set();
    if (rawRefreshToken) {
      const stored = await model.findRefreshTokenByHash(prisma, hashToken(rawRefreshToken));
      if (stored?.familyId) families.add(stored.familyId);
    }
    if (rawAccessToken) {
      try {
        const payload = verifyAccessToken(rawAccessToken);
        if (payload?.familyId) families.add(payload.familyId);
      } catch {
        // Ignore expired or invalid access tokens during logout
      }
    }
    await Promise.all([...families].map((familyId) => model.revokeTokenFamily(prisma, familyId)));
  },

  async getCurrentUser(userId, familyId = null) {
    if (familyId) {
      const active = await model.isSessionFamilyActive(prisma, userId, familyId);
      if (!active) throw ApiError.unauthorized('Session has been revoked; please sign in again');
    }
    const user = await getUser(prisma, userId);
    if (!user) throw ApiError.unauthorized('User not found or inactive');
    return user;
  },

  listSessions(userId) {
    return model.listActiveUserSessions(prisma, userId);
  },

  async revokeSession(sessionId, userId) {
    const count = await model.revokeSessionByIdForUser(prisma, sessionId, userId);
    if (!count) throw ApiError.notFound('Active session not found');
  },
};
