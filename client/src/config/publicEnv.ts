export type AppEnvironment = 'development' | 'staging' | 'production';

export interface PublicEnv {
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
  VITE_API_BASE_URL: string;
  VITE_TELEGRAM_BOT_USERNAME: string;
  VITE_APP_ENV: AppEnvironment;
}

// A target guard, not a credential. Additional/custom production domains must
// be classified by the owner before configuring any non-production build.
const KNOWN_PRODUCTION_HOST = 'adgfjjrcsutmezzlovad.supabase.co';

export class PublicEnvError extends Error {
  constructor(fields: string[]) {
    // Field names only: never echo supplied URLs, keys, or Telegram init data.
    super(`PAXI configuration blocked. Check: ${[...new Set(fields)].join(', ')}. No backend fallback is used.`);
    this.name = 'PublicEnvError';
  }
}

function backendUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function isPublicSupabaseKey(value: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  // Legacy anon JWTs remain supported, but privileged JWTs never enter the app.
  try {
    const parts = value.split('.');
    if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return false;
    const payload = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))).role === 'anon';
  } catch {
    return false;
  }
}

/** Shared by the browser and Vite; rejects missing/unsafe targets before I/O. */
export function loadPublicEnv(
  raw: Record<string, unknown>,
  options: { isDevServer: boolean },
): Readonly<PublicEnv> {
  const fields: string[] = [];
  const read = (key: keyof PublicEnv): string => {
    const value = raw[key];
    if (typeof value !== 'string' || !value.trim()) {
      fields.push(key);
      return '';
    }
    return value.trim();
  };
  const appEnv = read('VITE_APP_ENV');
  const supabaseValue = read('VITE_SUPABASE_URL');
  const apiValue = read('VITE_API_BASE_URL');
  const publicKey = read('VITE_SUPABASE_ANON_KEY');
  const botUsername = read('VITE_TELEGRAM_BOT_USERNAME');
  const supabaseUrl = backendUrl(supabaseValue);
  const apiUrl = backendUrl(apiValue);

  if (!['development', 'staging', 'production'].includes(appEnv)) fields.push('VITE_APP_ENV');
  if (!supabaseUrl || !['', '/'].includes(supabaseUrl.pathname)) fields.push('VITE_SUPABASE_URL');
  if (!apiUrl || !supabaseUrl || apiUrl.origin !== supabaseUrl.origin || apiUrl.pathname.replace(/\/$/, '') !== '/functions/v1') fields.push('VITE_API_BASE_URL');
  if (!isPublicSupabaseKey(publicKey)) fields.push('VITE_SUPABASE_ANON_KEY');
  if (!/^[A-Za-z0-9_]{5,32}$/.test(botUsername)) fields.push('VITE_TELEGRAM_BOT_USERNAME');

  if (options.isDevServer && appEnv === 'production') fields.push('VITE_APP_ENV (production is not allowed on the dev server)');
  const targetHosts = [supabaseUrl?.hostname, apiUrl?.hostname].map((host) => host?.replace(/\.$/, ''));
  if (appEnv !== 'production' && targetHosts.includes(KNOWN_PRODUCTION_HOST)) {
    fields.push('VITE_SUPABASE_URL (production target in a non-production environment)');
  }
  if (fields.length) throw new PublicEnvError(fields);

  return Object.freeze({
    VITE_SUPABASE_URL: supabaseUrl!.origin,
    VITE_SUPABASE_ANON_KEY: publicKey,
    VITE_API_BASE_URL: `${apiUrl!.origin}/functions/v1`,
    VITE_TELEGRAM_BOT_USERNAME: botUsername,
    VITE_APP_ENV: appEnv as AppEnvironment,
  });
}
