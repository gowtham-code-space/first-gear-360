import passport from 'passport';
import { OAuth2Client } from 'google-auth-library';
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

  const google = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
        passReqToCallback: true,
        skipUserProfile: true,
      },
      async (req, _accessToken, _refreshToken, params, _profile, done) => {
        let claims;
        try {
          const ticket = await google.verifyIdToken({ idToken: params?.id_token, audience: env.GOOGLE_CLIENT_ID });
          claims = ticket.getPayload();
        } catch {
          logger.warn({ portal: req.loginIntent?.portal }, 'Google identity token verification failed');
          return done(null, false);
        }
        try {
          const profile = {
            id: claims?.sub,
            displayName: claims?.name,
            emails: [{ value: claims?.email, verified: claims?.email_verified }],
            _json: { hd: claims?.hd },
          };
          const user = await authService.resolveGoogleUser(profile, req.loginIntent);
          return done(null, user);
        } catch (error) {
          if (error instanceof ApiError && error.statusCode === 403) {
            logger.warn({ portal: req.loginIntent?.portal, mode: req.loginIntent?.mode, reason: error.message },
              'School account rejected a verified Google sign-in');
            return done(null, false);
          }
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
