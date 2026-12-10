import type { UsdtQuote } from '../services/usdtQuoteService';

export function UsdtRateNote({ quote, loading }: { quote: UsdtQuote | null; loading: boolean }) {
  return <p className="text-[11px] leading-5 text-mist" role="status">
    {quote ? <>1 USDT ≈ ${quote.usdPerUsdt.toFixed(4)} · Live market estimate · <time dateTime={new Date(quote.tradedAt).toISOString()}>{new Date(quote.tradedAt).toISOString().slice(11, 19)} UTC</time>. Indicative only; fees, balances and settlement stay in USDT.</>
      : loading ? 'Checking the latest USDT rate…' : 'Live USDT rate is unavailable right now. Your balance is still shown in USDT.'}
  </p>;
}
