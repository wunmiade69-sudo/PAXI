import type { AuthErrorInfo } from '../types/auth.types';

const FRIENDLY_MESSAGES: Record<string, string> = {
  not_in_telegram: 'Open PAXI from inside Telegram to sign in.',
  init_data_expired: 'Your session took too long to start. Try opening PAXI again.',
  hash_mismatch: "We couldn't verify this login came from Telegram. Try opening PAXI again.",
  account_banned: 'This account has been suspended.',
  auth_request_failed: "We couldn't reach PAXI's servers. Check your connection and try again.",
  session_verification_failed: 'Your session could not be verified. Try again.',
};

export function getAuthErrorMessage(error: AuthErrorInfo): string {
  return FRIENDLY_MESSAGES[error.code] ?? error.message;
}
