import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, ArrowLeftRight, CheckCircle2, AlertTriangle, Loader2, History } from 'lucide-react';
import { toast } from 'sonner';
import { ASSETS, NETWORKS } from '@/lib/wallet/chains';
import { customTokenToAsset, getCustomTokens } from '@/lib/wallet/customTokens';
import { getStoredAddress, getUnlockedMnemonic } from '@/lib/wallet/vault';
import { fetchAssetBalance } from '@/lib/wallet/balances';
import { describeTxError } from '@/lib/wallet/errors';
import { addTxRecord, getTxRecords } from '@/lib/wallet/txHistory';
import AssetPickerDrawer from '@/components/AssetPickerDrawer';
import NetworkPickerDrawer from '@/components/NetworkPickerDrawer';
import {
  WALLET_FEE_BPS,
  executeSwap,
  fetchSwapQuote,
  isSwappable,
  type SwapQuote,
} from '@/lib/wallet/swap';
import { isSolanaSwappable, getSolanaSwapQuote, executeSolanaSwap } from '@/lib/wallet/jupiterSwap';
import { getAddressForChainType } from '@/lib/wallet/engine';
import TransactionAuthSheet from '@/components/TransactionAuthSheet';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { SecurityStatusBadge, PaxiShieldPanel } from '@/components/PaxiShieldPanel';

type Step = 'form' | 'confirm' | 'approving' | 'swapping' | 'done';

const SLIPPAGE_BPS = 100; // 1% - user is guaranteed at least this much of the quoted amount

