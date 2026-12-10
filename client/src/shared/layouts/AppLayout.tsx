import React from 'react';
import clsx from 'clsx';
import { BrandFooter } from './BrandFooter';

interface AppLayoutProps {
  children: React.ReactNode;
  showHeader?: boolean;
  showFooter?: boolean;
  className?: string;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  showHeader = true,
  showFooter = true,
  className,
}) => {
  return (
    <div className="flex h-screen flex-col bg-tg-bg text-tg-text">
      {/* Header */}
      {showHeader && (
        <header className="border-b border-slate-700/50 bg-tg-secondary-bg/50 backdrop-blur-md">
          <div className="mx-auto max-w-2xl px-4 py-4">
            <h1 className="font-display text-xl font-semibold text-paper">PAXI</h1>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className={clsx('flex-1 overflow-y-auto', className)}>
        <div className="mx-auto max-w-2xl px-4 py-6">{children}</div>
      </main>

      {/* Footer */}
      {showFooter && <BrandFooter />}
    </div>
  );
};

export default AppLayout;
