// import { supabase } from '@lib/supabase/supabaseClient';
import { env } from '@config/env';
import type { AdminAuthResponse } from '../types/admin.types';

const adminFunctionUrl = (name: string): string =>
  `${env.VITE_API_BASE_URL.replace(/\/$/, '')}/${name}`;

const adminFunctionHeaders = (): HeadersInit => ({
  'Content-Type': 'application/json',
  apikey: env.VITE_SUPABASE_ANON_KEY,
  Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`,
});

export class AdminAuthError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export async function authenticateAsAdmin(
  initData: string,
): Promise<AdminAuthResponse> {
  const response = await fetch(adminFunctionUrl('admin-auth'), {
    method: 'POST',
    headers: adminFunctionHeaders(),
    body: JSON.stringify({ initData }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new AdminAuthError(data.error || 'Admin authentication failed', data.code || 'unknown');
  }

  return data as AdminAuthResponse;
}

export async function verifyAdminSession(sessionToken: string): Promise<boolean> {
  try {
    const response = await fetch(adminFunctionUrl('admin-verify-session'), {
      method: 'POST',
      headers: adminFunctionHeaders(),
      body: JSON.stringify({ sessionToken }),
    });

    return response.ok;
  } catch {
    return false;
  }
}

export async function logoutAdmin(sessionToken: string): Promise<void> {
  try {
    await fetch(adminFunctionUrl('admin-logout'), {
      method: 'POST',
      headers: adminFunctionHeaders(),
      body: JSON.stringify({ sessionToken }),
    });
  } catch {
    console.warn('Failed to log out admin session');
  }
}