/** Same-chain swap: asset picker, live multi-DEX quote, confirm, execute. Rendered inside TradeScreen's "Swap" tab. */
export default function SwapPanel() {
  const allAssets = useMemo(() => [...ASSETS, ...getCustomTokens().map(customTokenToAsset)], []);
  const swappableAssets = useMemo(
    () => allAssets.filter((a) => isSwappable(a) || isSolanaSwappable(a)),
    [allAssets]
  );
  const networkIds = useMemo(
    () => Array.from(new Set(swappableAssets.map((a) => a.network))),
    [swappableAssets]
  );

  const [networkId, setNetworkId] = useState(networkIds[0] ?? 'ethereum');
  const assetsOnNetwork = swappableAssets.filter((a) => a.network === networkId);

  const [fromSymbol, setFromSymbol] = useState(assetsOnNetwork[0]?.symbol ?? '');
  const [toSymbol, setToSymbol] = useState(assetsOnNetwork[1]?.symbol ?? assetsOnNetwork[0]?.symbol ?? '');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [result, setResult] = useState<{ swapHash: string; explorerUrl?: string } | null>(null);
  const [fromBalance, setFromBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);

  const fromAsset = assetsOnNetwork.find((a) => a.symbol === fromSymbol) ?? assetsOnNetwork[0];
  const toAsset = assetsOnNetwork.find((a) => a.symbol === toSymbol) ?? assetsOnNetwork[1] ?? assetsOnNetwork[0];
  const network = NETWORKS[networkId];
  const address = getStoredAddress() ?? '';
  const isSol = network.chainType === 'sol';
  const mnemonicForBalance = getUnlockedMnemonic();
  const solAddress = isSol && mnemonicForBalance ? getAddressForChainType(mnemonicForBalance, 'sol') : null;

  const numericAmount = Number(amount);
  const insufficientBalance =
    fromBalance !== null && !isNaN(numericAmount) && numericAmount > 0 && numericAmount > fromBalance;

  // Live balance of whatever's in the "You pay" field, so the wallet can say
  // "Insufficient balance" up front instead of letting an on-chain revert do it.
  useEffect(() => {
    let cancelled = false;
    if (!fromAsset || (!address && !solAddress)) {
      setFromBalance(null);
      return;
    }
    setBalanceLoading(true);
    fetchAssetBalance(fromAsset, address, solAddress ?? undefined)
      .then((b) => {
        if (!cancelled) setFromBalance(b);
      })
      .finally(() => {
        if (!cancelled) setBalanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fromAsset, address, solAddress]);

  // Network changed -> reset asset pickers to that network's first two assets.
  useEffect(() => {
    const onNet = swappableAssets.filter((a) => a.network === networkId);
    setFromSymbol(onNet[0]?.symbol ?? '');
    setToSymbol(onNet[1]?.symbol ?? onNet[0]?.symbol ?? '');
    setAmount('');
    setQuote(null);
    setError('');
  }, [networkId, swappableAssets]);

  // Debounced quote fetch whenever the trade inputs change.
  useEffect(() => {
    setError('');
    setQuote(null);
    const parsedAmount = Number(amount);
    if (!fromAsset || !toAsset || fromAsset.symbol === toAsset.symbol || !amount || isNaN(parsedAmount) || parsedAmount <= 0) {
      return;
    }
    if (!address && !solAddress) {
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
        const q = isSol
          ? await getSolanaSwapQuote({
              fromAsset,
              toAsset,
              amount,
              slippageBps: SLIPPAGE_BPS,
            })
          : await fetchSwapQuote({
              networkId,
              srcAsset: fromAsset,
              destAsset: toAsset,
              amount,
              userAddress: address,
              slippageBps: SLIPPAGE_BPS,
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
  }, [fromSymbol, toSymbol, amount, networkId, fromBalance]);

  const flipAssets = () => {
    setFromSymbol(toAsset.symbol);
    setToSymbol(fromAsset.symbol);
    setAmount('');
    setQuote(null);
  };

  const setMaxAmount = () => {
    if (fromBalance === null) return;
    // Native coin needs a sliver left for gas, otherwise the swap would revert anyway.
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

  const handleConfirmSwap = async () => {
    const mnemonic = getUnlockedMnemonic();
    if (!mnemonic || !quote) {
      setError('Session locked. Please unlock your wallet again.');
      setStep('form');
      return;
    }
    setError('');
    setStep('swapping');
    try {
      const res = isSol
        ? await executeSolanaSwap({ mnemonic, quote, toAsset })
        : await executeSwap({
            mnemonic,
            networkId,
            srcAsset: fromAsset,
            destAsset: toAsset,
            quote,
            slippageBps: SLIPPAGE_BPS,
            userAddress: address,
            onStatus: (status) => setStep(status),
          });
      setResult(res);
      setStep('done');
      toast.success('Swap broadcast');
      addTxRecord({
        type: 'swap',
        networkId,
        hash: res.swapHash,
        explorerUrl: res.explorerUrl,
        fromSymbol: fromAsset.symbol,
        fromAmount: amount,
        toSymbol: toAsset.symbol,
        toAmount: quote.destAmountFormatted,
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

  const recentSwaps = useMemo(
    () => getTxRecords().filter((r) => r.type === 'swap').slice(0, 3),
    [step] // re-read right after a swap completes (step flips to 'done')
  );

  if (swappableAssets.length < 2) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <ArrowLeftRight className="w-10 h-10 text-muted-foreground" />
        <p className="text-foreground font-semibold">Not enough swappable assets yet</p>
        <p className="text-sm text-muted-foreground max-w-xs">
          Swaps need at least two assets on the same network (EVM or Solana). Add a token first.
        </p>
      </div>
    );
  }

  return (
    <>
    <div className="max-w-md mx-auto w-full px-6 py-6">
      {step === 'form' && (
          <div className="space-y-4">
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">Network</label>
              <NetworkPickerDrawer
                label="Choose network"
                networks={networkIds.map((id) => NETWORKS[id])}
                selected={NETWORKS[networkId]}
                onSelect={setNetworkId}
              />
            </div>

            <div className="glass-card space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-muted-foreground">You pay</label>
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
                  label="You pay"
                  assets={assetsOnNetwork}
                  selected={fromAsset}
                  disabledSymbol={toSymbol}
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
              <button
                onClick={flipAssets}
                className="bg-secondary border-4 border-background rounded-full p-2 hover:bg-muted hover:rotate-180 transition-all duration-300"
                aria-label="Flip assets"
              >
                <ArrowDownUp className="w-4 h-4 text-accent" />
              </button>
            </div>

            <div className="glass-card space-y-2">
              <label className="text-xs text-muted-foreground">You receive</label>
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
                  assets={assetsOnNetwork}
                  selected={toAsset}
                  disabledSymbol={fromSymbol}
                  onSelect={(a) => setToSymbol(a.symbol)}
                />
              </div>
            </div>

            {quote && (
              <div className="text-xs text-muted-foreground space-y-1 px-1">
                <div className="flex justify-between">
                  <span>Rate</span>
                  <span>
                    1 {fromAsset.symbol} ≈ {quote.rate.toPrecision(6)} {toAsset.symbol}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Wallet fee ({(WALLET_FEE_BPS / 100).toFixed(2)}%)</span>
                  <span>
                    {quote.feeAmountFormatted} {(isSol ? toAsset : fromAsset).symbol}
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
              disabled={!quote || quoting || insufficientBalance}
              className="w-full bg-accent hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
            >
              {insufficientBalance ? 'Insufficient balance' : 'Review Swap'}
            </button>

            <p className="text-xs text-muted-foreground text-center">
              Routed across many DEXs for the best price. Wallet fee: {(WALLET_FEE_BPS / 100).toFixed(2)}%. Slippage
              tolerance: {(SLIPPAGE_BPS / 100).toFixed(1)}%.
            </p>

            {recentSwaps.length > 0 && (
              <div className="pt-2">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                  <History className="w-3.5 h-3.5" />
                  Recent swaps
                </div>
                <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
                  {recentSwaps.map((r) => (
                    <a
                      key={r.id}
                      href={r.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between px-4 py-3 hover:bg-foreground/5 transition-colors"
                    >
                      <span className="text-sm text-foreground">
                        {r.fromAmount} {r.fromSymbol} → {r.toAmount} {r.toSymbol}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(r.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(step === 'approving' || step === 'swapping') && (
          <div className="text-center py-16">
            <div className="animate-spin w-10 h-10 border-4 border-accent border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-muted-foreground">
              {step === 'approving' ? `Approving ${fromAsset.symbol} for swapping...` : 'Broadcasting swap...'}
            </p>
          </div>
        )}

        {step === 'done' && result && (
          <div className="text-center py-8 space-y-4">
            <CheckCircle2 className="w-16 h-16 text-accent mx-auto" />
            <h2 className="text-2xl font-bold text-foreground">Swap Sent</h2>
            <p className="text-xs font-mono text-accent break-all">{result.swapHash}</p>
            {result.explorerUrl && (
              <a href={result.explorerUrl} target="_blank" rel="noreferrer" className="text-accent underline text-sm block">
                View on explorer
              </a>
            )}
            <button
              onClick={resetForm}
              className="w-full bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors mt-4"
            >
              Done
            </button>
          </div>
        )}
    </div>

    <Drawer open={step === 'confirm' && !!quote} onOpenChange={(open) => !open && setStep('form')}>
      <DrawerContent className="max-h-[92vh]">
        <DrawerHeader className="text-left pb-2">
          <div className="flex items-center justify-between">
            <DrawerTitle>Swap Preview</DrawerTitle>
            {quote && <SecurityStatusBadge network={toAsset.network} contractAddress={toAsset.contractAddress} isNative={toAsset.isNative} />}
          </div>
        </DrawerHeader>

        {quote && (
          <div className="overflow-y-auto px-4 pb-6 space-y-4">
            <div className="glass-card p-4 space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">You Pay</p>
                <p className="text-xl font-bold text-foreground">
                  {amount} {fromAsset.symbol}
                </p>
              </div>
              <div className="flex justify-center">
                <ArrowDownUp className="w-4 h-4 text-muted-foreground" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">You Receive</p>
                <p className="text-xl font-bold text-foreground">
                  {quote.destAmountFormatted} {toAsset.symbol}
                </p>
              </div>
            </div>

            <div className="glass-card p-4 space-y-2.5 text-sm">
              <Row label="Rate" value={`1 ${fromAsset.symbol} = ${quote.rate.toFixed(6)} ${toAsset.symbol}`} />
              <Row label="Minimum Received" value={`${quote.destAmountMinFormatted} ${toAsset.symbol}`} />
              <Row label="Slippage" value={`${(SLIPPAGE_BPS / 100).toFixed(1)}%`} />
              <Row label="PAXI Wallet Fee" value={`${(WALLET_FEE_BPS / 100).toFixed(2)}%`} />
              {quote.gasCostEstimate && <Row label="Gas Fee" value={`${quote.gasCostEstimate} ${network.nativeSymbol}`} />}
              {quote.routeNames.length > 0 && (
                <div className="pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground mb-1.5">Route</p>
                  <p className="text-foreground font-medium">
                    {fromAsset.symbol} {quote.routeNames.map((r) => `→ ${r}`).join(' ')} → {toAsset.symbol}
                  </p>
                </div>
              )}
            </div>

            <PaxiShieldPanel network={toAsset.network} contractAddress={toAsset.contractAddress} isNative={toAsset.isNative} />

            <div className="flex items-start gap-2.5 bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
              <p className="text-xs text-yellow-300">
                This is a real on-chain swap - it can't be reversed. The wallet fee is taken automatically as part of
                the swap.
              </p>
            </div>

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => setStep('form')}
                className="flex-1 bg-secondary hover:bg-muted text-foreground font-semibold py-3 rounded-lg transition-colors"
              >
                Reject
              </button>
              <button
                onClick={() => setShowAuthGate(true)}
                className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
              >
                Swap
              </button>
            </div>
          </div>
        )}
      </DrawerContent>
    </Drawer>

    <TransactionAuthSheet
      open={showAuthGate}
      actionLabel={`Swap ${amount} ${fromSymbol} → ${toSymbol}`}
      onSuccess={() => {
        setShowAuthGate(false);
        handleConfirmSwap();
      }}
      onCancel={() => setShowAuthGate(false)}
    />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground font-medium">{value}</span>
    </div>
  );
}
