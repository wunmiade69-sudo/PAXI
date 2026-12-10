import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generatePublicHelp, getPublicHelpStatus, PublicHelpError } from '../../client/src/features/admin/services/adminAiService';

vi.mock('@config/env', () => ({ env: { VITE_API_BASE_URL: 'https://offline.invalid/functions/v1/', VITE_SUPABASE_ANON_KEY: 'synthetic-public-key' } }));
const valid = {
  text: 'Consult the public screen.', advisory: true, manualReviewRequired: true,
  sourceVersion: 'public-ui-help-2026-12-03-v1', source: 'Static public-interface editorial help; not live account or operational data', generatedAt: '2026-12-03T12:00:00.000Z',
};
const signal = () => new AbortController().signal;
const fetchMock = vi.fn();
beforeEach(() => {
  expect((globalThis as any)[Symbol.for('paxi.offline-network-guard')]).toBe(true);
  vi.useFakeTimers(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('real fixed-endpoint browser service; synthetic fetch only', () => {
  it('sends only the session and fixed enums to one endpoint, never a provider or arbitrary context', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(valid)));
    expect(await generatePublicHelp('synthetic-session', 'draft_template', 'mining_help', signal())).toEqual(valid);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://offline.invalid/functions/v1/admin-ai-public-help');
    expect(JSON.parse(init.body)).toEqual({ sessionToken: 'synthetic-session', action: 'draft_template', topic: 'mining_help' });
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', apikey: 'synthetic-public-key', Authorization: 'Bearer synthetic-public-key' });
    expect(init.redirect).toBe('error'); expect(init.credentials).toBe('omit'); expect(init.cache).toBe('no-store');
  });
  it('configuration status does not request generation', async () => {
    for (const status of ['disabled', 'configuration_required', 'ready']) {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status, publicOnly: true, sourceVersion: valid.sourceVersion })));
      expect(await getPublicHelpStatus('synthetic-session', signal())).toBe(status);
    }
    for (const [, init] of fetchMock.mock.calls) expect(JSON.parse(init.body)).toEqual({ sessionToken: 'synthetic-session', action: 'status' });
  });
  it('rejects invalid selections before fetch', async () => {
    await expect(generatePublicHelp('synthetic-session', 'chat' as never, 'mining_help', signal())).rejects.toBeInstanceOf(PublicHelpError);
    await expect(generatePublicHelp('synthetic-session', 'explain', '__proto__' as never, signal())).rejects.toBeInstanceOf(PublicHelpError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('ignores raw error bodies and retries neither 429 nor other failures', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ code: 'quota_exceeded', error: 'RAW PRIVATE DETAIL' }), { status: 429 }));
    await expect(generatePublicHelp('synthetic-session', 'explain', 'task_help', signal())).rejects.toMatchObject({ code: 'quota_exceeded', message: 'A request, daily or concurrency limit was reached. No automatic retry will occur.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('enforces bounded plaintext + required source/advisory/time metadata', async () => {
    for (const value of [null, {}, { ...valid, text: '<img src=x>' }, { ...valid, text: 'www.untrusted.invalid' }, { ...valid, text: 'x'.repeat(4_001) }, { ...valid, sourceVersion: 'unsafe' }, { ...valid, source: 'private logs' }, { ...valid, manualReviewRequired: false }, { ...valid, generatedAt: 'invalid' }]) {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(value)));
      await expect(generatePublicHelp('synthetic-session', 'explain', 'task_help', signal())).rejects.toBeInstanceOf(PublicHelpError);
    }
    fetchMock.mockResolvedValueOnce(new Response('x'.repeat(20_481)));
    await expect(generatePublicHelp('synthetic-session', 'explain', 'task_help', signal())).rejects.toBeInstanceOf(PublicHelpError);
  });
  it('aborts at the browser deadline and never retries', async () => {
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
    const pending = generatePublicHelp('synthetic-session', 'explain', 'task_help', signal());
    const checked = expect(pending).rejects.toMatchObject({ code: 'provider_timeout' });
    await vi.advanceTimersByTimeAsync(18_000);
    await checked; expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('honors cancellation, including pre-aborted requests and late fetch responses', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(getPublicHelpStatus('synthetic-session', controller.signal)).rejects.toMatchObject({ code: 'request_cancelled' });
    expect(fetchMock).not.toHaveBeenCalled();
    let complete!: (value: Response) => void;
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { complete = resolve; }));
    const live = new AbortController();
    const pending = generatePublicHelp('synthetic-session', 'explain', 'task_help', live.signal);
    live.abort(); complete(new Response(JSON.stringify(valid)));
    await expect(pending).rejects.toMatchObject({ code: 'request_cancelled' });
  });
  it('browser deadline cancels a stalled response body as well as fetch', async () => {
    let cancelled = false;
    fetchMock.mockResolvedValue(new Response(new ReadableStream({ cancel() { cancelled = true; } })));
    const pending = generatePublicHelp('synthetic-session', 'explain', 'task_help', signal());
    const checked = expect(pending).rejects.toMatchObject({ code: 'provider_timeout' });
    await vi.advanceTimersByTimeAsync(18_000);
    await checked; expect(cancelled).toBe(true); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
