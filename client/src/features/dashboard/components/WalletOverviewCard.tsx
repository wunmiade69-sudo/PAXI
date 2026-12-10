import React from 'react';
import { Card, CardContent } from '@/shared/components/ui';
import { Link } from 'react-router-dom';
import { haptics } from '@/lib/telegram/telegramClient';
import { formatBalance, formatUsd } from '@/shared/utils/balanceFormat';
import { useUsdtQuote } from '@/features/wallet/hooks/useUsdtQuote';

interface WalletOverviewCardProps {
  points: number;
  usdt: number;
  paxi: number;
}

export const WalletOverviewCard: React.FC<WalletOverviewCardProps> = ({ points, usdt, paxi }) => {
  const { quote } = useUsdtQuote();
  const totalUsd = quote ? usdt * quote.usdPerUsdt : null;

  return (
    <Card variant="elevated" padding="md" className="mb-2 border border-white/8 bg-surface shadow-none">
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-mist">Reward account</p>
            <p className="mt-0.5 text-sm font-semibold text-paper">PAXI rewards</p>
          </div>
          <Link to="/wallet" onClick={() => haptics.selection()} className="text-xs font-semibold text-gold">Open wallet →</Link>
        </div>

        <div className="rounded-xl bg-ink/75 px-3 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-mist">USDT rewards balance</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-paper">{formatBalance(usdt, 2)} <span className="text-sm text-mist">USDT</span></p>
          <p className="mt-0.5 text-[11px] text-mist">{totalUsd === null ? 'USD estimate unavailable' : `Estimated value ${formatUsd(totalUsd)}`}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-ink/45 px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-mist">PAXI reward tokens</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-violet">{formatBalance(paxi, 4)}</p>
          </div>
          <div className="rounded-lg bg-ink/45 px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-mist">PTS balance</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-gold">{formatBalance(points, 0)}</p>
          </div>
        </div>
        <p className="text-[10px] leading-4 text-mist">Separate from your on-chain BSC portfolio.</p>
      </CardContent>
    </Card>
  );
};

export default WalletOverviewCard;
