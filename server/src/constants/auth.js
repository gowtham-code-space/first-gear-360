export const AUTH_CONSTANTS = Object.freeze({
  ACCESS_TOKEN_TYPE: 'access',
  REFRESH_TOKEN_TYPE: 'refresh',
});

/**
 * Build consistent cookie options for the HttpOnly refresh token cookie.
 * Secure flag is enabled automatically in production.
 */
export function getRefreshCookieOptions(env, maxAgeMs) {
  const options = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/v1/auth',
  };

  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }

  if (typeof maxAgeMs === 'number') {
    options.maxAge = maxAgeMs;
  }

  return options;
}
