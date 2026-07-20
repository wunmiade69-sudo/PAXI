import { useState } from 'react';
import BottomNav, { type NavTab } from '@/components/BottomNav';
import SwapPanel from './SwapPanel';
import BridgePanel from './BridgePanel';
import ThorchainSwapPanel from './ThorchainSwapPanel';

interface SwapScreenProps {
  onNavigate: (tab: NavTab) => void;
}

type TradeTab = 'swap' | 'bridge' | 'btc-swap';

/** The "Trade" bottom-nav tab: same-chain Swap, cross-chain Bridge, and BTC Swap (via THORChain), switchable at the top. */
export default function SwapScreen({ onNavigate }: SwapScreenProps) {
  const [tab, setTab] = useState<TradeTab>('swap');

  return (
    <div className="min-h-screen bg-background pb-24 flex flex-col">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4">
          <h1 className="text-2xl font-bold text-accent mb-3">Trade</h1>
          <div className="grid grid-cols-3 gap-2 bg-secondary rounded-lg p-1">
            <button
              onClick={() => setTab('swap')}
              className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                tab === 'swap' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Swap
            </button>
            <button
              onClick={() => setTab('bridge')}
              className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                tab === 'bridge' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Bridge
            </button>
            <button
              onClick={() => setTab('btc-swap')}
              className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                tab === 'btc-swap' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              BTC Swap
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col">
        {tab === 'swap' ? <SwapPanel /> : tab === 'bridge' ? <BridgePanel /> : <ThorchainSwapPanel />}
      </div>

      <BottomNav active="trade" onNavigate={onNavigate} />
    </div>
  );
}
