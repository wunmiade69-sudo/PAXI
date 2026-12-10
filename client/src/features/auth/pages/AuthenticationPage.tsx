import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/shared/components/ui';
import { BrandFooter } from '@/shared/layouts/BrandFooter';
import { useAuthStore } from '@/stores/authStore';
import { getTelegramInitDataRaw } from '@/lib/telegram/telegramClient';
import { TelegramLoginWidget } from '../components/TelegramLoginWidget';
import { LoadingScreen } from '../components/LoadingScreen';

// Keep sign-in focused on the next action, not decorative security language.

export const AuthenticationPage: React.FC = () => {
  const navigate = useNavigate();
  const { status, error, authenticate, authenticateWithWidget } = useAuthStore();
  const isAuthenticated = status === 'authenticated';
  const isLoading = status === 'authenticating' || status === 'loading_profile';
  const [isInitializing, setIsInitializing] = useState(true);
  const isMiniApp = Boolean(getTelegramInitDataRaw());

  useEffect(() => {
    const timer = window.setTimeout(() => setIsInitializing(false), 250);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isInitializing && isAuthenticated) navigate('/dashboard');
  }, [isAuthenticated, isInitializing, navigate]);

  const handleTelegramAuth = useCallback(() => {
    if (isMiniApp) {
      void authenticate();
    }
  }, [authenticate, isMiniApp]);

  const handleWidgetAuth = useCallback(
    (payload: Record<string, string>) => {
      void authenticateWithWidget(payload);
    },
    [authenticateWithWidget],
  );

  if (isInitializing || isLoading) {
    return <LoadingScreen message={isLoading ? 'Authenticating with Telegram...' : 'Initializing PAXI...'} />;
  }

  return (
    <div className="paxi-auth-page flex min-h-dvh flex-col bg-ink font-sans text-paper">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10" aria-labelledby="access-title">
        <p className="mb-8 font-display text-2xl font-semibold tracking-tight text-gold">PAXI</p>
        <h1 id="access-title" className="font-display text-xl font-semibold leading-snug tracking-tight sm:text-2xl">Open your account</h1>
        <p className="mt-3 text-sm leading-6 text-mist">Sign in with Telegram to access your PAXI account.</p>

        {/* Desktop browsers intentionally enter here before the Telegram Login
            Widget runs. Do not render that expected state as a red failure. */}
        {error && error.code !== 'not_in_telegram' && (
          <div className="mt-5 rounded-xl border border-danger/30 bg-danger/10 p-4" role="alert">
            <p className="text-sm text-danger">{error.message}</p>
          </div>
        )}

        {isMiniApp ? (
          <Button className="mt-6" variant="primary" size="lg" fullWidth onClick={handleTelegramAuth} isLoading={isLoading}>
            Continue with Telegram
          </Button>
        ) : (
          <section className="mt-6 space-y-4" aria-label="Telegram sign-in">
            <a href="https://t.me/PaxiWeb3Bot" className="flex min-h-12 items-center justify-center rounded-lg bg-gold px-4 py-3 text-center text-sm font-semibold text-ink transition-colors hover:bg-gold/90">Open PAXI in Telegram</a>
            <p className="text-sm leading-6 text-mist">Open <span className="font-medium text-paper">@PaxiWeb3Bot</span> and use its menu button to launch PAXI.</p>
            <details className="border-t border-paper/10 pt-2">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-paper">Sign in from this browser</summary>
              <div className="mt-3 space-y-3">
                <TelegramLoginWidget onAuth={handleWidgetAuth} />
                <p className="text-xs leading-5 text-mist">If browser sign-in is unavailable, open PAXI in Telegram using the button above.</p>
              </div>
            </details>
          </section>
        )}

      </main>
      <BrandFooter />
    </div>
  );
};

export default AuthenticationPage;
