import React from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';

// PAXI Telegram-native dark console: quick routes form a compact command rail with explicit blue route and gold value signals.

interface QuickAction {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: number;
  /** Tailwind color name behind the icon circle, e.g. 'violet', 'gold' */
  color?: string;
}

interface QuickActionsGridProps {
  actions: QuickAction[];
  title?: string;
}

const colorClass: Record<string, string> = {
  gold: 'border-gold/20 bg-gold/12 text-gold shadow-[0_6px_20px_rgba(242,184,75,0.12)]',
  violet: 'border-violet/20 bg-violet/12 text-violet shadow-[0_6px_20px_rgba(142,97,255,0.12)]',
  success: 'border-success/20 bg-success/12 text-success shadow-[0_6px_20px_rgba(67,209,122,0.1)]',
  danger: 'border-danger/20 bg-danger/12 text-danger shadow-[0_6px_20px_rgba(255,107,107,0.1)]',
};

export const QuickActionsGrid: React.FC<QuickActionsGridProps> = ({ actions, title = 'Quick Access' }) => {
  return (
    <div className="mb-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-telegram shadow-[0_0_10px_rgba(42,171,238,0.85)]" />
            <span className="h-px w-7 bg-gold/70" />
          </div>
          <h3 className="font-display font-semibold tracking-tight text-paper">{title}</h3>
        </div>
        <span className="rounded-full border border-paper/8 bg-surface px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist">
          {actions.length} routes
        </span>
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {actions.map((action) => (
          <Link
            key={action.id}
            to={action.path}
            onClick={() => haptics.selection()}
            className="group relative flex min-h-[116px] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-paper/8 bg-surface p-3 text-center shadow-[0_12px_26px_rgba(3,2,12,0.16)] transition duration-150 hover:-translate-y-0.5 hover:border-telegram/30 hover:bg-surface-raised active:scale-[0.98]"
          >
            <span aria-hidden="true" className="absolute left-0 top-0 h-0.5 w-9 bg-telegram/80 transition-all duration-150 group-hover:w-full" />
            <span
              className={`flex h-11 w-11 items-center justify-center rounded-xl border text-xl transition-transform duration-150 group-hover:scale-105 ${
                colorClass[action.color ?? 'gold']
              }`}
            >
              {action.icon}
            </span>
            <span className="text-xs font-semibold leading-tight text-paper/90">{action.label}</span>
            {action.badge && (
              <Badge variant="danger" size="sm" className="absolute -right-1 -top-1">
                {action.badge}
              </Badge>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
};

export default QuickActionsGrid;
