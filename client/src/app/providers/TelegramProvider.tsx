import { useEffect, useState, type JSX, type PropsWithChildren } from 'react';
import { initTelegramSdk, isTelegramMiniAppContext, syncTelegramTheme } from '@/lib/telegram/telegramClient';

/**
 * Telegram is an optional host bridge, not a prerequisite for rendering PAXI.
 * The app must remain visible when Telegram's script host is unreachable.
 */
export function TelegramProvider({ children }: PropsWithChildren): JSX.Element {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let initialized = false;
    const bridgeScript = document.getElementById('paxi-telegram-sdk') as HTMLScriptElement | null;

    const initializeBridge = () => {
      if (initialized) return;
      if (typeof window.Telegram?.WebApp !== 'undefined') {
        try {
          initTelegramSdk();
          syncTelegramTheme();
          initialized = true;
        } catch (error) {
          // Bridge failures must not prevent the web app from rendering.
          console.warn('Telegram bridge unavailable; continuing with PAXI web startup.', error);
        }
      }
      setIsReady(true);
    };

    const onBridgeLoad = () => initializeBridge();
    bridgeScript?.addEventListener('load', onBridgeLoad);
    bridgeScript?.addEventListener('error', () => setIsReady(true), { once: true });

    // If the bridge already loaded before React mounted, initialize immediately.
    if (window.Telegram?.WebApp || !isTelegramMiniAppContext()) {
      initializeBridge();
    } else {
      // Bounded wait: blocked/slow telegram.org must not hold the app indefinitely.
      window.setTimeout(() => setIsReady(true), 900);
    }

    return () => {
      bridgeScript?.removeEventListener('load', onBridgeLoad);
    };
  }, []);

  if (!isReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink px-6 text-center text-paper">
        <div role="status" aria-live="polite" className="text-sm text-mist">Starting PAXI…</div>
      </div>
    );
  }

  return <>{children}</>;
}
