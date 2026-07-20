import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { getUnlockedMnemonic } from '@/lib/wallet/vault';
import { getAddressForChainType } from '@/lib/wallet/engine';
import { fetchBitcoinBalance } from '@/lib/wallet/bitcoin';
import { describeTxError } from '@/lib/wallet/errors';
import {
  THORCHAIN_DEST_ASSETS,
  getThorchainSwapQuote,
  executeThorchainSwap,
  pollThorchainSwapStatus,
  type ThorchainQuote,
  type ThorchainSwapStatus,
} from '@/lib/wallet/thorchain';

type Step = 'form' | 'confirm' | 'sending' | 'tracking' | 'done';

/**
 * Cross-chain BTC -> (ETH/BSC/etc) swap via THORChain - a genuinely
 * different mechanism from same-chain Swap (see thorchain.ts header),
 * so this is its own panel rather than bolted onto SwapPanel's same-chain
 * assumptions.
 */
export default function ThorchainSwapPanel() {
  const mnemonic = getUnlockedMnemonic();
  const btcAddress = mnemonic ? getAddressForChainType(mnemonic, 'btc') : null;
  const evmAddress = mnemonic ? getAddressForChainType(mnemonic, 'evm') : null;

  const [destAssetId, setDestAssetId] = useState(THORCHAIN_DEST_ASSETS[0].thorId);
  const [destinationAddress, setDestinationAddress] = useState(evmAddress ?? '');
  const [amount, setAmount] = useState('');
  const [btcBalance, setBtcBalance] = useState<number | null>(null);
  const [quote, setQuote] = useState<ThorchainQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ hash: string; explorerUrl?: string } | null>(null);
  const [swapStatus, setSwapStatus] = useState<ThorchainSwapStatus>('pending');

  const destAsset = THORCHAIN_DEST_ASSETS.find((a) => a.thorId === destAssetId) ?? THORCHAIN_DEST_ASSETS[0];

  useEffect(() => {
    if (!btcAddress) return;
    fetchBitcoinBalance(btcAddress).then(setBtcBalance);
  }, [btcAddress]);

  // Debounced quote fetch.
  useEffect(() => {
    setQuote(null);
    setError('');
    const parsed = Number(amount);
    if (!amount || isNaN(parsed) || parsed <= 0 || !destinationAddress) return;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const q = await getThorchainSwapQuote({ destAsset, destinationAddress, amountBtc: amount });
        setQuote(q);
      } catch (err) {
        setError(describeTxError(err));
      } finally {
        setQuoting(false);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [amount, destAssetId, destinationAddress]);

  // Poll for completion once broadcast, while the "tracking" screen is showing.
  useEffect(() => {
    if (step !== 'tracking' || !result) return;
    const interval = setInterval(async () => {
      const status = await pollThorchainSwapStatus(result.hash);
      setSwapStatus(status);
      if (status === 'completed') {
        setStep('done');
        clearInterval(interval);
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [step, result]);

  const insufficientBalance = btcBalance !== null && Number(amount) > btcBalance;

  const handleConfirm = async () => {
    if (!mnemonic || !quote) {
      setError('Unlock your wallet and get a quote first.');
      return;
    }
    setStep('sending');
    setError('');
    try {
      const res = await executeThorchainSwap({ mnemonic, quote });
      setResult(res);
      setStep('tracking');
      toast.success('Bitcoin sent to THORChain - swap in progress');
    } catch (err) {
      setError(describeTxError(err));
      setStep('confirm');
    }
  };

  const resetForm = () => {
    setAmount('');
    setQuote(null);
    setResult(null);
    setError('');
    setSwapStatus('pending');
    setStep('form');
  };

  if (!btcAddress) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <AlertTriangle className="w-10 h-10 text-muted-foreground" />
        <p className="text-foreground font-semibold">Unlock your wallet</p>
        <p className="text-sm text-muted-foreground max-w-xs">Your Bitcoin address is needed to swap from BTC.</p>
      </div>
    );
  }

  if (step === 'tracking' || step === 'done') {
    return (
      <div className="max-w-md mx-auto w-full px-6 py-10 text-center space-y-4">
        {step === 'done' ? (
          <CheckCircle2 className="w-14 h-14 text-accent mx-auto" />
        ) : (
          <Clock className="w-14 h-14 text-amber-400 mx-auto" />
        )}
        <h2 className="text-lg font-bold text-foreground">
          {step === 'done' ? 'Swap complete' : 'Swap in progress'}
        </h2>
        <p className="text-sm text-muted-foreground">
          {step === 'done'
            ? `Your ${destAsset.label} should be in your wallet now.`
            : `THORChain is processing your deposit (status: ${swapStatus}). This can take several minutes - safe to close this screen and check back.`}
        </p>
        {result?.explorerUrl && (
          <a href={result.explorerUrl} target="_blank" rel="noreferrer" className="text-xs text-accent underline break-all">
            View Bitcoin transaction
          </a>
        )}
        <button
          onClick={resetForm}
          className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors mt-4"
        >
          Done
        </button>
      </div>
    );
  }

  if (step === 'confirm' && quote) {
    return (
      <div className="max-w-md mx-auto w-full px-6 py-6 space-y-5">
        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">You send</span>
            <span className="text-foreground font-semibold">{amount} BTC</span>
          </div>
          <div className="flex justify-center">
            <ArrowRight className="w-4 h-4 text-muted-foreground" />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">You receive (est.)</span>
            <span className="text-foreground font-semibold">
              {quote.expectedAmountOutFormatted} {destAsset.label}
            </span>
          </div>
          {quote.totalFeesUsd && (
            <div className="flex items-center justify-between text-xs pt-2 border-t border-border">
              <span className="text-muted-foreground">THORChain network fee</span>
              <span className="text-foreground">~${quote.totalFeesUsd}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Destination address</span>
            <span className="text-foreground font-mono break-all text-right max-w-[60%]">{destinationAddress}</span>
          </div>
        </div>

        {quote.warning && (
          <p className="flex items-start gap-1.5 text-xs text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            {quote.warning}
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          This sends a real, irreversible Bitcoin transaction to THORChain's vault. Double-check the destination
          address - it must be a real address on {destAsset.label.split('(')[0].trim()} that you control.
        </p>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={() => setStep('form')}
            className="flex-1 bg-secondary text-muted-foreground font-semibold text-sm py-3 rounded-lg"
          >
            Back
          </button>
          <button
            onClick={handleConfirm}
            className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
          >
            Confirm Swap
          </button>
        </div>
      </div>
    );
  }

  if (step === 'sending') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-16">
        <Loader2 className="w-8 h-8 text-accent animate-spin" />
        <p className="text-sm text-muted-foreground">Broadcasting Bitcoin transaction…</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto w-full px-6 py-6 space-y-5">
      <div className="glass-card p-4 space-y-1.5">
        <p className="text-sm text-foreground font-medium">Swap BTC cross-chain via THORChain</p>
        <p className="text-xs text-muted-foreground">
          Real Bitcoin, no wrapping - THORChain's decentralized vaults handle the swap. Takes longer than a same-chain
          swap (Bitcoin confirmations + THORChain processing).
        </p>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground px-1">
          You send (BTC balance: {btcBalance !== null ? btcBalance.toFixed(6) : '…'})
        </p>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.001"
          inputMode="decimal"
          className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground outline-none focus:border-accent/50"
        />
        {insufficientBalance && <p className="text-xs text-destructive">Insufficient BTC balance.</p>}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground px-1">You receive</p>
        <select
          value={destAssetId}
          onChange={(e) => setDestAssetId(e.target.value)}
          className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground outline-none focus:border-accent/50"
        >
          {THORCHAIN_DEST_ASSETS.map((a) => (
            <option key={a.thorId} value={a.thorId}>
              {a.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground px-1">Destination address</p>
        <input
          value={destinationAddress}
          onChange={(e) => setDestinationAddress(e.target.value)}
          placeholder="0x..."
          className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground font-mono outline-none focus:border-accent/50"
        />
        <p className="text-[11px] text-muted-foreground">
          Defaults to your own Paxi wallet address on that chain - change only if sending elsewhere.
        </p>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <button
        onClick={() => quote && setStep('confirm')}
        disabled={!quote || quoting || insufficientBalance}
        className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
      >
        {quoting ? 'Getting quote…' : quote ? 'Review Swap' : 'Enter an amount'}
      </button>
    </div>
  );
}
