import { ChevronDown, Globe } from 'lucide-react';
import PaxiLogo from '@/components/PaxiLogo';

interface WelcomeScreenProps {
  onCreateWallet: () => void;
  onImportWallet: () => void;
}

const TW_ASSETS = 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains';

/** Floating coins that orbit the hero, matching the onboarding design. */
const FLOATING_COINS = [
  { symbol: 'BTC', url: `${TW_ASSETS}/bitcoin/info/logo.png`, className: 'left-6 top-2', delay: '0s' },
  { symbol: 'ETH', url: `${TW_ASSETS}/ethereum/info/logo.png`, className: 'right-8 top-0', delay: '0.4s' },
  {
    symbol: 'USDT',
    url: `${TW_ASSETS}/ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png`,
    className: 'right-2 top-24',
    delay: '0.8s',
  },
  { symbol: 'BNB', url: `${TW_ASSETS}/smartchain/info/logo.png`, className: 'left-10 top-28', delay: '1.2s' },
];

export default function WelcomeScreen({ onCreateWallet, onImportWallet }: WelcomeScreenProps) {
  return (
    <div className="relative min-h-screen bg-background flex flex-col px-6 pb-10 pt-6 overflow-hidden">
      {/* Background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-80 h-80 bg-accent/15 rounded-full blur-3xl" />
        <div className="absolute bottom-24 left-16 w-52 h-52 bg-accent/5 rounded-full blur-3xl" />
      </div>

      {/* Language selector */}
      <div className="relative z-10 flex items-center">
        <button className="flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1.5 text-xs text-muted-foreground">
          <Globe className="h-3.5 w-3.5" />
          English
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Hero */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center">
        <div className="relative mb-10 h-52 w-full max-w-xs">
          {/* Floating coins */}
          {FLOATING_COINS.map((coin) => (
            <div
              key={coin.symbol}
              className={`absolute ${coin.className} animate-float`}
              style={{ animationDelay: coin.delay }}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-card shadow-lg ring-1 ring-border/60">
                <img
                  src={coin.url}
                  alt={coin.symbol}
                  className="h-9 w-9 rounded-full"
                  crossOrigin="anonymous"
                />
              </div>
            </div>
          ))}

          {/* Brand mark */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <PaxiLogo size={120} glow />
          </div>
        </div>

        <h1 className="mb-3 text-balance text-center text-3xl font-bold text-foreground">
          Welcome to <span className="text-accent">PAXI</span> Wallet
        </h1>
        <p className="max-w-xs text-pretty text-center text-sm leading-relaxed text-muted-foreground">
          Manage your crypto, explore Web3 and grow your assets all in one place.
        </p>
      </div>

      {/* Actions */}
      <div className="relative z-10 space-y-3">
        <button
          onClick={onCreateWallet}
          className="w-full rounded-2xl bg-accent py-4 text-base font-semibold text-accent-foreground transition-colors hover:bg-accent/90 active:scale-[0.99]"
        >
          Create New Wallet
        </button>

        <button
          onClick={onImportWallet}
          className="w-full rounded-2xl border border-border bg-card/40 py-4 text-base font-semibold text-foreground transition-colors hover:bg-card active:scale-[0.99]"
        >
          Import Existing Wallet
        </button>

        <p className="pt-2 text-center text-xs leading-relaxed text-muted-foreground">
          By continuing, you agree to our{' '}
          <span className="text-accent">Terms of Service</span> &amp;{' '}
          <span className="text-accent">Privacy Policy</span>
        </p>
      </div>
    </div>
  );
}
