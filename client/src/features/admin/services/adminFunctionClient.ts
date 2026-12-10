import { env } from '@config/env';

/**
 * PAXI admin service contract: all privileged browser requests use the live
 * Supabase Functions URL and carry the public API key. The admin session token
 * remains in the JSON body because the deployed admin functions validate that
 * token against `admin_sessions`; no service-role secret is ever sent here.
 */
export interface AdminFunctionError extends Error {
  /** Machine-readable backend error code (e.g. `role_update_conflict`). */
  code?: string;
  /** HTTP status returned by the Edge Function. */
  status?: number;
}

/** Reads a backend error code without trusting the error object's shape. */
export function getAdminFunctionErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export async function callAdminFunction<T = Record<string, unknown>>(
  functionName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${env.VITE_API_BASE_URL.replace(/\/$/, '')}/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.VITE_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { error?: string; message?: string })
    | null;

  if (!response.ok) {
    const message =
      (typeof payload?.error === 'string' && payload.error) ||
      (typeof payload?.message === 'string' && payload.message) ||
      `Administrator request failed (${response.status}).`;
    const error = new Error(message) as AdminFunctionError;
    if (typeof payload?.code === 'string') error.code = payload.code;
    error.status = response.status;
    throw error;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Administrator response is invalid. The operation was not confirmed; reload before retrying.');
  }
  return payload as T;
}
