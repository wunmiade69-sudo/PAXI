import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/config/configService', () => ({ configService: { getConfig: () => ({ monetagZoneId: 'synthetic' }) } }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });
describe('shared SDK presentation lock', () => {
  it('prevents overlapping rewarded and automatic presentations', async () => {
    let finish!: () => void;
    const show = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    vi.stubGlobal('window', { show_synthetic: show });
    const sdk = await import('./monetagClient');
    const first = sdk.showRewardedAd('view', 'request');
    await Promise.resolve();
    await expect(sdk.showRewardedAd('view2', 'request2')).rejects.toThrow(/Another ad/);
    await sdk.showAutomaticInAppAd(); expect(show).toHaveBeenCalledTimes(1);
    finish(); await first;
  });
  it('checks account ownership again after asynchronous SDK resolution', async () => {
    const show = vi.fn(async () => ({})); vi.stubGlobal('window', { show_synthetic: show });
    const sdk = await import('./monetagClient'); let current = true;
    const request = sdk.showRewardedAd('view', 'request', () => current);
    current = false;
    await expect(request).rejects.toThrow(/no longer current/); expect(show).not.toHaveBeenCalled();
    await sdk.showRewardedAd('new', 'new'); expect(show).toHaveBeenCalledTimes(1);
  });
});

function fakeSdkDom() {
  const tags: Array<EventTarget & { id: string; src: string; async: boolean; dataset: Record<string, string>; removed: boolean; remove: () => void }> = [];
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  vi.stubGlobal('document', {
    getElementById: (id: string) => tags.find(tag => tag.id === id && !tag.removed) ?? null,
    createElement: () => {
      const tag = Object.assign(new EventTarget(), { id: '', src: '', async: false, dataset: {} as Record<string, string>, removed: false, remove() { this.removed = true; } });
      vi.spyOn(tag, 'removeEventListener'); return tag;
    },
    head: { appendChild: (tag: typeof tags[number]) => { tags.push(tag); } },
  });
  return tags;
}

describe('rewarded SDK preparation and explicit retry cleanup', () => {
  it.each(['error', 'timeout', 'load-without-function'] as const)('removes the dead tag/listeners after %s and reloads only on a later explicit call', async reason => {
    vi.useFakeTimers(); const tags = fakeSdkDom(); const sdk = await import('./monetagClient');
    const attempt = sdk.prepareRewardedAd(); const rejection = expect(attempt).rejects.toThrow(/No reward session was started/);
    expect(tags).toHaveLength(1); const old = tags[0]!;
    if (reason === 'timeout') await vi.advanceTimersByTimeAsync(7_500);
    else old.dispatchEvent(new Event(reason === 'error' ? 'error' : 'load'));
    await rejection;
    expect(old.removed).toBe(true); expect(old.removeEventListener).toHaveBeenCalledWith('load', expect.any(Function));
    expect(old.removeEventListener).toHaveBeenCalledWith('error', expect.any(Function));
    await vi.advanceTimersByTimeAsync(30_000); expect(tags).toHaveLength(1); expect(vi.getTimerCount()).toBe(0);
    const retry = sdk.prepareRewardedAd(); expect(tags).toHaveLength(2);
    const show = vi.fn(async () => ({})); Object.assign(window, { show_synthetic: show });
    tags[1]!.dispatchEvent(new Event('load')); await retry; expect(show).not.toHaveBeenCalled();
    await sdk.showRewardedAd('tracking', 'request');
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith({ type: 'end', ymid: 'tracking', requestVar: 'request', catchIfNoFeed: true });
  });

  it('shares one loading promise without showing or preloading an advert', async () => {
    vi.useFakeTimers(); const tags = fakeSdkDom(); const sdk = await import('./monetagClient');
    const first = sdk.prepareRewardedAd(); const second = sdk.prepareRewardedAd(); expect(tags).toHaveLength(1);
    const show = vi.fn(async () => ({})); Object.assign(window, { show_synthetic: show });
    tags[0]!.dispatchEvent(new Event('load')); await Promise.all([first, second]);
    expect(show).not.toHaveBeenCalled(); expect(tags[0]!.removed).toBe(false); expect(vi.getTimerCount()).toBe(0);
  });
});
