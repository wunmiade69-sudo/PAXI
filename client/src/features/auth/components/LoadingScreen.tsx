import React from 'react';

interface LoadingScreenProps {
  message?: string;
  progress?: number;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  message = 'Loading...',
  progress,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
      {/* Animated Background */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-80 w-80 rounded-full bg-blue-600/10 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-80 w-80 rounded-full bg-purple-600/10 blur-3xl" />
      </div>

      {/* Content */}
      <div className="relative z-10 text-center">
        {/* Spinner */}
        <div className="mb-6 flex items-center justify-center">
          <div className="relative h-16 w-16">
            <svg className="h-full w-full animate-spin" viewBox="0 0 24 24" fill="none">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                style={{ color: '#64748B' }}
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                style={{ color: '#3B82F6' }}
              />
            </svg>
          </div>
        </div>

        {/* Message */}
        <p className="text-lg text-white font-medium">{message}</p>

        {/* Progress Bar */}
        {progress !== undefined && (
          <div className="mt-6 w-48">
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">{Math.round(progress)}%</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LoadingScreen;
