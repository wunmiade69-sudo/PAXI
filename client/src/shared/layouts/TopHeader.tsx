import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { backBtn, haptics } from '@/lib/telegram/telegramClient';

// A quiet page header keeps PAXI's display face without decorative rails.

interface TopHeaderProps {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightAction?: {
    icon: React.ReactNode;
    onClick: () => void;
    label?: string;
  };
  className?: string;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightAction,
  className,
}) => {
  const navigate = useNavigate();

  useEffect(() => {
    if (showBack) {
      const handleBack = () => {
        haptics.selection();
        if (onBack) {
          onBack();
        } else {
          navigate(-1);
        }
      };
      backBtn.show(handleBack);
      return () => backBtn.hide();
    }
  }, [showBack, onBack, navigate]);

  const handleRightAction = () => {
    haptics.impact('light');
    rightAction?.onClick();
  };

  return (
    <header
      className={clsx('shrink-0 border-b border-paper/10 bg-ink', className)}
      style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), var(--paxi-telegram-content-safe-area-top, 0px))' }}
    >
      <div className="mx-auto max-w-2xl px-4 py-3 sm:py-4">
        <div className="flex min-w-0 items-center justify-between gap-3">
          {/* Left */}
          <div className="flex min-w-0 items-center gap-3">
            {/* 
              We keep the in-app back button as a fallback or for non-TG environments,
              but the useEffect above handles the native TG back button.
            */}
            {showBack && (
              <button
                type="button"
                onClick={() => {
                  haptics.selection();
                  onBack ? onBack() : navigate(-1);
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-paper/10 bg-surface text-mist transition-colors hover:text-paper"
                aria-label="Go back"
              >
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            )}
            <div className="min-w-0">
              {title && <h1 className="break-words font-display text-lg font-semibold leading-snug tracking-tight text-paper">{title}</h1>}
              {subtitle && <p className="mt-0.5 break-words text-sm leading-relaxed text-mist">{subtitle}</p>}
            </div>
          </div>

          {/* Right */}
          {rightAction && (
            <button
              type="button"
              onClick={handleRightAction}
              className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-paper/10 bg-surface px-2 text-gold transition-colors hover:border-gold/35 hover:text-paper"
              title={rightAction.label}
              aria-label={rightAction.label || 'Page action'}
            >
              {rightAction.icon}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopHeader;
