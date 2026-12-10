import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { haptics } from '@/lib/telegram/telegramClient';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  path: string;
  badge?: number;
}

interface BottomNavigationProps {
  items: NavItem[];
}

export const BottomNavigation: React.FC<BottomNavigationProps> = ({ items }) => {
  const location = useLocation();

  return (
    <nav
      aria-label="Main navigation"
      className="relative z-40 shrink-0 border-t border-paper/10 bg-surface"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), var(--paxi-telegram-content-safe-area-bottom, 0px))' }}
    >
      <div className="mx-auto flex max-w-2xl items-stretch gap-1 px-2 py-1 sm:max-w-3xl sm:px-4">
        {items.map((item) => {
          const isActive = location.pathname === item.path
            || (item.path === '/' && location.pathname === '/dashboard');

          return (
            <Link
              key={item.id}
              to={item.path}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (!isActive) haptics.selection();
              }}
              className={clsx(
                'relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-center transition-colors duration-150',
                isActive ? 'bg-gold/10 text-gold' : 'text-tg-hint hover:text-tg-text'
              )}
            >
              <span aria-hidden="true" className="relative flex h-5 items-center justify-center">{item.icon}</span>
              <span className="max-w-full break-words text-xs font-medium leading-4">{item.label}</span>
              {item.badge != null && item.badge > 0 && (
                <span className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-semibold text-ink">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNavigation;
