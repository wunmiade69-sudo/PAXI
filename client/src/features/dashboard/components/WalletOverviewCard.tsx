import React from 'react';
import { Card, CardContent } from '@/shared/components/ui';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import { formatBalance, formatUsd } from '@/shared/utils/balanceFormat';
import { useUsdtQuote } from '@/features/wallet/hooks/useUsdtQuote';
import { UsdtRateNote } from '@/features/wallet/components/UsdtRateNote';

// PAXI Luminous Ledger: high-clarity portfolio hierarchy with compact values.
// Real ledger balances remain separate from the clearly labeled PAXI launch reference.

const PAXI_LAUNCH_REFERENCE_USD = 0.008;

interface WalletOverviewCardProps {
  points: number;
  usdt: number;
  paxi: number;
}

const actions = [
  { id: 'deposit', label: 'Deposit', icon: '⬇️', path: '/wallet?tab=deposit' },
  { id: 'withdraw', label: 'Withdraw', icon: '⬆️', path: '/wallet?tab=withdraw' },
  { id: 'swap', label: 'Swap', icon: '🔄', path: '/wallet?tab=swap' },
  { id: 'history', label: 'History', icon: '🕐', path: '/wallet?tab=history' },
];

export const WalletOverviewCard: React.FC<WalletOverviewCardProps> = ({
  points,
  usdt,
  paxi,
}) => {
  const { quote, loading } = useUsdtQuote();
  const totalUsd = quote ? usdt * quote.usdPerUsdt : null; // Display only; never a settlement rate.

  return (
    <Card variant="elevated" padding="lg" className="mb-6 overflow-hidden border border-gold/15 bg-surface shadow-[0_18px_44px_rgba(3,2,12,0.22)]">
      <CardContent className="space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-mist">USDT balance</p>
            <p className="mt-1 break-words text-3xl font-semibold tracking-tight text-paper tabular-nums">{formatBalance(usdt, 2)} <span className="text-base">USDT</span></p>
            <p className="mt-1 text-xs text-mist">{totalUsd === null ? 'USD estimate unavailable' : `≈ ${formatUsd(totalUsd)} USD estimated value`}</p>
          </div>
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-gold/30 to-gold/5 shadow-[0_10px_28px_rgba(242,184,75,0.10)] ring-1 ring-gold/25">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-7 w-7 text-gold"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h11A2.5 2.5 0 0 1 19 7.5V8H5.5A2.5 2.5 0 0 0 3 10.5v-3Z" />
              <rect x="3" y="8" width="18" height="11" rx="2.5" />
              <path d="M16.5 13.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" fill="currentColor" stroke="none" />
            </svg>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <Link
            to="/wallet"
            onClick={() => haptics.selection()}
            className="rounded-xl border border-paper/5 bg-ink/75 p-3 text-center transition-transform duration-150 active:scale-[0.98]"
          >
            <p className="mb-1 text-[11px] font-medium text-mist">Points</p>
            <p className="text-lg font-bold tabular-nums text-gold">{formatBalance(points, 0)}</p>
            <p className="mt-1 text-[10px] text-mist">Conversion pending</p>
          </Link>

          <Link
            to="/wallet"
            onClick={() => haptics.selection()}
            className="rounded-xl border border-paper/5 bg-ink/75 p-3 text-center transition-transform duration-150 active:scale-[0.98]"
          >
            <p className="mb-1 text-[11px] font-medium text-mist">USDT</p>
            <p className="text-lg font-bold tabular-nums text-success">{formatBalance(usdt, 2)}</p>
            <p className="mt-1 text-[10px] text-mist">USDT units</p>
          </Link>

          <Link
            to="/wallet"
            onClick={() => haptics.selection()}
            className="rounded-xl border border-paper/5 bg-ink/75 p-3 text-center transition-transform duration-150 active:scale-[0.98]"
          >
            <p className="mb-1 text-[11px] font-medium text-mist">PAXI</p>
            <p className="text-lg font-bold tabular-nums text-violet">{formatBalance(paxi, 4)}</p>
            <p className="mt-1 text-[10px] text-violet/80">${PAXI_LAUNCH_REFERENCE_USD.toFixed(3)} launch ref.</p>
          </Link>
        </div>

        <UsdtRateNote quote={quote} loading={loading} />
        <p className="-mt-2 text-[10px] leading-4 text-mist">PAXI launch reference is informational only; the USD estimate excludes PTS and PAXI.</p>

        <div className="grid grid-cols-4 gap-1 border-t border-gold/10 pt-3">
          {actions.map((action) => (
            <Link
              key={action.id}
              to={action.path}
              onClick={() => haptics.selection()}
              className="flex flex-col items-center gap-1.5 rounded-xl py-2 text-center transition-colors duration-150 hover:bg-ink/75 active:scale-[0.98]"
            >
              <span className="text-xl">{action.icon}</span>
              <span className="text-[11px] font-medium text-mist">{action.label}</span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default WalletOverviewCard;
