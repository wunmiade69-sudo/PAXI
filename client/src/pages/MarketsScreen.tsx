import { useEffect, useMemo, useState } from 'react';
import { Search, TrendingUp, TrendingDown, LayoutGrid } from 'lucide-react';
import BottomNav, { type NavTab } from '@/components/BottomNav';
import { AssetIcon } from '@/components/AssetPickerDrawer';
import { ASSETS, NETWORKS, assetKey, type AssetConfig } from '@/lib/wallet/chains';
import { customTokenToAsset, getCustomTokens } from '@/lib/wallet/customTokens';
import { fetchAllBalancesStreaming, type AssetBalance } from '@/lib/wallet/balances';
import { getStoredAddress } from '@/lib/wallet/vault';

interface MarketsScreenProps {
  onNavigate: (tab: NavTab) => void;
  onSelectAsset: (asset: AssetConfig, balance: AssetBalance | undefined) => void;
}

type SortMode = 'default' | 'gainers' | 'losers';

/**
 * The tradable-token list ("marketplace"): every asset the wallet knows how
 * to hold (BNB, ETH, BTC, SOL, plus the stablecoins and any custom-added
 * token), with live price + 24h change reused from the same batched
 * Binance/CoinGecko lookup Dashboard uses. Search filters by name/symbol,
 * chips filter by chain, and Gainers/Losers just re-sort by change24h -
 * there's no separate "trending" data source, so this is the full universe
 * of assets the app supports, ranked rather than a curated subset.
 */
export default function MarketsScreen({ onNavigate, onSelectAsset }: MarketsScreenProps) {
  const allAssets = useMemo(() => [...ASSETS, ...getCustomTokens().map(customTokenToAsset)], []);
  const networkIds = useMemo(() => Array.from(new Set(allAssets.map((a) => a.network))), [allAssets]);

  const [query, setQuery] = useState('');
  const [networkFilter, setNetworkFilter] = useState<string | 'all'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [balances, setBalances] = useState<Record<string, AssetBalance>>({});
  const [loadingSymbols, setLoadingSymbols] = useState<Set<string>>(new Set(allAssets.map(assetKey)));

  useEffect(() => {
    const address = getStoredAddress();
    let cancelled = false;
    fetchAllBalancesStreaming(address ?? '', (result) => {
      if (cancelled) return;
      setBalances((prev) => ({ ...prev, [assetKey(result.asset)]: result }));
      setLoadingSymbols((prev) => {
        const next = new Set(prev);
        next.delete(assetKey(result.asset));
        return next;
      });
    }).catch(() => setLoadingSymbols(new Set()));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = allAssets.filter((a) => {
      if (networkFilter !== 'all' && a.network !== networkFilter) return false;
      if (q && !a.symbol.toLowerCase().includes(q) && !a.name.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortMode === 'gainers') {
      list = [...list].sort((a, b) => (balances[assetKey(b)]?.change24h ?? -Infinity) - (balances[assetKey(a)]?.change24h ?? -Infinity));
    } else if (sortMode === 'losers') {
      list = [...list].sort((a, b) => (balances[assetKey(a)]?.change24h ?? Infinity) - (balances[assetKey(b)]?.change24h ?? Infinity));
    }
    return list;
  }, [allAssets, networkFilter, query, sortMode, balances]);

  return (
    <div className="min-h-screen bg-background pb-24 flex flex-col">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 space-y-3">
          <h1 className="text-2xl font-bold text-accent">Markets</h1>

          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token name or symbol"
              className="w-full bg-secondary border border-border rounded-lg py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto -mx-1 px-1">
            <button
              onClick={() => setSortMode('default')}
              className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                sortMode === 'default' ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              All
            </button>
            <button
              onClick={() => setSortMode('gainers')}
              className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                sortMode === 'gainers' ? 'bg-green-500 text-black' : 'bg-secondary text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Top Gainers
            </button>
            <button
              onClick={() => setSortMode('losers')}
              className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                sortMode === 'losers' ? 'bg-red-500 text-black' : 'bg-secondary text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5" />
              Top Losers
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto -mx-1 px-1">
            <button
              onClick={() => setNetworkFilter('all')}
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                networkFilter === 'all'
                  ? 'border-accent text-accent'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              All chains
            </button>
            {networkIds.map((id) => (
              <button
                key={id}
                onClick={() => setNetworkFilter(id)}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  networkFilter === id
                    ? 'border-accent text-accent'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {NETWORKS[id]?.label ?? id}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-md mx-auto w-full px-6 py-4 flex-1">
        {rows.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <p>No tokens match "{query}"</p>
          </div>
        ) : (
          <div className="glass-card divide-y divide-white/5 !p-0 overflow-hidden">
            {rows.map((asset) => {
              const b = balances[assetKey(asset)];
              const stillLoading = loadingSymbols.has(assetKey(asset));
              const change = b?.change24h;
              return (
                <button
                  key={assetKey(asset)}
                  onClick={() => onSelectAsset(asset, b)}
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-foreground/5 transition-colors"
                >
                  <AssetIcon asset={asset} size={32} />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground text-sm">{asset.symbol}</p>
                    <p className="text-xs text-muted-foreground truncate">{NETWORKS[asset.network]?.label}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold text-foreground text-sm">
                      {stillLoading ? '…' : b?.usdPrice != null ? `$${b.usdPrice.toLocaleString(undefined, { maximumFractionDigits: b.usdPrice < 1 ? 4 : 2 })}` : '—'}
                    </p>
                    <p
                      className={`text-xs ${
                        change == null ? 'text-muted-foreground' : change >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}
                    >
                      {stillLoading ? 'loading…' : change != null ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}%` : 'no price feed'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <BottomNav active="markets" onNavigate={onNavigate} />
    </div>
  );
}
