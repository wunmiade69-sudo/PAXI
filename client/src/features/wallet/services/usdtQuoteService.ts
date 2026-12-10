export interface UsdtQuote {
  usdPerUsdt: number;
  tradedAt: number;
  receivedAt: number;
  source: 'market-feed';
}

export const USDT_QUOTE_MAX_AGE_MS = 120_000;
const QUOTE_URL = 'https://api.kraken.com/0/public/Trades?pair=USDTUSD&count=1';

export function isFreshUsdtQuote(quote: UsdtQuote, now = Date.now()): boolean {
  return Number.isFinite(quote.usdPerUsdt) && quote.usdPerUsdt > 0
    && Number.isFinite(quote.tradedAt) && Number.isFinite(quote.receivedAt)
    && now - quote.tradedAt >= -5_000 && now - quote.tradedAt <= USDT_QUOTE_MAX_AGE_MS
    && now - quote.receivedAt >= -5_000 && now - quote.receivedAt <= USDT_QUOTE_MAX_AGE_MS;
}

/** Public last-trade reference only. No identities, keys or wallet data leave PAXI. */
export async function getUsdtQuote(signal?: AbortSignal): Promise<UsdtQuote> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 8_000);
  try {
    const response = await fetch(QUOTE_URL, { signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error('USDT market price unavailable.');
    const body = await response.json();
    const trades: unknown = body?.result?.USDTZUSD;
    if (!Array.isArray(body?.error) || body.error.length || !Array.isArray(trades) || trades.length !== 1 || !Array.isArray(trades[0])) {
      throw new Error('Invalid USDT market quote.');
    }
    const [price, , tradeTime] = trades[0];
    if (typeof price !== 'string' || !/^\d+(\.\d+)?$/.test(price) || typeof tradeTime !== 'number') throw new Error('Invalid USDT market quote.');
    const quote: UsdtQuote = { usdPerUsdt: Number(price), tradedAt: tradeTime * 1_000, receivedAt: Date.now(), source: 'market-feed' };
    if (!isFreshUsdtQuote(quote)) throw new Error('USDT market quote is out of date.');
    return quote;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
