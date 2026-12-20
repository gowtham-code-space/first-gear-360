import { Router } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import passport from 'passport';
import { env } from '../../config/env.js';
import { ensureGoogleOAuthEnabled } from '../../config/passport.js';
import { ROLES } from '../../constants/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimiter.js';
import { loadMembership } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import { loginIntentSchema, loginSchema, sessionParamsSchema, signupSchema } from './auth.validation.js';

const stateCookie = 'google_oauth_state';
const stateOptions = {
  path: '/api/v1/auth/google/callback',
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
};

function googleFailure(res, reason, portal) {
  const destination = new URL('/login', env.CLIENT_URL);
  destination.searchParams.set('error', reason);
  if (portal) destination.searchParams.set('portal', portal);
  return res.redirect(302, destination.toString());
}

export function createAuthRouter({ authLimiter } = {}) {
  const router = Router();

  const limiter =
    authLimiter ||
    createRateLimiter({
      max: env.AUTH_RATE_LIMIT_MAX,
      message: 'Too many authentication requests, please try again later',
    });

  router.get(
    '/google',
    limiter,
    ensureGoogleOAuthEnabled,
    validate({ query: loginIntentSchema }),
    (req, res, next) => {
      const state = randomBytes(32).toString('base64url');
      const intent = req.validated.query;
      res.cookie(stateCookie, { state, intent }, { ...stateOptions, maxAge: 10 * 60 * 1000 });
      passport.authenticate('google', {
        scope: ['openid', 'profile', 'email'], session: false, prompt: 'select_account', state,
      })(req, res, next);
    }
  );

  router.get(
    '/google/callback',
    limiter,
    ensureGoogleOAuthEnabled,
    (req, res, next) => {
      const sent = req.query.state;
      const saved = req.cookies[stateCookie];
      const stored = saved?.state;
      const intent = loginIntentSchema.safeParse(saved?.intent);
      res.clearCookie(stateCookie, stateOptions);
      if (typeof sent !== 'string' || typeof stored !== 'string'
          || !/^[A-Za-z0-9_-]{43}$/.test(sent) || !/^[A-Za-z0-9_-]{43}$/.test(stored)
          || !intent.success || !timingSafeEqual(Buffer.from(sent), Buffer.from(stored))) {
        return googleFailure(res, 'oauth_state', intent.success ? intent.data.portal : undefined);
      }
      req.loginIntent = intent.data;
      if (req.query.error === 'access_denied') return googleFailure(res, 'oauth_cancelled', intent.data.portal);
      next();
    },
    (req, res, next) => passport.authenticate('google', { session: false }, (error, user) => {
      if (error) return next(error);
      if (!user) return googleFailure(res, 'oauth_failed', req.loginIntent.portal);
      req.user = user;
      next();
    })(req, res, next),
    asyncHandler(authController.googleCallback)
  );

  router.post('/signup', limiter, validate({ body: signupSchema }), asyncHandler(authController.signup));
  router.post('/login', limiter, validate({ body: loginSchema }), asyncHandler(authController.login));
  router.post('/refresh', limiter, asyncHandler(authController.refresh));
  router.post('/logout', asyncHandler(authController.logout));

  router.get('/me', authenticate, asyncHandler(authController.getMe));
  router.get('/membership', authenticate, loadMembership, authController.getMembership);
  router.get('/sessions', authenticate, asyncHandler(authController.listSessions));
  router.delete(
    '/sessions/:sessionId',
    authenticate,
    validate({ params: sessionParamsSchema }),
    asyncHandler(authController.revokeSession)
  );

  router.get(
    '/admin/ping',
    authenticate,
    authorize(ROLES.ADMIN),
    asyncHandler(authController.adminPing)
  );

  return router;
}
