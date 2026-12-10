import type { Session, User as SupabaseUser } from '@supabase/supabase-js';

/** Response shape returned by the telegram-auth Edge Function. */
export interface TelegramAuthResponse {
  email: string;
  tokenHash: string;
  isNewUser: boolean;
  sessionId: string | null;
  isAdmin: boolean;
  /** A non-sensitive display signal returned after trusted first-time referral attribution. */
  referralAttributed: boolean;
}

/** Error shape returned by the telegram-auth Edge Function on failure. */
export interface TelegramAuthErrorResponse {
  error: string;
  code: string;
}

export type AuthStatus =
  | 'idle'
  | 'authenticating'
  | 'loading_profile'
  | 'authenticated'
  | 'error';

export interface AuthErrorInfo {
  code: string;
  message: string;
}

export interface AuthSession {
  supabaseSession: Session;
  supabaseUser: SupabaseUser;
  sessionId: string | null;
  isAdmin: boolean;
  referralAttributed: boolean;
  isNewUser: boolean;
}
