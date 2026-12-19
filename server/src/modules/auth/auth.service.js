import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  hashToken,
  parseDurationToMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt.js';
import { authRepository } from './auth.repository.js';

export function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

function getRefreshExpiryDate() {
  return new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));
}

export const authService = {
  async resolveGoogleUser(profile) {
    const email = profile?.emails?.[0]?.value;
    if (!email) {
      throw ApiError.badRequest('Google account did not return an email address');
    }

    const user = await authRepository.upsertGoogleUser({
      googleId: profile.id,
      email,
      name: profile.displayName,
      avatarUrl: profile?.photos?.[0]?.value,
    });

    if (!user.isActive) {
      throw ApiError.forbidden('User account is disabled');
    }

    return user;
  },

  async issueSessionTokens(user, metadata = {}) {
    if (!user.isActive) {
      throw ApiError.forbidden('User account is disabled');
    }

    const familyId = crypto.randomUUID();
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken({ userId: user.id, familyId });

    await authRepository.createRefreshToken({
      tokenHash: hashToken(refreshToken),
      familyId,
      userId: user.id,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      expiresAt: getRefreshExpiryDate(),
    });

    return {
      accessToken,
      refreshToken,
      user: sanitizeUser(user),
    };
  },

  async refreshSession(rawRefreshToken, metadata = {}) {
    if (!rawRefreshToken) {
      throw ApiError.unauthorized('Refresh token missing');
    }

    let payload;
    try {
      payload = verifyRefreshToken(rawRefreshToken);
    } catch (_error) {
      throw ApiError.unauthorized('Refresh token is invalid or expired');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const storedToken = await authRepository.findRefreshTokenByHash(tokenHash);

    if (!storedToken) {
      throw ApiError.unauthorized('Refresh session was not found');
    }

    // Reuse detection: if an already-rotated or revoked token is presented, revoke the entire family
    if (storedToken.revokedAt !== null) {
      await authRepository.revokeTokenFamily(storedToken.familyId);
      logger.warn(
        { userId: storedToken.userId, familyId: storedToken.familyId },
        'Refresh token reuse detected; revoked entire token family'
      );
      throw ApiError.unauthorized('Refresh token reuse detected; please sign in again');
    }

    if (storedToken.expiresAt <= new Date()) {
      await authRepository.revokeRefreshTokenByHash(tokenHash);
      throw ApiError.unauthorized('Refresh token expired');
    }

    if (!storedToken.user || !storedToken.user.isActive) {
      await authRepository.revokeTokenFamily(storedToken.familyId);
      throw ApiError.forbidden('User account is disabled');
    }

    const newAccessToken = signAccessToken(storedToken.user);
    const newRefreshToken = signRefreshToken({
      userId: storedToken.userId,
      familyId: payload.familyId || storedToken.familyId,
    });

    await authRepository.rotateRefreshToken({
      oldTokenId: storedToken.id,
      newTokenData: {
        tokenHash: hashToken(newRefreshToken),
        familyId: storedToken.familyId,
        userId: storedToken.userId,
        userAgent: metadata.userAgent ?? storedToken.userAgent,
        ipAddress: metadata.ipAddress ?? storedToken.ipAddress,
        expiresAt: getRefreshExpiryDate(),
      },
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: sanitizeUser(storedToken.user),
    };
  },

  async logout(rawRefreshToken) {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      const storedToken = await authRepository.findRefreshTokenByHash(tokenHash);
      if (storedToken) {
        await authRepository.revokeTokenFamily(storedToken.familyId);
      }
    }
  },

  async getCurrentUser(userId) {
    const found = await authRepository.findUserById(userId);
    if (!found || !found.isActive) {
      throw ApiError.unauthorized('User not found or inactive');
    }
    return sanitizeUser(found);
  },

  listSessions(userId) {
    return authRepository.listActiveUserSessions(userId);
  },

  async revokeSession(sessionId, userId) {
    const result = await authRepository.revokeSessionByIdForUser(sessionId, userId);
    if (result.count === 0) {
      throw ApiError.notFound('Active session not found');
    }
  },
};
