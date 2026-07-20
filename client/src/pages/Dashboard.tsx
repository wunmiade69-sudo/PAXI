import { useEffect, useState } from 'react';
import { Copy, Send, ArrowDownToLine, RefreshCw, Eye, EyeOff, ArrowLeftRight, CreditCard, Check, Plus, TrendingUp, TrendingDown, BadgeCheck } from 'lucide-react';
import { useCountUp } from '@/hooks/useCountUp';
import { trpc } from '@/lib/trpc';
import { toast } from 'sonner';
import { getStoredAddress, getUnlockedMnemonic } from '@/lib/wallet/vault';
import { getAddressForChainType } from '@/lib/wallet/engine';
import { fetchAllBalancesStreaming, type AssetBalance } from '@/lib/wallet/balances';
import { ASSETS, assetKey, NETWORKS, type AssetConfig } from '@/lib/wallet/chains';
import { customTokenToAsset, getCustomTokens, removeCustomToken } from '@/lib/wallet/customTokens';
import { getTxRecords, type TxRecord } from '@/lib/wallet/txHistory';
import { getHistoryStaleWhileRevalidate } from '@/lib/wallet/txIndexer';
import { useDepositNotifications } from '@/lib/wallet/depositNotifications';
import TransactionList from '@/components/TransactionList';
import BottomNav, { type NavTab } from '@/components/BottomNav';
import SwipeToRemove from '@/components/SwipeToRemove';
import PaxiLogo from '@/components/PaxiLogo';

const HIDE_BALANCE_KEY = 'paxi-hide-balance';
const MASK = '••••••';

interface DashboardProps {
  onSend: () => void;
  onReceive: () => void;
  onAddToken: () => void;
  onSelectAsset: (asset: AssetConfig, balance: AssetBalance | undefined) => void;
  onNavigate: (tab: NavTab) => void;
}

