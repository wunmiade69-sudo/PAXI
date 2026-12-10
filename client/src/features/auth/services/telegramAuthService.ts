import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@lib/supabase/supabaseClient';
import { getTelegramInitDataRaw, getTelegramClientInfo } from '@lib/telegram/telegramClient';
import { getDeviceDescriptor } from '@shared/utils/getDeviceDescriptor';
import type {
  AuthSession,
  TelegramAuthErrorResponse,
  TelegramAuthResponse,
} from '../types/auth.types';

export class TelegramAuthError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TelegramAuthError';
    this.code = code;
  }
}

async function toTelegramAuthError(error: unknown): Promise<TelegramAuthError> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as TelegramAuthErrorResponse;
      if (body?.code && body?.error) {
        return new TelegramAuthError(body.code, body.error);
      }
    } catch {
      // Keep the generic error when the function did not return JSON.
    }
  }

  const message = error instanceof Error ? error.message : 'Authentication request failed.';
  return new TelegramAuthError('auth_request_failed', message);
}

/**
 * Sign in with either:
 * - Telegram Mini App initData, which is HMAC-validated by telegram-auth; or
 * - Telegram Login Widget data, which is validated by the same function using
 *   Telegram's widget-specific signature algorithm.
 *
 * The client never verifies or trusts the payload. It only forwards the
 * signed data to the Edge Function, where the bot token remains private.
 */
export async function signInWithTelegram(
  widgetData?: Record<string, string>,
): Promise<AuthSession> {
  const initData = widgetData ? undefined : getTelegramInitDataRaw();

  if (!initData && !widgetData) {
    throw new TelegramAuthError(
      'not_in_telegram',
      'Open PAXI in Telegram or use the Telegram Login Widget below.',
    );
  }

  const { platform, version } = getTelegramClientInfo();
  const { data, error: invokeError } = await supabase.functions.invoke<TelegramAuthResponse>(
    'telegram-auth',
    {
      body: {
        initData,
        widgetData,
        platform,
        telegramVersion: version,
        device: getDeviceDescriptor(),
      },
    },
  );

  if (invokeError) {
    throw await toTelegramAuthError(invokeError);
  }

  if (!data) {
    throw new TelegramAuthError('auth_empty_response', 'Authentication service returned no data.');
  }

  const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
    type: 'email',
    token_hash: data.tokenHash,
  });

  if (verifyError || !verifyData.session || !verifyData.user) {
    throw new TelegramAuthError(
      'session_verification_failed',
      verifyError?.message || 'Could not establish a session.',
    );
  }

  return {
    supabaseSession: verifyData.session,
    supabaseUser: verifyData.user,
    sessionId: data.sessionId,
    isAdmin: data.isAdmin,
    referralAttributed: data.referralAttributed === true,
    isNewUser: data.isNewUser === true,
  };
}

export async function signOut(sessionId?: string | null): Promise<void> {
  if (sessionId) {
    const { error } = await supabase
      .from('user_sessions')
      .update({ status: 'ended', logout_at: new Date().toISOString() })
      .eq('id', sessionId);
    if (error) console.error('Failed to mark session as ended', error);
  }
  await supabase.auth.signOut();
}
