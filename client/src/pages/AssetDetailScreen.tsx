import { useEffect, useState } from 'react';
import { LineChart, Line, BarChart, Bar, ResponsiveContainer, YAxis, XAxis, Tooltip, Legend } from 'recharts';
import { ArrowLeft, Globe, Twitter, FileText, ShieldCheck, ShieldAlert, ShieldQuestion, ExternalLink, Droplets } from 'lucide-react';
import { NETWORKS, type AssetConfig } from '@/lib/wallet/chains';
import {
  fetchDexTokenPanel,
  fetchPriceHistory,
  fetchTokenStats,
  type AssetBalance,
  type DexTokenPanel,
  type TokenStats,
} from '@/lib/wallet/balances';
import { getHistoryStaleWhileRevalidate } from '@/lib/wallet/txIndexer';
import { getStoredAddress } from '@/lib/wallet/vault';
import type { TxRecord } from '@/lib/wallet/txHistory';
import TransactionList from '@/components/TransactionList';

interface AssetDetailScreenProps {
  asset: AssetConfig;
  balance: AssetBalance | undefined;
  onBack: () => void;
  onSend: () => void;
  onReceive: () => void;
}

type RangeKey = '1D' | '1W' | '1M' | '1Y';
type ViewTab = 'chart' | 'stats';

const RANGES: Record<RangeKey, { interval: string; limit: number }> = {
  '1D': { interval: '1h', limit: 24 },
  '1W': { interval: '4h', limit: 42 },
  '1M': { interval: '1d', limit: 30 },
  '1Y': { interval: '1w', limit: 52 },
};

