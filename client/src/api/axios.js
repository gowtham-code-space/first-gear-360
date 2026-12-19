import axios from 'axios';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config.js';

let inMemoryAccessToken = null;
let refreshPromise = null;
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
        setAccessToken(null);
        authHandlers.onAuthFailure?.(error);
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || '';

    const isAuthBypassEndpoint =
      requestUrl.includes('/auth/refresh') || requestUrl.includes('/auth/logout');

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthBypassEndpoint) {
      originalRequest._retry = true;
      try {
        const payload = await refreshAccessTokenSingleFlight();
        if (payload?.accessToken) {
          originalRequest.headers.Authorization = `Bearer ${payload.accessToken}`;
          return apiClient(originalRequest);
        }
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