export default function Dashboard({ onSend, onReceive, onAddToken, onSelectAsset, onNavigate }: DashboardProps) {
  const [walletAddress, setWalletAddress] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'portfolio' | 'history'>('portfolio');
  const [balances, setBalances] = useState<Record<string, AssetBalance>>({});
  const [loadingSymbols, setLoadingSymbols] = useState<Set<string>>(new Set());
  const [hideBalance, setHideBalance] = useState(() => localStorage.getItem(HIDE_BALANCE_KEY) === 'true');
  const [txRecords, setTxRecords] = useState<TxRecord[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  // Bumped after removing a custom token - localStorage is the source of
  // truth for custom tokens (read fresh in the render below), this just
  // forces React to re-render and pick up the change.
  const [, setCustomTokenVersion] = useState(0);

  const address = getStoredAddress();
  useDepositNotifications(address);

  const toggleHideBalance = () => {
    setHideBalance((prev) => {
      const next = !prev;
      localStorage.setItem(HIDE_BALANCE_KEY, String(next));
      return next;
    });
  };

  useEffect(() => {
    if (address) setWalletAddress(address);
  }, [address]);

  const loadBalances = async () => {
    if (!address) return;
    const allAssets = [...ASSETS, ...getCustomTokens().map(customTokenToAsset)];
    setLoadingSymbols(new Set(allAssets.map(assetKey)));
    const mnemonic = getUnlockedMnemonic();
    const solAddress = mnemonic ? (getAddressForChainType(mnemonic, 'sol') ?? undefined) : undefined;
    const btcAddress = mnemonic ? (getAddressForChainType(mnemonic, 'btc') ?? undefined) : undefined;
    try {
      await fetchAllBalancesStreaming(
        address,
        (result) => {
          setBalances((prev) => ({ ...prev, [assetKey(result.asset)]: result }));
          setLoadingSymbols((prev) => {
            const next = new Set(prev);
            next.delete(assetKey(result.asset));
            return next;
          });
        },
        solAddress,
        btcAddress
      );
    } catch {
      toast.error('Could not refresh balances. Check your connection.');
      setLoadingSymbols(new Set());
    }
  };

  const handleRemoveToken = (asset: AssetConfig) => {
    if (!asset.contractAddress) return;
    removeCustomToken(asset.contractAddress, asset.network);
    setBalances((prev) => {
      const next = { ...prev };
      delete next[assetKey(asset)];
      return next;
    });
    setCustomTokenVersion((v) => v + 1);
    toast.success(`${asset.symbol} removed`);
  };

  useEffect(() => {
    loadBalances();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  const balanceList = Object.values(balances);
  const isLoading = loadingSymbols.size > 0;

  // Fetched once for the whole list rather than per-asset - a query per row
  // would mean dozens of requests just to show a checkmark.
  const { data: verifiedListings } = trpc.listings.listVerified.useQuery();
  const verifiedKeys = new Set(
    (verifiedListings ?? []).map((l) => `${l.network}:${l.contractAddress.toLowerCase()}`)
  );
  const isAssetVerified = (asset: AssetConfig) => {
    if (!asset.contractAddress) return false;
    return verifiedKeys.has(`${asset.network}:${asset.contractAddress.toLowerCase()}`);
  };

  const portfolioValue = balanceList.reduce((total, b) => {
    if (b.balance == null || b.usdPrice == null) return total;
    return total + b.balance * b.usdPrice;
  }, 0);

  // Weighted 24h change: reconstruct what the portfolio was worth 24h ago
  // per-asset (today's value / (1 + change%)), then compare totals - so an
  // asset that's a bigger share of the portfolio moves the number more,
  // same as how a real portfolio's % change works.
  const portfolioValue24hAgo = balanceList.reduce((total, b) => {
    if (b.balance == null || b.usdPrice == null) return total;
    const valueToday = b.balance * b.usdPrice;
    const changeFraction = (b.change24h ?? 0) / 100;
    const valueYesterday = changeFraction !== -1 ? valueToday / (1 + changeFraction) : valueToday;
    return total + valueYesterday;
  }, 0);
  const portfolioChangePercent =
    portfolioValue24hAgo > 0 ? ((portfolioValue - portfolioValue24hAgo) / portfolioValue24hAgo) * 100 : 0;

  const setActiveTabChecked = (tab: 'portfolio' | 'history') => {
    if (tab === 'history') {
      setTxRecords(getTxRecords()); // instant paint from local log
      if (address) {
        const cached = getHistoryStaleWhileRevalidate(address, (fresh) => {
          setTxRecords(fresh.records);
          setIsHistoryLoading(false);
        });
        if (cached.length > 0) setTxRecords(cached); // cache beats the bare local log if we have it
        else setIsHistoryLoading(true);
      }
    }
    setActiveTab(tab);
  };

  const handleCopyAddress = () => {
    navigator.clipboard.writeText(walletAddress);
    setIsCopied(true);
    toast.success('Wallet address copied!');
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Header */}
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PaxiLogo size={30} />
            <h1 className="text-xl font-bold tracking-tight">
              <span className="text-accent">PAXI</span> <span className="text-foreground/90">Wallet</span>
            </h1>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-md mx-auto px-6 py-8">
        {/* Portfolio Card */}
        <div className="glass-card mb-8 animate-fade-in relative overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              background:
                'radial-gradient(circle at 15% 0%, var(--accent) 0%, transparent 45%), radial-gradient(circle at 100% 100%, var(--accent) 0%, transparent 35%)',
              opacity: 0.12,
            }}
          />
          <div className="relative">
            <div className="flex items-center justify-between mb-2">
              <p className="text-muted-foreground text-sm">Total Portfolio</p>
              <div className="flex items-center gap-3">
                <button
                  onClick={toggleHideBalance}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  title={hideBalance ? 'Show balance' : 'Hide balance'}
                  aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                >
                  {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  onClick={loadBalances}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  title="Refresh"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            <div className="flex items-end gap-3 mb-6">
              <PortfolioValue hidden={hideBalance} loading={isLoading && balanceList.length === 0} value={portfolioValue} />
              {!hideBalance && !(isLoading && balanceList.length === 0) && portfolioValue > 0 && (
                <span
                  className={`flex items-center gap-1 text-sm font-semibold mb-1.5 ${
                    portfolioChangePercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {portfolioChangePercent >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {portfolioChangePercent >= 0 ? '+' : ''}
                  {portfolioChangePercent.toFixed(2)}% Today
                </span>
              )}
            </div>

          {/* Wallet Address */}
          <div className="bg-secondary/50 rounded-lg p-3 mb-4">
            <p className="text-xs text-muted-foreground mb-1">Wallet Address (EVM)</p>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-mono text-accent truncate">{walletAddress}</p>
              <button
                onClick={handleCopyAddress}
                className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              >
                {isCopied ? <Check className="w-4 h-4 text-accent" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={onSend}
              className="bg-accent/20 hover:bg-accent/30 border border-accent/50 rounded-lg py-3 text-xs font-semibold text-accent transition-colors flex flex-col items-center gap-1"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
            <button
              onClick={onReceive}
              className="bg-accent/20 hover:bg-accent/30 border border-accent/50 rounded-lg py-3 text-xs font-semibold text-accent transition-colors flex flex-col items-center gap-1"
            >
              <ArrowDownToLine className="w-4 h-4" />
              Receive
            </button>
            <button
              onClick={() => onNavigate('trade')}
              className="bg-accent/20 hover:bg-accent/30 border border-accent/50 rounded-lg py-3 text-xs font-semibold text-accent transition-colors flex flex-col items-center gap-1"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Swap
            </button>
            <button className="bg-muted/50 border border-border rounded-lg py-3 text-xs font-semibold text-foreground/80 cursor-not-allowed flex flex-col items-center gap-1">
              <CreditCard className="w-4 h-4" />
              Buy
            </button>
          </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between mb-6 border-b border-foreground/5">
          <div className="flex gap-4">
            <button
              onClick={() => setActiveTabChecked('portfolio')}
              className={`pb-3 px-2 text-sm font-semibold transition-colors ${
                activeTab === 'portfolio' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Assets
            </button>
            <button
              onClick={() => setActiveTabChecked('history')}
              className={`pb-3 px-2 text-sm font-semibold transition-colors ${
                activeTab === 'history' ? 'text-accent border-b-2 border-accent' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              History
            </button>
          </div>
          {activeTab === 'portfolio' && (
            <button
              onClick={onAddToken}
              className="flex items-center gap-1 text-xs font-medium text-accent hover:text-accent/80 transition-colors pb-3 px-2"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Token
            </button>
          )}
        </div>

        {/* Assets Tab */}
        {activeTab === 'portfolio' && (
          <div className="space-y-3 animate-fade-in">
            {isLoading && balanceList.length === 0
              ? Array.from({ length: 5 }).map((_, i) => <AssetRowSkeleton key={i} delay={i * 60} />)
              : (() => {
              const customTokens = getCustomTokens();
              const customKeys = new Set(customTokens.map((t) => assetKey(customTokenToAsset(t))));
              const allAssets = [...ASSETS, ...customTokens.map(customTokenToAsset)];
              return allAssets.map((asset, i) => {
                const b = balances[assetKey(asset)];
                const stillLoading = loadingSymbols.has(assetKey(asset));
                const isRemovable = customKeys.has(assetKey(asset));
                const usdValue = b?.balance != null && b?.usdPrice != null ? b.balance * b.usdPrice : null;
                return (
                  <SwipeToRemove key={assetKey(asset)} disabled={!isRemovable} onRemove={() => handleRemoveToken(asset)}>
                    <button
                      onClick={() => onSelectAsset(asset, b)}
                      style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                      className="w-full glass-card flex items-center justify-between p-4 text-left hover:bg-foreground/5 active:scale-[0.99] transition-all animate-in fade-in slide-in-from-bottom-1 duration-300 fill-mode-both"
                    >
                      <div className="flex items-center gap-3">
                        {asset.iconUrl ? (
                          <img
                            src={asset.iconUrl}
                            alt={asset.symbol}
                            className="w-8 h-8 rounded-full bg-foreground/5 object-contain"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                              (e.currentTarget.nextElementSibling as HTMLElement).style.display = 'inline';
                            }}
                          />
                        ) : null}
                        <span className="text-2xl" style={{ display: asset.iconUrl ? 'none' : 'inline' }}>
                          {asset.icon}
                        </span>
                        <div>
                          <p className="font-semibold text-foreground flex items-center gap-1">
                            {asset.symbol}
                            {isAssetVerified(asset) && (
                              <BadgeCheck className="w-3.5 h-3.5 text-accent shrink-0" aria-label="Verified on Paxi" />
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {asset.name} · {NETWORKS[asset.network]?.label ?? asset.network}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-foreground tabular-nums">
                          {hideBalance
                            ? MASK
                            : stillLoading
                              ? '…'
                              : b?.balance != null
                                ? b.balance.toLocaleString(undefined, { maximumFractionDigits: 6 })
                                : '—'}
                        </p>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {hideBalance
                              ? MASK
                              : stillLoading
                                ? 'loading…'
                                : usdValue != null
                                  ? `≈ $${usdValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                                  : 'no price feed'}
                          </p>
                          {!hideBalance && b?.change24h != null && (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                b.change24h >= 0 ? 'bg-emerald-400/15 text-emerald-400' : 'bg-red-400/15 text-red-400'
                              }`}
                            >
                              {b.change24h >= 0 ? (
                                <TrendingUp className="w-2.5 h-2.5" />
                              ) : (
                                <TrendingDown className="w-2.5 h-2.5" />
                              )}
                              {Math.abs(b.change24h).toFixed(1)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </SwipeToRemove>
                );
              });
            })()}
          </div>
        )}

        {/* History Tab */}
        {activeTab === 'history' && (
          <div className="animate-fade-in">
            {isHistoryLoading && txRecords.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground text-sm">Loading transaction history…</div>
            ) : (
              <TransactionList
                records={txRecords}
                prices={Object.fromEntries(
                  balanceList.filter((b) => b.usdPrice != null).map((b) => [b.asset.symbol, b.usdPrice as number])
                )}
              />
            )}
          </div>
        )}
      </div>
      <BottomNav active="assets" onNavigate={onNavigate} />
    </div>
  );
}

/** Shimmering placeholder shown in place of an asset row while balances are still loading for the first time. */
function AssetRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className="glass-card flex items-center justify-between p-4 animate-in fade-in duration-300 fill-mode-both"
    >
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-foreground/10 animate-pulse" />
        <div className="space-y-1.5">
          <div className="h-3.5 w-16 rounded bg-foreground/10 animate-pulse" />
          <div className="h-2.5 w-24 rounded bg-foreground/10 animate-pulse" />
        </div>
      </div>
      <div className="text-right space-y-1.5">
        <div className="h-3.5 w-14 rounded bg-foreground/10 animate-pulse ml-auto" />
        <div className="h-2.5 w-12 rounded bg-foreground/10 animate-pulse ml-auto" />
      </div>
    </div>
  );
}

/** The big portfolio number - counts up/down smoothly when the value changes (refresh, new prices), instead of jumping instantly. */
function PortfolioValue({ hidden, loading, value }: { hidden: boolean; loading: boolean; value: number }) {
  const animated = useCountUp(value);

  if (hidden) return <h2 className="text-4xl font-bold text-foreground">{MASK}</h2>;
  if (loading) return <h2 className="text-4xl font-bold text-foreground">—</h2>;

  return (
    <h2 className="text-4xl font-bold text-foreground tabular-nums">
      ${animated.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </h2>
  );
}
