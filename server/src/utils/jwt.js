import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AUTH_CONSTANTS } from '../constants/auth.js';

const UNIT_TO_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/**
 * Parse compact duration strings (e.g. "15m", "7d") into milliseconds.
 */
export function parseDurationToMs(duration, fallbackMs = 7 * 24 * 60 * 60 * 1000) {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return duration * 1000;
  }
  const match = String(duration).trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    return fallbackMs;
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  return value * UNIT_TO_MS[unit];
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function signAccessToken(user, familyId = null) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    type: AUTH_CONSTANTS.ACCESS_TOKEN_TYPE,
  };
  if (familyId) {
    payload.familyId = familyId;
  }
  return jwt.sign(
    payload,
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      issuer: env.APP_NAME,
    }
  );
}

export function signRefreshToken({ userId, familyId, jti = crypto.randomUUID() }) {
  return jwt.sign(
    {
      sub: userId,
      familyId,
      jti,
      type: AUTH_CONSTANTS.REFRESH_TOKEN_TYPE,
    },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN,
      issuer: env.APP_NAME,
    }
  );
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: env.APP_NAME,
  });
  if (payload.type !== AUTH_CONSTANTS.ACCESS_TOKEN_TYPE) {
    throw new jwt.JsonWebTokenError('Invalid access token type');
  }
  return payload;
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, {
    issuer: env.APP_NAME,
  });
  if (payload.type !== AUTH_CONSTANTS.REFRESH_TOKEN_TYPE) {
    throw new jwt.JsonWebTokenError('Invalid refresh token type');
  }
  return payload;
}
