import { apiClient, refreshAccessTokenSingleFlight } from './axios.js';

export const authApi = {
  async loginWithPassword(credentials) {
    const response = await apiClient.post('/auth/login', credentials);
    return response.data?.data;
  },

  async signupWithPassword(payload) {
    const response = await apiClient.post('/auth/signup', payload);
    return response.data?.data;
  },

  refreshSession() {
    return refreshAccessTokenSingleFlight();
  },

  async logoutSession() {
    const response = await apiClient.post('/auth/logout');
    return response.data;
  },

  async getMe() {
    const response = await apiClient.get('/auth/me');
    return response.data?.data?.user;
  },

  async listSessions() {
    const response = await apiClient.get('/auth/sessions');
    return response.data?.data?.sessions || [];
  },

  async revokeSession(sessionId) {
    const response = await apiClient.delete(`/auth/sessions/${encodeURIComponent(sessionId)}`);
    return response.data;
  },
};
