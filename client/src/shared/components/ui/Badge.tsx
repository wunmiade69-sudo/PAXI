import React from 'react';
import clsx from 'clsx';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'vip' | 'premium' | 'secondary';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md' | 'lg';
}

const variantStyles = {
  default: 'bg-surface text-mist border border-gold/10',
  success: 'bg-success/10 text-success border border-success/30',
  warning: 'bg-warning/10 text-warning border border-warning/30',
  danger: 'bg-danger/10 text-danger border border-danger/30',
  info: 'bg-violet/10 text-violet border border-violet/30',
  vip: 'bg-gradient-to-r from-gold/20 to-violet/20 text-gold border border-gold/40',
  premium: 'bg-gradient-to-r from-gold/20 to-gold/10 text-gold border border-gold/40',
  secondary: 'bg-surface text-mist border border-gold/10',
};

const sizeStyles = {
  sm: 'px-2 py-1 text-xs font-medium rounded',
  md: 'px-3 py-1.5 text-sm font-semibold rounded-md',
  lg: 'px-4 py-2 text-base font-semibold rounded-lg',
};

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ variant = 'default', size = 'md', className, children, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={clsx(
          'inline-flex items-center gap-1 font-medium',
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {children}
      </span>
    );
  }
);

Badge.displayName = 'Badge';
