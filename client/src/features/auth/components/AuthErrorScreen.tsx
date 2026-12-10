import type { JSX } from 'react';
import { haptics } from '@/lib/telegram/telegramClient';

interface AuthErrorScreenProps {
  message: string;
  onRetry: () => void;
}

export function AuthErrorScreen({ message, onRetry }: AuthErrorScreenProps): JSX.Element {
  return (
    <main className="flex h-full flex-col items-center justify-center bg-ink px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-danger/50 bg-surface">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="h-6 w-6 text-danger"
        >
          <path
            d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a1.5 1.5 0 0 0 1.29 2.25h17.78A1.5 1.5 0 0 0 22.18 18L13.71 3.86a1.5 1.5 0 0 0-2.42 0Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <h1 className="mt-6 font-display text-xl font-semibold text-paper">Sign-in failed</h1>
      <p className="mt-2 max-w-xs text-sm text-mist">{message}</p>

      <button
        type="button"
        onClick={() => {
          haptics.impact('light');
          onRetry();
        }}
        className="mt-8 rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink transition-transform duration-150 hover:brightness-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        Try again
      </button>
    </main>
  );
}
