import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { env, isGoogleOAuthConfigured } from './env.js';
import { logger } from './logger.js';
import { authService } from '../feature/auth/auth.service.js';
import { ApiError } from '../utils/ApiError.js';

export function configurePassport() {
  if (!isGoogleOAuthConfigured()) {
    logger.warn('Google OAuth credentials are not configured; Google login routes will return 503');
    return passport;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
        passReqToCallback: true,
      },
      async (req, _accessToken, _refreshToken, profile, done) => {
        try {
          const user = await authService.resolveGoogleUser(profile, req.loginIntent);
          return done(null, user);
        } catch (error) {
          if (error instanceof ApiError && error.statusCode === 403) return done(null, false);
          return done(error, null);
        }
      }
    )
  );

  return passport;
}

export function ensureGoogleOAuthEnabled(_req, _res, next) {
  if (!isGoogleOAuthConfigured()) {
    return next(
      new ApiError(503, 'Google OAuth is not configured on this server')
    );
  }
  return next();
}
