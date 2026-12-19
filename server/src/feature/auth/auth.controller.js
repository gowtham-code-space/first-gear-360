import { env } from '../../config/env.js';
import { getRefreshCookieOptions } from '../../constants/auth.js';
import { parseDurationToMs } from '../../utils/jwt.js';
import { sendSuccess } from '../../utils/response.js';
import { authService } from './auth.service.js';

function extractRequestMetadata(req) {
  return {
    userAgent: req.get('user-agent') || null,
    ipAddress: req.ip || null,
  };
}

export const authController = {
  getMembership(req, res) {
    const membership = req.membership;
    return sendSuccess(res, { data: {
      tenantId: membership.tenantId,
      userId: membership.userId,
      timezone: membership.timezone,
      roles: [...membership.roles].sort(),
      permissions: [...membership.permissions].sort(),
    } });
  },

  async googleCallback(req, res) {
    const { refreshToken } = await authService.issueSessionTokens(
      req.user,
      extractRequestMetadata(req)
    );

    const cookieMaxAge = parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN);
    res.cookie(env.COOKIE_NAME, refreshToken, getRefreshCookieOptions(env, cookieMaxAge));

    const redirectUrl = new URL('/auth/callback', env.CLIENT_URL);
    return res.redirect(302, redirectUrl.toString());
  },

  async refresh(req, res) {
    const rawRefreshToken = req.cookies?.[env.COOKIE_NAME];

    try {
      const { accessToken, refreshToken, user } = await authService.refreshSession(
        rawRefreshToken,
        extractRequestMetadata(req)
      );

      const cookieMaxAge = parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN);
      res.cookie(env.COOKIE_NAME, refreshToken, getRefreshCookieOptions(env, cookieMaxAge));

      return sendSuccess(res, {
        message: 'Session refreshed',
        data: { accessToken, user },
      });
    } catch (error) {
      if (error.statusCode !== 409) res.clearCookie(env.COOKIE_NAME, getRefreshCookieOptions(env));
      throw error;
    }
  },

  async logout(req, res) {
    const rawRefreshToken = req.cookies?.[env.COOKIE_NAME];
    await authService.logout(rawRefreshToken, req.user?.id);
    res.clearCookie(env.COOKIE_NAME, getRefreshCookieOptions(env));

    return sendSuccess(res, {
      message: 'Logged out successfully',
      data: {},
    });
  },

  async getMe(req, res) {
    const user = await authService.getCurrentUser(req.user.id, req.user.tenantId);
    return sendSuccess(res, {
      message: 'Current user fetched',
      data: { user },
    });
  },

  async listSessions(req, res) {
    const sessions = await authService.listSessions(req.user.id, req.user.tenantId);
    return sendSuccess(res, {
      message: 'Active sessions fetched',
      data: { sessions },
    });
  },

  async revokeSession(req, res) {
    const { sessionId } = req.validated.params;
    await authService.revokeSession(sessionId, req.user.id, req.user.tenantId);
    return sendSuccess(res, {
      message: 'Session revoked',
      data: {},
    });
  },

  async adminPing(req, res) {
    return sendSuccess(res, {
      message: 'Admin RBAC access verified',
      data: { user: req.user },
    });
  },
};
