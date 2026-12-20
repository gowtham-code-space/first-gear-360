import axios from 'axios';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config.js';

let inMemoryAccessToken = null;
let refreshPromise = null;
const credentialEndpoints = new Set(['/auth/login', '/auth/signup', '/auth/refresh', '/auth/logout']);
let authHandlers = {
  onTokenRefreshed: null,
  onAuthFailure: null,
};

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function registerAuthHandlers(handlers = {}) {
  authHandlers = { ...authHandlers, ...handlers };
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Single-flight refresh helper so concurrent 401 responses or StrictMode mounts
 * issue only one /auth/refresh request at a time.
 */
export function refreshAccessTokenSingleFlight() {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(
        `${API_BASE_URL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          timeout: REQUEST_TIMEOUT_MS,
          headers: { 'Content-Type': 'application/json' },
        }
      )
      .then((response) => {
        const payload = response.data?.data;
        const nextToken = payload?.accessToken || null;
        setAccessToken(nextToken);
        authHandlers.onTokenRefreshed?.(payload);
        return payload;
      })
      .catch((error) => {
        if ([401, 403].includes(error.response?.status)) {
          setAccessToken(null);
          authHandlers.onAuthFailure?.(error);
        }
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !['/auth/login', '/auth/signup', '/auth/refresh'].includes(config.url?.split('?')[0])) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const endpoint = originalRequest?.url?.split('?')[0];
    const usedToken = originalRequest?.headers?.get('Authorization');
    if (status === 401 && usedToken && originalRequest && !originalRequest._retry && !credentialEndpoints.has(endpoint)) {
      originalRequest._retry = true;
      if (inMemoryAccessToken && usedToken !== `Bearer ${inMemoryAccessToken}`) {
        return apiClient(originalRequest);
      }
      try {
        const payload = await refreshAccessTokenSingleFlight();
        if (payload?.accessToken) {
          originalRequest.headers.Authorization = `Bearer ${payload.accessToken}`;
          return apiClient(originalRequest);
        }
      } catch {
        // Preserve the error from the original protected endpoint.
      }
    }

    return Promise.reject(error);
  }
);
