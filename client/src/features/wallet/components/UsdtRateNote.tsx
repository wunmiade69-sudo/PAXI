import type { UsdtQuote } from '../services/usdtQuoteService';

export function UsdtRateNote({ quote, loading }: { quote: UsdtQuote | null; loading: boolean }) {
  return <p className="text-[11px] leading-5 text-mist" role="status">
    {quote ? <>1 USDT ≈ ${quote.usdPerUsdt.toFixed(4)} · Kraken last trade · <time dateTime={new Date(quote.tradedAt).toISOString()}>{new Date(quote.tradedAt).toISOString().slice(11, 19)} UTC</time>. Indicative only; fees, balances and settlement stay in USDT.</>
      : loading ? 'Loading USDT/USD market price…' : 'USDT/USD market price unavailable or stale. Showing USDT units, not an assumed $1 peg.'}
  </p>;
}
