const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL;
const rawBaseUrl = configuredBaseUrl || '/api/v1';

export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '');
const oauthBaseUrl = import.meta.env.VITE_GOOGLE_OAUTH_BASE_URL ||
  (configuredBaseUrl?.startsWith('http') ? API_BASE_URL : import.meta.env.DEV ? 'http://localhost:5000/api/v1' : API_BASE_URL);
export const GOOGLE_OAUTH_URL = `${oauthBaseUrl.replace(/\/+$/, '')}/auth/google`;
export const REQUEST_TIMEOUT_MS = 15000;
