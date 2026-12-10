import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '@config/env';

/**
 * PAXI - Shared Axios instance (lib layer).
 *
 * All HTTP calls to the PAXI backend go through this client so that
 * base URL, timeouts, auth headers, and error handling stay consistent
 * across the app. Feature Services should import `apiClient` from here
 * rather than creating their own axios instances.
 */
export const apiClient = axios.create({
  baseURL: env.VITE_API_BASE_URL,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach auth/session tokens once the auth module
// exists. Left as an explicit extension point - no auth logic invented here.
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  return config;
});

// Response interceptor: normalize error shape for downstream Services.
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    return Promise.reject(error);
  },
);