export default function AssetDetailScreen({ asset, balance, onBack, onSend, onReceive }: AssetDetailScreenProps) {
  const [tab, setTab] = useState<ViewTab>('chart');
  const [range, setRange] = useState<RangeKey>('1D');
  const [points, setPoints] = useState<Array<{ time: number; price: number }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState<TokenStats | null>(null);
  const [isStatsLoading, setIsStatsLoading] = useState(true);
  const [dexPanel, setDexPanel] = useState<DexTokenPanel | null>(null);
  const [isDexLoading, setIsDexLoading] = useState(true);
  const [assetTxs, setAssetTxs] = useState<TxRecord[]>([]);
  const [isTxLoading, setIsTxLoading] = useState(true);
  const network = NETWORKS[asset.network];
  const hasStatsSource = Boolean(asset.binanceSymbol || asset.contractAddress);
  const hasHistorySource = Boolean(NETWORKS[asset.network] && ['ethereum', 'bsc'].includes(asset.network));

  useEffect(() => {
    const address = getStoredAddress();
    if (!address || !hasHistorySource) {
      setIsTxLoading(false);
      return;
    }
    const filterForAsset = (all: TxRecord[]) =>
      all.filter((r) => r.networkId === asset.network && (r.fromSymbol === asset.symbol || r.toSymbol === asset.symbol));

    const cached = getHistoryStaleWhileRevalidate(address, (fresh) => {
      setAssetTxs(filterForAsset(fresh.records));
      setIsTxLoading(false);
    });
    if (cached.length > 0) {
      setAssetTxs(filterForAsset(cached));
      setIsTxLoading(false);
    } else {
      setIsTxLoading(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.symbol, asset.network]);

  useEffect(() => {
    if (!asset.binanceSymbol) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const { interval, limit } = RANGES[range];
    fetchPriceHistory(asset.binanceSymbol, interval, limit)
      .then(setPoints)
      .finally(() => setIsLoading(false));
  }, [asset.binanceSymbol, range]);

  useEffect(() => {
    if (!asset.binanceSymbol) {
      setIsStatsLoading(false);
      return;
    }
    setIsStatsLoading(true);
    fetchTokenStats(asset.binanceSymbol)
      .then(setStats)
      .finally(() => setIsStatsLoading(false));
  }, [asset.binanceSymbol]);

  useEffect(() => {
    if (!asset.contractAddress) {
      setIsDexLoading(false);
      return;
    }
    setIsDexLoading(true);
    fetchDexTokenPanel(asset)
      .then(setDexPanel)
      .finally(() => setIsDexLoading(false));
  }, [asset.contractAddress, asset.network]);

  const first = points[0]?.price;
  const last = points[points.length - 1]?.price;
  const rangeChangePct = first && last ? ((last - first) / first) * 100 : null;
  const isUp = (rangeChangePct ?? 0) >= 0;

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 py-8">
      <div className="flex items-center justify-between mb-8">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="text-2xl font-bold text-accent">{asset.symbol}</h1>
        <div className="w-10" />
      </div>

      <div className="max-w-md mx-auto w-full flex-1 space-y-6">
        <div className="flex items-center gap-3">
          {asset.iconUrl ? (
            <img src={asset.iconUrl} alt={asset.symbol} className="w-10 h-10 rounded-full bg-foreground/5 object-contain" />
          ) : (
            <span className="text-3xl">{asset.icon}</span>
          )}
          <div>
            <p className="text-foreground font-semibold">{asset.name}</p>
            <p className="text-xs text-muted-foreground">{network.label}</p>
          </div>
        </div>

        <div>
          <p className="text-3xl font-bold text-foreground">
            {balance?.usdPrice != null ? `$${balance.usdPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '—'}
          </p>
          {rangeChangePct != null && (
            <p className={`text-sm ${isUp ? 'text-green-400' : 'text-red-400'}`}>
              {isUp ? '+' : ''}
              {rangeChangePct.toFixed(2)}% ({range})
            </p>
          )}
        </div>

        {hasStatsSource && (
          <div className="flex gap-2 bg-secondary p-1 rounded-lg">
            {(['chart', 'stats'] as ViewTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-2 rounded-md text-sm font-semibold capitalize transition-colors ${
                  tab === t ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {tab === 'chart' && (
        <>
        <div className="glass-card h-56 flex items-center justify-center">
          {!asset.binanceSymbol ? (
            <p className="text-sm text-muted-foreground text-center px-4">
              {asset.contractAddress
                ? "No historical chart for this token yet - that needs a paid data provider. Check the Stats tab for its live price, liquidity, and market cap instead."
                : "No market data available for this token yet."}
            </p>
          ) : isLoading ? (
            <p className="text-sm text-muted-foreground">Loading chart…</p>
          ) : points.length === 0 ? (
            <p className="text-sm text-muted-foreground">Couldn't load chart data. Try again later.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points}>
                <YAxis domain={['dataMin', 'dataMax']} hide />
                <Tooltip
                  contentStyle={{ background: '#111', border: '1px solid #333', borderRadius: 8 }}
                  labelFormatter={(t) => new Date(t).toLocaleString()}
                  formatter={(v: number) => [`$${v.toLocaleString(undefined, { maximumFractionDigits: 4 })}`, 'Price']}
                />
                <Line
                  type="monotone"
                  dataKey="price"
                  stroke={isUp ? '#4ade80' : '#f87171'}
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {asset.binanceSymbol && (
          <div className="flex gap-2">
            {(Object.keys(RANGES) as RangeKey[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  range === r ? 'bg-accent text-accent-foreground' : 'bg-secondary text-foreground/80 hover:bg-muted'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        )}
        </>
        )}

        {tab === 'stats' && (
          <div className="space-y-4">
            {!hasStatsSource && (
              <div className="glass-card">
                <p className="text-sm text-muted-foreground text-center py-6 px-2">No stats available for this token.</p>
              </div>
            )}

            {asset.binanceSymbol && (
              <div className="glass-card space-y-4">
                {isStatsLoading ? (
                  <p className="text-sm text-muted-foreground text-center py-6">Loading stats…</p>
                ) : !stats ? (
                  <p className="text-sm text-muted-foreground text-center py-6">Couldn't load stats. Try again later.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-y-4 gap-x-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Market Cap</p>
                        <p className="text-foreground font-semibold">
                          {stats.marketCap != null ? `$${stats.marketCap.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">24h Volume</p>
                        <p className="text-foreground font-semibold">
                          {stats.volume24h != null ? `$${stats.volume24h.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Circulating Supply</p>
                        <p className="text-foreground font-semibold">
                          {stats.circulatingSupply != null
                            ? `${stats.circulatingSupply.toLocaleString(undefined, { maximumFractionDigits: 0 })}${
                                stats.circulatingSupplyPct != null ? ` (${stats.circulatingSupplyPct.toFixed(1)}%)` : ''
                              }`
                            : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Created</p>
                        <p className="text-foreground font-semibold">
                          {stats.genesisDate ? new Date(stats.genesisDate).toLocaleDateString() : '—'}
                        </p>
                      </div>
                    </div>

                    {(stats.homepage || stats.twitter || stats.reddit || stats.whitepaper) && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                        {stats.homepage && (
                          <a
                            href={stats.homepage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary hover:bg-muted rounded-full text-xs text-foreground/80"
                          >
                            <Globe className="w-3.5 h-3.5" /> Website
                          </a>
                        )}
                        {stats.twitter && (
                          <a
                            href={stats.twitter}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary hover:bg-muted rounded-full text-xs text-foreground/80"
                          >
                            <Twitter className="w-3.5 h-3.5" /> X
                          </a>
                        )}
                        {stats.reddit && (
                          <a
                            href={stats.reddit}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary hover:bg-muted rounded-full text-xs text-foreground/80"
                          >
                            Reddit
                          </a>
                        )}
                        {stats.whitepaper && (
                          <a
                            href={stats.whitepaper}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary hover:bg-muted rounded-full text-xs text-foreground/80"
                          >
                            <FileText className="w-3.5 h-3.5" /> Whitepaper
                          </a>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {asset.contractAddress && (
              <DexAndSecurityPanel isLoading={isDexLoading} panel={dexPanel} />
            )}
          </div>
        )}

        {hasHistorySource && (
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-3">Recent Activity</h3>
            {isTxLoading ? (
              <div className="glass-card">
                <p className="text-sm text-muted-foreground text-center py-6">Loading activity…</p>
              </div>
            ) : (
              <TransactionList
                records={assetTxs.slice(0, 8)}
                showFilters={false}
                emptyTitle="No activity yet"
                emptySubtitle={`Send, receive, swap, or bridge ${asset.symbol} and it will show up here.`}
              />
            )}
          </div>
        )}

        <div className="glass-card space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Your Balance</span>
            <span className="text-foreground font-semibold">
              {balance?.balance != null ? balance.balance.toLocaleString(undefined, { maximumFractionDigits: 6 }) : '—'}{' '}
              {asset.symbol}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Value</span>
            <span className="text-foreground">
              {balance?.balance != null && balance?.usdPrice != null
                ? `$${(balance.balance * balance.usdPrice).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                : '—'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={onSend}
            className="bg-accent hover:bg-accent/90 text-accent-foreground font-semibold py-3 rounded-lg transition-colors"
          >
            Send
          </button>
          <button
            onClick={onReceive}
            className="bg-secondary hover:bg-muted text-foreground font-semibold py-3 rounded-lg transition-colors"
          >
            Receive
          </button>
        </div>
      </div>
    </div>
  );
}

function fmtUsd(n: number | null, digits = 0): string {
  return n != null ? `$${n.toLocaleString(undefined, { maximumFractionDigits: digits })}` : '—';
}

function DexAndSecurityPanel({ isLoading, panel }: { isLoading: boolean; panel: DexTokenPanel | null }) {
  if (isLoading) {
    return (
      <div className="glass-card">
        <p className="text-sm text-muted-foreground text-center py-6">Loading live market & security data…</p>
      </div>
    );
  }

  const market = panel?.market ?? null;
  const security = panel?.security ?? null;

  if (!market && !security) {
    return (
      <div className="glass-card">
        <p className="text-sm text-muted-foreground text-center py-6 px-2">
          No live DEX pair or security data found for this token yet.
        </p>
      </div>
    );
  }

  const txnData = market
    ? [
        { window: '5m', Buys: market.txns.m5.buys, Sells: market.txns.m5.sells },
        { window: '1h', Buys: market.txns.h1.buys, Sells: market.txns.h1.sells },
        { window: '6h', Buys: market.txns.h6.buys, Sells: market.txns.h6.sells },
        { window: '24h', Buys: market.txns.h24.buys, Sells: market.txns.h24.sells },
      ]
    : [];

  return (
    <>
      {market && (
        <div className="glass-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <Droplets className="w-4 h-4 text-accent" /> Live Market
            </h3>
            <a
              href={market.pairUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {market.dexId} <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div className="grid grid-cols-2 gap-y-4 gap-x-3">
            <div>
              <p className="text-xs text-muted-foreground">Liquidity</p>
              <p className="text-foreground font-semibold">{fmtUsd(market.liquidityUsd)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Market Cap</p>
              <p className="text-foreground font-semibold">{fmtUsd(market.marketCap)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">24h Volume</p>
              <p className="text-foreground font-semibold">{fmtUsd(market.volume24h)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">24h Change</p>
              <p className={`font-semibold ${(market.change24h ?? 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {market.change24h != null ? `${market.change24h >= 0 ? '+' : ''}${market.change24h.toFixed(2)}%` : '—'}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs text-muted-foreground mb-2">Buys vs Sells</p>
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={txnData} barGap={2}>
                  <XAxis dataKey="window" tick={{ fontSize: 11, fill: '#888' }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip contentStyle={{ background: '#111', border: '1px solid #333', borderRadius: 8 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Buys" fill="#4ade80" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Sells" fill="#f87171" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {security && <SecurityCard security={security} />}

      <p className="text-[11px] text-muted-foreground px-1">
        Live market data from DexScreener; security checks from GoPlus Security. Both are automated on-chain
        checks, not financial advice - always do your own research before trading.
      </p>
    </>
  );
}

function SecurityCard({ security }: { security: import('@/lib/wallet/tokenSecurity').TokenSecurity }) {
  const redFlags = [security.isHoneypot === true, security.isOpenSource === false].filter(Boolean).length;
  const RiskIcon = redFlags > 0 ? ShieldAlert : security.isOpenSource == null ? ShieldQuestion : ShieldCheck;
  const riskColor = redFlags > 0 ? 'text-red-400' : security.isOpenSource == null ? 'text-muted-foreground' : 'text-green-400';
  const riskLabel = redFlags > 0 ? 'Red flags found' : security.isOpenSource == null ? 'Limited data' : 'No automated red flags found';

  const flag = (label: string, value: boolean | null, invertGood = false) => {
    const good = value == null ? null : invertGood ? !value : value;
    return (
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className={good == null ? 'text-muted-foreground' : good ? 'text-green-400' : 'text-red-400'}>
          {value == null ? '—' : value ? 'Yes' : 'No'}
        </span>
      </div>
    );
  };

  return (
    <div className="glass-card space-y-3">
      <div className="flex items-center gap-2">
        <RiskIcon className={`w-5 h-5 shrink-0 ${riskColor}`} />
        <div>
          <h3 className="text-sm font-semibold text-foreground">Security Check</h3>
          <p className={`text-xs ${riskColor}`}>{riskLabel}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-y-3 gap-x-3 pt-1">
        <div>
          <p className="text-xs text-muted-foreground">Holders</p>
          <p className="text-foreground font-semibold">{security.holderCount?.toLocaleString() ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Top 10 Holders</p>
          <p className="text-foreground font-semibold">
            {security.top10HolderPct != null ? `${security.top10HolderPct.toFixed(1)}%` : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Buy / Sell Tax</p>
          <p className="text-foreground font-semibold">
            {security.buyTaxPct != null ? `${security.buyTaxPct.toFixed(1)}%` : '—'} /{' '}
            {security.sellTaxPct != null ? `${security.sellTaxPct.toFixed(1)}%` : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">LP Holders</p>
          <p className="text-foreground font-semibold">{security.lpHolderCount?.toLocaleString() ?? '—'}</p>
        </div>
      </div>

      <div className="space-y-1.5 pt-2 border-t border-white/5">
        {flag('Open source', security.isOpenSource)}
        {flag("Honeypot (can't sell)", security.isHoneypot, true)}
        {flag('Mintable supply', security.isMintable, true)}
        {flag('Has blacklist function', security.hasBlacklistFn, true)}
      </div>
    </div>
  );
}
