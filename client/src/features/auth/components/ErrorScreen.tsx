import React from 'react';
import { Button } from '@/shared/components/ui';

interface ErrorScreenProps {
  title: string;
  message: string;
  errorCode?: string;
  onRetry?: () => void;
  onGoHome?: () => void;
}

export const ErrorScreen: React.FC<ErrorScreenProps> = ({
  title,
  message,
  errorCode,
  onRetry,
  onGoHome,
}) => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 px-4">
      {/* Animated Background */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-80 w-80 rounded-full bg-red-600/10 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-80 w-80 rounded-full bg-orange-600/10 blur-3xl" />
      </div>

      {/* Content */}
      <div className="relative z-10 w-full max-w-sm space-y-6 text-center">
        {/* Error Icon */}
        <div className="flex items-center justify-center">
          <div className="relative h-20 w-20 rounded-full bg-red-900/20 border border-red-700 flex items-center justify-center">
            <svg className="h-10 w-10 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4v.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        </div>

        {/* Title */}
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">{title}</h1>
          <p className="text-slate-400">{message}</p>
        </div>

        {/* Error Code */}
        {errorCode && (
          <div className="rounded-lg bg-slate-800/50 border border-slate-700 p-3">
            <p className="text-xs text-slate-500">Error Code</p>
            <p className="text-sm font-mono text-slate-300">{errorCode}</p>
          </div>
        )}

        {/* Actions */}
        <div className="space-y-3">
          {onRetry && (
            <Button variant="primary" size="lg" fullWidth onClick={onRetry}>
              Try Again
            </Button>
          )}
          {onGoHome && (
            <Button variant="secondary" size="lg" fullWidth onClick={onGoHome}>
              Go Home
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ErrorScreen;
