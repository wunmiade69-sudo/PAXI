import React from 'react';
import clsx from 'clsx';
import { haptics } from '@/lib/telegram/telegramClient';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
}

const variantStyles = {
  primary: 'bg-gold text-ink hover:bg-gold/90',
  secondary: 'border border-paper/15 bg-surface text-paper hover:border-violet/50',
  danger: 'bg-danger text-ink hover:bg-danger/90',
  ghost: 'border border-paper/15 bg-transparent text-paper hover:bg-paper/5',
  success: 'bg-success text-ink hover:bg-success/90',
};

const sizeStyles = {
  sm: 'min-h-11 px-3 py-2 text-sm font-medium rounded-lg',
  md: 'min-h-11 px-4 py-2.5 text-sm font-semibold rounded-lg',
  lg: 'min-h-12 px-5 py-3 text-base font-semibold rounded-xl',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      fullWidth = false,
      icon,
      iconPosition = 'left',
      className,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        disabled={isLoading || disabled}
        aria-busy={isLoading || undefined}
        onClick={(e) => {
          if (variant === 'danger') {
            haptics.impact('heavy');
          } else {
            haptics.impact('light');
          }
          props.onClick?.(e);
        }}
        className={clsx(
          'inline-flex min-w-11 items-center justify-center gap-2 leading-snug transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-50 disabled:cursor-not-allowed',
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      >
        {isLoading && (
          <svg aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {icon && iconPosition === 'left' && !isLoading && icon}
        {children}
        {icon && iconPosition === 'right' && !isLoading && icon}
      </button>
    );
  }
);

Button.displayName = 'Button';
