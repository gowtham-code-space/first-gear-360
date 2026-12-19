const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '');
export const GOOGLE_OAUTH_URL = `${API_BASE_URL}/auth/google`;
export const REQUEST_TIMEOUT_MS = 15000;
