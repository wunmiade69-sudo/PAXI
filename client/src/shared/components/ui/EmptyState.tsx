import React from 'react';
import clsx from 'clsx';

interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  ({ icon, title, description, action, className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={clsx('flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-800/50 py-12 px-6', className)}
        {...props}
      >
        {icon && <div className="mb-4 text-4xl text-slate-500">{icon}</div>}
        <h3 className="mb-2 text-lg font-semibold text-white">{title}</h3>
        {description && <p className="mb-6 text-center text-sm text-slate-400">{description}</p>}
        {action && (
          <button
            onClick={action.onClick}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            {action.label}
          </button>
        )}
      </div>
    );
  }
);

EmptyState.displayName = 'EmptyState';
