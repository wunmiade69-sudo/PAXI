import { create } from 'zustand';
import { supabase } from '@lib/supabase/supabaseClient';
import {
  signInWithTelegram,
  TelegramAuthError,
} from '@features/auth/services/telegramAuthService';
import type { AuthErrorInfo, AuthSession, AuthStatus } from '@features/auth/types/auth.types';
import type { UserBootstrapData } from '@features/auth/types/bootstrap.types';
import { getTelegramInitDataRaw, isTelegramMiniAppContext } from '@lib/telegram/telegramClient';
import { haptics } from '@lib/telegram/telegramClient';
import { toast } from 'sonner';

interface AuthState {
  status: AuthStatus;
  bootstrap: UserBootstrapData | null;
  sessionId: string | null;
  isAdmin: boolean;
  error: AuthErrorInfo | null;
  authenticate: () => Promise<void>;
  authenticateWithWidget: (widgetData: Record<string, string>) => Promise<void>;
  refreshWallet: () => Promise<void>;
  refreshBootstrap: () => Promise<UserBootstrapData | null>;
  retry: () => Promise<void>;
}

function toAuthErrorInfo(err: unknown): AuthErrorInfo {
  if (err instanceof TelegramAuthError) {
    return { code: err.code, message: err.message };
  }
  return {
    code: 'unknown_error',
    message: err instanceof Error ? err.message : 'Something went wrong. Please try again.',
  };
}

export const useAuthStore = create<AuthState>((set, get) => {
  let authenticationGeneration = 0;
  const isCurrentAccount = (generation: number, profileId: string): boolean => (
    generation === authenticationGeneration
    && get().status === 'authenticated'
    && get().bootstrap?.profile.id === profileId
  );

  const refreshWallet = async (): Promise<void> => {
    const profileId = get().bootstrap?.profile.id;
    if (get().status !== 'authenticated' || !profileId) return;
    const generation = authenticationGeneration;

    try {
      const { getMyWallet } = await import('@features/wallet/services/walletService');
      const wallet = await getMyWallet();
      if (!isCurrentAccount(generation, profileId) || wallet.userId !== profileId) return;
      const currentBootstrap = get().bootstrap;
      if (currentBootstrap) set({ bootstrap: {
        ...currentBootstrap, wallet,
        unavailableResources: currentBootstrap.unavailableResources?.filter((resource) => resource !== 'wallet'),
      } });
    } catch (err) {
      // Preserve the last known wallet if a lightweight post-action refresh fails.
      console.warn('Failed to refresh the PAXI wallet snapshot:', err);
    }
  };

  const refreshBootstrap = async (): Promise<UserBootstrapData | null> => {
    const profileId = get().bootstrap?.profile.id;
    if (get().status !== 'authenticated' || !profileId) return null;
    const generation = authenticationGeneration;

    let latestBootstrap = get().bootstrap;

    await refreshWallet();
    if (!isCurrentAccount(generation, profileId)) return null;
    latestBootstrap = get().bootstrap;

    try {
      const { loadUserBootstrapData } = await import('@features/auth/services/bootstrapService');
      const bootstrap = await loadUserBootstrapData();
      if (!isCurrentAccount(generation, profileId)
        || bootstrap.profile.id !== profileId || bootstrap.wallet.userId !== profileId) return null;
      set({ bootstrap });
      return bootstrap;
    } catch (err) {
      if (!isCurrentAccount(generation, profileId)) return null;
      // Keep the latest authenticated state visible if optional refresh data fails.
      console.warn('Failed to refresh the PAXI account snapshot:', err);
      return latestBootstrap;
    }
  };

  const finishAuthentication = async (result: AuthSession | null): Promise<void> => {
    set({
      status: 'loading_profile',
      sessionId: result?.sessionId ?? null,
      isAdmin: result?.isAdmin ?? false,
    });

    // This chunk aggregates account reads for the authenticated dashboard. Load
    // it only after trusted Telegram authentication has begun so it does not
    // inflate the first static shell download on mobile networks.
    const { loadUserBootstrapData } = await import('@features/auth/services/bootstrapService');
    const bootstrap = await loadUserBootstrapData();
    set({
      status: 'authenticated',
      bootstrap,
      sessionId: result?.sessionId ?? null,
      isAdmin: result?.isAdmin ?? false,
      error: null,
    });
    // Global configuration is a best-effort post-login sync and must not delay
    // the first usable player frame or keep administrator settings code in the
    // unauthenticated entry bundle.
    void import('@features/admin/services/globalSettingsService').then(({ GlobalSettingsService }) => {
      GlobalSettingsService.syncAllToConfig();
    });

    // This display-only message can follow only a signed Telegram login that
    // created the canonical referral link. It neither grants nor promises a
    // referral reward; program eligibility is evaluated only by server rules.
    if (result?.isNewUser && result.referralAttributed) {
      haptics.notification('success');
      toast.success('Welcome to PAXI', {
        description: 'You joined through a referral. Complete your own progress to unlock eligibility.',
        duration: 5200,
      });
    }
  };

  const runAuthentication = async (widgetData?: Record<string, string>): Promise<void> => {
    const currentStatus = get().status;
    if (currentStatus === 'authenticating' || currentStatus === 'loading_profile') return;

    // Invalidate account refreshes before any session/bootstrap transition.
    authenticationGeneration += 1;
    set({ status: 'authenticating', error: null });

    try {
      if (widgetData) {
        const result = await signInWithTelegram(widgetData);
        await finishAuthentication(result);
        return;
      }

      // PAXI native-startup resilience: a persisted Supabase session can be
      // stale or mapped to an older identity. When Telegram provides fresh
      // signed launch data, always use it so telegram-auth can reconcile the
      // auth identity and idempotently provision profile-linked bootstrap rows
      // before the dashboard performs RLS-protected reads.
      if (isTelegramMiniAppContext() && getTelegramInitDataRaw()) {
        const result = await signInWithTelegram();
        await finishAuthentication(result);
        return;
      }

      const { data: existing } = await supabase.auth.getSession();
      if (existing.session) {
        await finishAuthentication(null);
        return;
      }

      const result = await signInWithTelegram();
      await finishAuthentication(result);
    } catch (err) {
      set({
        status: 'error',
        error: toAuthErrorInfo(err),
        bootstrap: null,
        sessionId: null,
        isAdmin: false,
      });
    }
  };

  return {
    status: 'idle',
    bootstrap: null,
    sessionId: null,
    isAdmin: false,
    error: null,
    authenticate: async () => runAuthentication(),
    authenticateWithWidget: async (widgetData) => runAuthentication(widgetData),
    refreshWallet,
    refreshBootstrap,
    retry: async () => {
      set({ status: 'idle', error: null });
      await runAuthentication();
    },
  };
});
