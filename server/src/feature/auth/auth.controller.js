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
      userId: membership.userId,
      timezone: membership.timezone,
      roles: [...membership.roles].sort(),
      permissions: [...membership.permissions].sort(),
    } });
  },

  async signup(req, res) {
    const user = await authService.signupWithPassword(req.validated.body);
    const { accessToken, refreshToken } = await authService.issueSessionTokens(
      user,
      extractRequestMetadata(req)
    );
    const cookieMaxAge = parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN);
    res.cookie(env.COOKIE_NAME, refreshToken, getRefreshCookieOptions(env, cookieMaxAge));

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Account created successfully',
      data: { accessToken, user },
    });
  },

  async login(req, res) {
    const user = await authService.loginWithPassword(req.validated.body);
    const { accessToken, refreshToken } = await authService.issueSessionTokens(
      user,
      extractRequestMetadata(req)
    );
    const cookieMaxAge = parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN);
    res.cookie(env.COOKIE_NAME, refreshToken, getRefreshCookieOptions(env, cookieMaxAge));

    return sendSuccess(res, {
      message: 'Signed in successfully',
      data: { accessToken, user },
    });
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
      if ([401, 403].includes(error.statusCode)) {
        res.clearCookie(env.COOKIE_NAME, getRefreshCookieOptions(env));
      }
      throw error;
    }
  },

  async logout(req, res) {
    const rawRefreshToken = req.cookies?.[env.COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const rawAccessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    await authService.logout(rawRefreshToken, rawAccessToken);
    res.clearCookie(env.COOKIE_NAME, getRefreshCookieOptions(env));

    return sendSuccess(res, {
      message: 'Logged out successfully',
      data: {},
    });
  },

  async getMe(req, res) {
    const user = await authService.getCurrentUser(req.user.id, req.user.familyId);
    return sendSuccess(res, {
      message: 'Current user fetched',
      data: { user },
    });
  },

  async listSessions(req, res) {
    const sessions = await authService.listSessions(req.user.id);
    return sendSuccess(res, {
      message: 'Active sessions fetched',
      data: { sessions },
    });
  },

  async revokeSession(req, res) {
    const { sessionId } = req.validated.params;
    await authService.revokeSession(sessionId, req.user.id);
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
