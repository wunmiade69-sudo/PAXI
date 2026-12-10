import { loadPublicEnv } from './publicEnv';

/**
 * PAXI - Public browser environment configuration.
 *
 * Explicit browser-safe values are required. Missing/malformed configuration
 * never falls back to production. Server credentials remain function secrets.
 */
export const env = loadPublicEnv(import.meta.env, { isDevServer: import.meta.env.DEV });

export const isProduction = env.VITE_APP_ENV === 'production';
export const isDevelopment = env.VITE_APP_ENV === 'development';
