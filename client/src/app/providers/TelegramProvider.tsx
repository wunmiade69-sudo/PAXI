import { useEffect, useState, type JSX, type PropsWithChildren } from 'react';
import { initTelegramSdk, syncTelegramTheme } from '@/lib/telegram/telegramClient';
import { SkeletonLoader } from '@/shared/components/ui';

/**
 * PAXI - Telegram Mini App bootstrap provider.
 *
 * Initializes the Telegram SDK exactly once before rendering children.
 * This component only handles SDK lifecycle - it holds no PAXI business
 * logic (no user/session/wallet state).
 */
export function TelegramProvider({ children }: PropsWithChildren): JSX.Element {
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    try {
      initTelegramSdk();
      syncTelegramTheme();
      setIsReady(true);
    } catch (error) {
      console.error('Telegram SDK initialization failed:', error);
      // In production, we might still want to show the app if running in a browser
      // but for a "native feel" we should handle this gracefully.
      setInitError(error instanceof Error ? error.message : 'Failed to initialize Telegram SDK');
    }
  }, []);

  if (initError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-900 p-6 text-center">
        <div className="mb-4 text-4xl">⚠️</div>
        <h2 className="mb-2 text-xl font-bold text-white">Initialization Error</h2>
        <p className="mb-6 text-sm text-slate-400">
          We couldn't initialize the Telegram Mini App environment.
        </p>
        <div className="rounded-lg bg-red-900/20 p-4 text-left text-xs font-mono text-red-400 border border-red-900/50">
          {initError}
        </div>
        <button 
          onClick={() => window.location.reload()}
          className="mt-8 rounded-full bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!isReady) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-900 p-6 space-y-6">
        <div className="flex items-center justify-between">
          <SkeletonLoader variant="circle" height="h-10" width="w-10" />
          <SkeletonLoader variant="text" height="h-6" width="w-32" />
          <div className="w-10" />
        </div>
        <SkeletonLoader variant="card" height="h-32" />
        <div className="grid grid-cols-2 gap-4">
          <SkeletonLoader variant="card" height="h-24" />
          <SkeletonLoader variant="card" height="h-24" />
        </div>
        <SkeletonLoader variant="card" height="h-48" />
      </div>
    );
  }

  return <>{children}</>;
}
