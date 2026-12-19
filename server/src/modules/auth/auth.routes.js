import { Router } from 'express';
import passport from 'passport';
import { env } from '../../config/env.js';
import { ensureGoogleOAuthEnabled } from '../../config/passport.js';
import { ROLES } from '../../constants/roles.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import { sessionParamsSchema } from './auth.schema.js';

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
    passport.authenticate('google', {
      scope: ['profile', 'email'],
      session: false,
      prompt: 'select_account',
    })
  );

  router.get(
    '/google/callback',
    limiter,
    ensureGoogleOAuthEnabled,
    passport.authenticate('google', {
      session: false,
      failureRedirect: `${env.CLIENT_URL}/login?error=oauth_failed`,
    }),
    asyncHandler(authController.googleCallback)
  );

  router.post('/refresh', limiter, asyncHandler(authController.refresh));
  router.post('/logout', asyncHandler(authController.logout));

  router.get('/me', authenticate, asyncHandler(authController.getMe));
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
