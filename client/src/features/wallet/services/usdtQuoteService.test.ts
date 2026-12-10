import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getUsdtQuote, isFreshUsdtQuote, USDT_QUOTE_MAX_AGE_MS } from './usdtQuoteService';

const now = Date.parse('2026-12-04T10:00:00Z');
const body = (price: unknown = '0.9981', time: unknown = now / 1_000) => ({ error: [], result: { USDTZUSD: [[price, '1', time, 's', 'l', '', 1]], last: String(now * 1_000_000) } });
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); fetchMock.mockReset(); });

describe('public USDT quote: real trade age, no peg assumption or settlement authority', () => {
  it('uses the trade timestamp and sends no identity or credentials', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body())));
    const quote = await getUsdtQuote();
    expect(quote).toEqual({ usdPerUsdt: 0.9981, tradedAt: now, receivedAt: now, source: 'market-feed' });
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.kraken.com/0/public/Trades?pair=USDTUSD&count=1');
    expect(options).toMatchObject({ credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    expect(options).not.toHaveProperty('headers'); expect(options).not.toHaveProperty('body'); expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    ['stale trade despite a new receipt', body('1', (now - USDT_QUOTE_MAX_AGE_MS - 1) / 1_000)],
    ['future trade', body('1', (now + 5_001) / 1_000)], ['seconds/milliseconds confusion', body('1', now)],
    ['zero price', body('0')], ['negative price', body('-1')], ['numeric price', body(1)],
    ['infinite price', body('9'.repeat(400))], ['non-numeric price', body('NaN')], ['string timestamp', body('1', String(now / 1_000))],
    ['API errors', { ...body(), error: ['EGeneral:unavailable'] }], ['missing error contract', { result: body().result }],
    ['wrong pair', { error: [], result: { USDTUSD: [] } }], ['empty trades', { error: [], result: { USDTZUSD: [] } }], ['non-object response', null],
  ])('rejects %s without substituting a $1 quote', async (_label, payload) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(payload)));
    await expect(getUsdtQuote()).rejects.toThrow(); expect(fetchMock).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  });
  it.each([new Response('{}', { status: 503 }), new Response('not JSON')])('rejects HTTP/JSON failure with no automatic retry', async response => {
    fetchMock.mockResolvedValue(response); await expect(getUsdtQuote()).rejects.toThrow(); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('hides a quote as soon as its trade or receipt passes the freshness boundary', () => {
    const quote = { usdPerUsdt: 0.9981, tradedAt: now, receivedAt: now, source: 'market-feed' as const };
    expect(isFreshUsdtQuote(quote, now + USDT_QUOTE_MAX_AGE_MS)).toBe(true);
    expect(isFreshUsdtQuote(quote, now + USDT_QUOTE_MAX_AGE_MS + 1)).toBe(false);
    expect(isFreshUsdtQuote({ ...quote, receivedAt: now - USDT_QUOTE_MAX_AGE_MS - 1 }, now)).toBe(false);
    expect(isFreshUsdtQuote({ ...quote, usdPerUsdt: Infinity }, now)).toBe(false);
  });
  it.each(['timeout', 'caller', 'already-cancelled'] as const)('cancels on %s and removes its timer/listener', async reason => {
    const caller = new AbortController(); if (reason === 'already-cancelled') caller.abort();
    fetchMock.mockImplementation(async (_url, options) => new Promise((_resolve, reject) => {
      const signal = options!.signal!; const abort = () => reject(new DOMException('Cancelled', 'AbortError'));
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    }));
    const remove = vi.spyOn(caller.signal, 'removeEventListener');
    const run = getUsdtQuote(caller.signal); const rejection = expect(run).rejects.toThrow(/Cancelled/);
    if (reason === 'timeout') await vi.advanceTimersByTimeAsync(8_000); else caller.abort();
    await rejection; expect(remove).toHaveBeenCalledWith('abort', expect.any(Function)); expect(vi.getTimerCount()).toBe(0);
  });
});
