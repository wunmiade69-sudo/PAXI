import type { JSX, PropsWithChildren } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryProvider } from './QueryProvider';
import { TelegramProvider } from './TelegramProvider';
import { AuthGate } from '@features/auth/components/AuthGate';
import { Toaster } from 'sonner';

/**
 * PAXI - Single composition root for all app-wide providers.
 *
 * As new global providers are introduced (theme, etc.) they should be
 * added here, in one clearly ordered place, rather than scattered
 * across the app. AuthGate sits inside the router and wraps every
 * route - see AuthGate's own docs for why this is where "protect all
 * authenticated routes" is enforced on the client.
 */
export function AppProviders({ children }: PropsWithChildren): JSX.Element {
  return (
    <TelegramProvider>
      <QueryProvider>
        <BrowserRouter>
          <AuthGate>{children}</AuthGate>
          <Toaster
            position="top-center"
            theme="dark"
            closeButton
            toastOptions={{
              classNames: {
                toast: 'border border-sky-400/35 bg-[#0d1624] text-slate-100 shadow-[0_18px_50px_rgba(0,0,0,0.45)]',
                title: 'font-semibold tracking-[0.01em]',
                description: 'text-slate-300',
                closeButton: 'border-slate-600 bg-slate-900 text-slate-200 hover:bg-slate-800',
              },
            }}
          />
        </BrowserRouter>
      </QueryProvider>
    </TelegramProvider>
  );
}
