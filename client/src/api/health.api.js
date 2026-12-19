import axios from 'axios';
import { API_ORIGIN, REQUEST_TIMEOUT_MS } from './config.js';

export const healthApi = {
  async getLiveness() {
    const response = await axios.get(`${API_ORIGIN}/api/health`, {
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.data?.data;
  },

  async getReadiness() {
    const response = await axios.get(`${API_ORIGIN}/api/health/ready`, {
      timeout: REQUEST_TIMEOUT_MS,
      validateStatus: (status) => status === 200 || status === 503,
    });
    return {
      httpStatus: response.status,
      ...response.data,
    };
  },
};
