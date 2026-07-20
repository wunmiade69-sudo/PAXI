import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, CheckCircle2, AlertTriangle, Loader2, History } from 'lucide-react';
import { toast } from 'sonner';
import { ASSETS, NETWORKS } from '@/lib/wallet/chains';
import { customTokenToAsset, getCustomTokens } from '@/lib/wallet/customTokens';
import { getStoredAddress, getUnlockedMnemonic } from '@/lib/wallet/vault';
import { fetchAssetBalance } from '@/lib/wallet/balances';
import { describeTxError } from '@/lib/wallet/errors';
import {
  WALLET_FEE_BPS,
  executeBridge,
  fetchBridgeQuote,
  isBridgeDestination,
  type BridgeQuote,
} from '@/lib/wallet/bridge';
import { isSwappable } from '@/lib/wallet/swap';
import { addTxRecord, getTxRecords } from '@/lib/wallet/txHistory';
import AssetPickerDrawer from '@/components/AssetPickerDrawer';
import NetworkPickerDrawer from '@/components/NetworkPickerDrawer';
import TransactionAuthSheet from '@/components/TransactionAuthSheet';

type Step = 'form' | 'confirm' | 'approving' | 'bridging' | 'done';

const SLIPPAGE = 0.01; // 1%

/** Cross-chain: pick a source asset on one EVM network, a destination asset on another, bridge. */
export default function BridgePanel() {
  const allAssets = useMemo(() => [...ASSETS, ...getCustomTokens().map(customTokenToAsset)], []);
  const bridgeableAssets = useMemo(() => allAssets.filter(isSwappable), [allAssets]); // same EVM-only requirement as swap
  const fromNetworkIds = useMemo(
    () => Array.from(new Set(bridgeableAssets.map((a) => a.network))),
    [bridgeableAssets]
  );

  const [fromNetworkId, setFromNetworkId] = useState(fromNetworkIds[0] ?? 'ethereum');
  const assetsOnFromNetwork = bridgeableAssets.filter((a) => a.network === fromNetworkId);

  // Every configured network is shown as a destination option, but only EVM ones are selectable -
  // BTC/SOL are visible-but-disabled so it's clear they exist and clear why they're not offered yet.
  const allNetworkIds = Object.keys(NETWORKS);
  const [toNetworkId, setToNetworkId] = useState(
    allNetworkIds.find((id) => id !== fromNetworkId && isBridgeDestination(id)) ?? allNetworkIds[0]
  );
  const assetsOnToNetwork = bridgeableAssets.filter((a) => a.network === toNetworkId);

  const [fromSymbol, setFromSymbol] = useState(assetsOnFromNetwork[0]?.symbol ?? '');
  const [toSymbol, setToSymbol] = useState(assetsOnToNetwork[0]?.symbol ?? '');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<BridgeQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [result, setResult] = useState<{ bridgeHash: string; explorerUrl?: string } | null>(null);
  const [fromBalance, setFromBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);

  const fromAsset = assetsOnFromNetwork.find((a) => a.symbol === fromSymbol) ?? assetsOnFromNetwork[0];
  const toAsset = assetsOnToNetwork.find((a) => a.symbol === toSymbol) ?? assetsOnToNetwork[0];
  const fromNetwork = NETWORKS[fromNetworkId];
  const toNetwork = NETWORKS[toNetworkId];
  const address = getStoredAddress() ?? '';
  const destSupported = isBridgeDestination(toNetworkId);

  const numericAmount = Number(amount);
  const insufficientBalance =
    fromBalance !== null && !isNaN(numericAmount) && numericAmount > 0 && numericAmount > fromBalance;

  // Live balance of the asset being sent, so "Insufficient balance" can be shown
  // up front instead of surfacing a raw RPC revert after Review Bridge.
  useEffect(() => {
    let cancelled = false;
    if (!fromAsset || !address) {
      setFromBalance(null);
      return;
    }
    setBalanceLoading(true);
    fetchAssetBalance(fromAsset, address)
      .then((b) => {
        if (!cancelled) setFromBalance(b);
      })
      .finally(() => {
        if (!cancelled) setBalanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fromAsset, address]);

  useEffect(() => {
    const onNet = bridgeableAssets.filter((a) => a.network === fromNetworkId);
    setFromSymbol(onNet[0]?.symbol ?? '');
    if (toNetworkId === fromNetworkId) {
      const next = allNetworkIds.find((id) => id !== fromNetworkId && isBridgeDestination(id));
      if (next) setToNetworkId(next);
    }
    setAmount('');
    setQuote(null);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromNetworkId]);

  useEffect(() => {
    const onNet = bridgeableAssets.filter((a) => a.network === toNetworkId);
    setToSymbol(onNet[0]?.symbol ?? '');
    setQuote(null);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toNetworkId]);

  useEffect(() => {
    setError('');
    setQuote(null);
    const parsedAmount = Number(amount);
    if (!destSupported) return;
    if (!fromAsset || !toAsset || !amount || isNaN(parsedAmount) || parsedAmount <= 0) return;
    if (!address) {
      setError('Session locked. Please unlock your wallet again.');
      return;
    }
    // Don't burn a quote request on an amount we already know exceeds the balance -
    // show "Insufficient balance" immediately instead (see render below).
    if (fromBalance !== null && parsedAmount > fromBalance) {
      return;
    }
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const q = await fetchBridgeQuote({
          fromNetworkId,
          toNetworkId,
          srcAsset: fromAsset,
          destAsset: toAsset,
          amount,
          userAddress: address,
          slippage: SLIPPAGE,
        });
        setQuote(q);
      } catch (err) {
        setError(describeTxError(err));
      } finally {
        setQuoting(false);
      }
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromSymbol, toSymbol, amount, fromNetworkId, toNetworkId, fromBalance]);

  const setMaxAmount = () => {
    if (fromBalance === null) return;
    const max = fromAsset?.isNative ? Math.max(0, fromBalance - 0.0005) : fromBalance;
    setAmount(max > 0 ? String(max) : '0');
  };

  const handleReview = () => {
    if (insufficientBalance) {
      setError('Insufficient balance for this amount.');
      return;
    }
    if (!quote) {
      setError('Wait for a quote before continuing.');
      return;
    }
    setStep('confirm');
  };

  const handleConfirmBridge = async () => {
    const mnemonic = getUnlockedMnemonic();
    if (!mnemonic || !quote) {
      setError('Session locked. Please unlock your wallet again.');
      setStep('form');
      return;
    }
    setError('');
    setStep('bridging');
    try {
      const res = await executeBridge({
        mnemonic,
        fromNetworkId,
        srcAsset: fromAsset,
        quote,
        userAddress: address,
        onStatus: (status) => setStep(status),
      });
      setResult(res);
      setStep('done');
      toast.success('Bridge transaction broadcast');
      addTxRecord({
        type: 'bridge',
        networkId: fromNetworkId,
        hash: res.bridgeHash,
        explorerUrl: res.explorerUrl,
        fromSymbol: fromAsset.symbol,
        fromAmount: amount,
        toSymbol: toAsset.symbol,
        toAmount: quote.destAmountFormatted,
        toNetworkId,
      });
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
    setStep('form');
  };

  const recentBridges = useMemo(
    () => getTxRecords().filter((r) => r.type === 'bridge').slice(0, 3),
    [step]
  );

  if (fromNetworkIds.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <ArrowDown className="w-10 h-10 text-muted-foreground rotate-90" />
        <p className="text-foreground font-semibold">No bridgeable assets yet</p>
        <p className="text-sm text-muted-foreground max-w-xs">Bridging needs an EVM asset to send. Add a token first.</p>
      </div>
    );
  }

  return (
    <>
    <div className="max-w-md mx-auto w-full px-6 py-6">
      {step === 'form' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">From network</label>
              <NetworkPickerDrawer
                label="From network"
                networks={fromNetworkIds.map((id) => NETWORKS[id])}
                selected={fromNetwork}
                onSelect={setFromNetworkId}
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">To network</label>
              <NetworkPickerDrawer
                label="To network"
                networks={allNetworkIds.map((id) => NETWORKS[id])}
                selected={toNetwork}
                disabledIds={allNetworkIds.filter((id) => id === fromNetworkId || !isBridgeDestination(id))}
                onSelect={setToNetworkId}
              />
            </div>
          </div>

          {!destSupported && (
            <p className="flex items-start gap-1.5 text-xs text-yellow-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Bridging to {toNetwork?.label} isn't offered yet - this wallet doesn't derive a real{' '}
                {toNetwork?.chainType.toUpperCase()} address, so funds sent there would be unrecoverable.
              </span>
            </p>
          )}

          <div className="glass-card space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-muted-foreground">You send</label>
              <span className="text-xs text-muted-foreground">
                {balanceLoading ? (
                  'Balance: …'
                ) : fromBalance !== null ? (
                  <>Balance: {fromBalance.toPrecision(6)} {fromAsset?.symbol}</>
                ) : null}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className={`flex-1 min-w-0 bg-transparent text-2xl outline-none placeholder:text-muted-foreground ${
                  insufficientBalance ? 'text-destructive' : 'text-foreground'
                }`}
              />
              <AssetPickerDrawer
                label="You send"
                assets={assetsOnFromNetwork}
                selected={fromAsset}
                onSelect={(a) => setFromSymbol(a.symbol)}
              />
            </div>
            <div className="flex items-center justify-between pt-0.5">
              {insufficientBalance ? (
                <p className="text-xs text-destructive">Insufficient balance</p>
              ) : (
                <span />
              )}
              {fromBalance !== null && fromBalance > 0 && (
                <div className="flex items-center gap-1.5">
                  {[25, 50, 75].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        const raw = (fromBalance * pct) / 100;
                        const val = fromAsset?.isNative ? Math.max(0, raw - 0.0005 * (pct / 100)) : raw;
                        setAmount(val > 0 ? String(val) : '0');
                      }}
                      className="text-xs text-muted-foreground hover:text-accent hover:bg-accent/10 rounded px-1.5 py-0.5 transition-colors"
                    >
                      {pct}%
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={setMaxAmount}
                    className="text-xs font-semibold text-accent hover:bg-accent/10 rounded px-1.5 py-0.5 transition-colors"
                  >
                    Max
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-center -my-3 relative z-10">
            <div className="bg-secondary border-4 border-background rounded-full p-2">
              <ArrowDown className="w-4 h-4 text-accent" />
            </div>
          </div>

          <div className="glass-card space-y-2">
            <label className="text-xs text-muted-foreground">You receive on {toNetwork?.label ?? '—'}</label>
            <div className="flex items-center gap-3">
              <div className="flex-1 min-w-0 text-2xl text-foreground truncate">
                {quoting ? (
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                ) : quote ? (
                  Number(quote.destAmountFormatted).toPrecision(8)
                ) : (
                  <span className="text-muted-foreground">0.00</span>
                )}
              </div>
              <AssetPickerDrawer
                label="You receive"
                assets={assetsOnToNetwork}
                selected={toAsset}
                onSelect={(a) => setToSymbol(a.symbol)}
              />
            </div>
          </div>

          {quote && (
            <div className="text-xs text-muted-foreground space-y-1 px-1">
              <div className="flex justify-between">
                <span>Estimated time</span>
                <span>~{Math.max(1, Math.round(quote.executionDurationSeconds / 60))} min</span>
              </div>
              <div className="flex justify-between">
                <span>Wallet fee ({(WALLET_FEE_BPS / 100).toFixed(2)}%)</span>
                <span>
                  {quote.feeAmountFormatted} {fromAsset.symbol}
                </span>
              </div>
              {quote.routeNames.length > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="shrink-0">Routed via</span>
                  <span className="text-right">{quote.routeNames.join(', ')}</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <button
            onClick={handleReview}
            disabled={!quote || quoting || !destSupported || insufficientBalance}
            className="w-full bg-accent hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
          >
            {insufficientBalance ? 'Insufficient balance' : 'Review Bridge'}
          </button>

          <p className="text-xs text-muted-foreground text-center">
            Aggregated across multiple bridges for the best route. Wallet fee: {(WALLET_FEE_BPS / 100).toFixed(2)}%.
            Slippage tolerance: {(SLIPPAGE * 100).toFixed(1)}%.
          </p>

          {recentBridges.length > 0 && (
            <div className="pt-2">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                <History className="w-3.5 h-3.5" />
                Recent bridges
              </div>
              <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
                {recentBridges.map((r) => (
                  <a
                    key={r.id}
                    href={r.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between px-4 py-3 hover:bg-foreground/5 transition-colors"
                  >
                    <span className="text-sm text-foreground">
                      {r.fromAmount} {r.fromSymbol} ({NETWORKS[r.networkId]?.label}) → {r.toAmount} {r.toSymbol} (
                      {NETWORKS[r.toNetworkId ?? '']?.label})
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 pl-2">
                      {new Date(r.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {step === 'confirm' && quote && (
        <div className="space-y-4">
          <div className="glass-card space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">You send</span>
              <span className="text-foreground font-semibold">
                {amount} {fromAsset.symbol} ({fromNetwork.label})
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">You receive (estimated)</span>
              <span className="text-foreground font-semibold">
                {quote.destAmountFormatted} {toAsset.symbol} ({toNetwork?.label})
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Minimum received</span>
              <span className="text-foreground">
                {quote.destAmountMinFormatted} {toAsset.symbol}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Estimated time</span>
              <span className="text-foreground">~{Math.max(1, Math.round(quote.executionDurationSeconds / 60))} min</span>
            </div>
            {quote.routeNames.length > 0 && (
              <div className="flex justify-between text-sm gap-2">
                <span className="text-muted-foreground shrink-0">Routed via</span>
                <span className="text-foreground text-right">{quote.routeNames.join(', ')}</span>
              </div>
            )}
            <div className="flex justify-between text-sm border-t border-border pt-3">
              <span className="text-muted-foreground">Wallet fee ({(WALLET_FEE_BPS / 100).toFixed(2)}%)</span>
              <span className="text-foreground">
                {quote.feeAmountFormatted} {fromAsset.symbol}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-4">
            <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
            <p className="text-sm text-yellow-300">
              This is a real cross-chain transfer - it can't be reversed. It can take a few minutes to arrive on{' '}
              {toNetwork?.label}. The wallet fee is taken automatically; you don't send it separately.
            </p>
          </div>

          {error && (
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <button
            onClick={() => setShowAuthGate(true)}
            className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
          >
            Confirm &amp; Bridge
          </button>
          <button
            onClick={() => setStep('form')}
            className="w-full bg-secondary hover:bg-muted text-foreground font-semibold py-3 rounded-lg transition-colors"
          >
            Edit
          </button>
        </div>
      )}

      {(step === 'approving' || step === 'bridging') && (
        <div className="text-center py-16">
          <div className="animate-spin w-10 h-10 border-4 border-accent border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-muted-foreground">
            {step === 'approving' ? `Approving ${fromAsset.symbol} for bridging...` : 'Broadcasting bridge transaction...'}
          </p>
        </div>
      )}

      {step === 'done' && result && (
        <div className="text-center py-8 space-y-4">
          <CheckCircle2 className="w-16 h-16 text-accent mx-auto" />
          <h2 className="text-2xl font-bold text-foreground">Bridge Sent</h2>
          <p className="text-xs font-mono text-accent break-all">{result.bridgeHash}</p>
          {result.explorerUrl && (
            <a href={result.explorerUrl} target="_blank" rel="noreferrer" className="text-accent underline text-sm block">
              View on explorer
            </a>
          )}
          <p className="text-xs text-muted-foreground">
            Funds usually arrive on the destination network within a few minutes.
          </p>
          <button
            onClick={resetForm}
            className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors mt-4"
          >
            Done
          </button>
        </div>
      )}
    </div>

    <TransactionAuthSheet
      open={showAuthGate}
      actionLabel={`Bridge ${amount} ${fromSymbol} to ${NETWORKS[toNetworkId]?.label ?? toNetworkId}`}
      onSuccess={() => {
        setShowAuthGate(false);
        handleConfirmBridge();
      }}
      onCancel={() => setShowAuthGate(false)}
    />
    </>
  );
}
