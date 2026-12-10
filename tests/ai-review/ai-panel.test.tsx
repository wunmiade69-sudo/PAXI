import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AiAssistantSection from '../../client/src/features/admin/components/sections/AiAssistantSection';
import { PublicHelpError } from '../../client/src/features/admin/services/adminAiService';

type Setter = (value: unknown) => void;
type Effect = () => void | (() => void);
type Element = { type?: unknown; props?: Record<string, any> };
const f = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as { effect: Effect; deps: unknown[]; cleanup?: () => void }[], effectCursor: 0, scheduled: [] as number[],
  state: {} as any, subscribers: new Set<() => void>(), status: vi.fn(), generate: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useRef(value: unknown) { const i = f.cursor++; return f.slots[i] ??= { current: value }; },
  useState(value: unknown) {
    const i = f.cursor++;
    if (!(i in f.slots)) f.slots[i] = value;
    const set: Setter = (next) => { f.slots[i] = typeof next === 'function' ? (next as (old: unknown) => unknown)(f.slots[i]) : next; };
    return [f.slots[i], set];
  },
  useEffect(effect: Effect, deps: unknown[]) {
    const i = f.effectCursor++;
    const old = f.effects[i];
    if (!old || deps.some((value, index) => !Object.is(old.deps[index], value))) {
      old?.cleanup?.(); f.effects[i] = { effect, deps }; f.scheduled.push(i);
    }
  },
}));
vi.mock('@stores/adminStore', () => ({
  useAdminStore: Object.assign(() => f.state, {
    getState: () => f.state,
    subscribe(callback: () => void) { f.subscribers.add(callback); return () => f.subscribers.delete(callback); },
  }),
}));
vi.mock('@config/env', () => ({ env: { VITE_API_BASE_URL: 'https://offline.invalid', VITE_SUPABASE_ANON_KEY: 'synthetic' } }));
vi.mock('../../client/src/features/admin/services/adminAiService', async (original) => ({
  ...await original<typeof import('../../client/src/features/admin/services/adminAiService')>(),
  getPublicHelpStatus: f.status, generatePublicHelp: f.generate,
}));

function render(): Element {
  f.cursor = 0; f.effectCursor = 0;
  const tree = AiAssistantSection();
  for (const i of f.scheduled.splice(0)) f.effects[i].cleanup = f.effects[i].effect() || undefined;
  return tree;
}
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function walk(node: any): Element[] {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  return [node, ...walk(node.props?.children)];
}
function button(tree: Element, label: string) {
  const found = walk(tree).find((node) => node.type === 'button' && node.props?.children === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found.props!;
}
const output = (tree: Element) => walk(tree).find((node) => node.props?.['aria-label'] === 'Generated public help');
const text = (tree: Element) => JSON.stringify(tree);
const result = { text: 'General advisory text.', advisory: true, manualReviewRequired: true, sourceVersion: 'public-ui-help-2026-12-03-v1', source: 'Static public-interface editorial help; not live account or operational data', generatedAt: '2026-12-03T12:00:00Z' };
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (value: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function updateState(change: Record<string, unknown>) { Object.assign(f.state, change); for (const callback of f.subscribers) callback(); }
async function ready() { render(); await settle(); return render(); }

beforeEach(() => {
  expect((globalThis as any)[Symbol.for('paxi.offline-network-guard')]).toBe(true);
  vi.useFakeTimers(); f.slots = []; f.cursor = 0; f.effects = []; f.effectCursor = 0; f.scheduled = []; f.subscribers.clear();
  f.state = { isAdminMode: true, sessionToken: 'synthetic-session', permissions: { ai_assistant: { view: true, ask: true } }, adminSession: { expiresAt: new Date(Date.now() + 60_000).toISOString() } };
  f.status.mockReset().mockResolvedValue('ready'); f.generate.mockReset().mockResolvedValue(result);
});
afterEach(() => { for (const effect of f.effects) effect.cleanup?.(); vi.useRealTimers(); });

describe('actual panel callbacks/effects without DOM/network/persisted storage', () => {
  it('checks status only on mount and requires explicit Generate, fixed selects and manual-review/source labels', async () => {
    let tree = await ready();
    expect(f.status).toHaveBeenCalledTimes(1); expect(f.generate).not.toHaveBeenCalled();
    expect(walk(tree).filter((node) => node.type === 'select')).toHaveLength(2);
    expect(walk(tree).some((node) => node.type === 'input' || node.type === 'textarea')).toBe(false);
    button(tree, 'Generate').onClick(); await settle(); tree = render();
    expect(f.generate).toHaveBeenCalledTimes(1);
    expect(f.generate.mock.calls[0].slice(0, 3)).toEqual(['synthetic-session', 'explain', 'general_navigation']);
    expect(output(tree)?.type).toBe('pre'); expect(output(tree)?.props?.children).toBe(result.text);
    expect(text(tree)).toContain('manual review required'); expect(text(tree)).toContain(result.sourceVersion); expect(text(tree)).toContain(result.generatedAt);
    expect(text(tree)).not.toContain('dangerouslySetInnerHTML');
  });
  it('repeat clicks before rerender issue only one generation', async () => {
    const pending = deferred<typeof result>(); f.generate.mockReturnValue(pending.promise);
    const tree = await ready(); const click = button(tree, 'Generate').onClick;
    click(); click(); click();
    expect(f.generate).toHaveBeenCalledTimes(1); expect(button(render(), 'Generating…').disabled).toBe(true);
    pending.resolve(result); await settle(); expect(output(render())).toBeDefined();
  });
  it('disabled, unconfigured and status failures block generation without fabricated answers', async () => {
    f.status.mockResolvedValue('disabled'); let tree = await ready();
    expect(button(tree, 'Generate').disabled).toBe(true); button(tree, 'Generate').onClick(); expect(f.generate).not.toHaveBeenCalled();
    f.status.mockResolvedValue('configuration_required'); button(tree, 'Refresh status').onClick(); await settle(); tree = render();
    expect(button(tree, 'Generate').disabled).toBe(true); expect(text(tree)).toContain('acknowledgments are incomplete');
    f.status.mockRejectedValue(new Error('RAW PRIVATE DETAIL')); button(tree, 'Refresh status').onClick(); await settle(); tree = render();
    expect(button(tree, 'Generate').disabled).toBe(true); expect(text(tree)).not.toContain('RAW PRIVATE DETAIL'); expect(output(tree)).toBeUndefined();
  });
  it('cancel aborts and ignores late success even if underlying service ignores the signal', async () => {
    const pending = deferred<typeof result>(); f.generate.mockReturnValue(pending.promise);
    button(await ready(), 'Generate').onClick(); const signal = f.generate.mock.calls[0][3];
    button(render(), 'Cancel').onClick(); expect(signal.aborted).toBe(true);
    pending.resolve(result); await settle(); expect(output(render())).toBeUndefined(); expect(text(render())).toContain('Cancelled locally');
  });
  it('an old cancelled response cannot replace a newer result or clear its pending guard', async () => {
    const old = deferred<typeof result>(); const current = deferred<typeof result>();
    f.generate.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    button(await ready(), 'Generate').onClick(); button(render(), 'Cancel').onClick();
    button(render(), 'Generate').onClick(); old.resolve({ ...result, text: 'OLD' }); await settle();
    const busyTree = render(); expect(output(busyTree)).toBeUndefined(); expect(button(busyTree, 'Generating…').disabled).toBe(true);
    current.resolve({ ...result, text: 'CURRENT' }); await settle(); expect(output(render())?.props?.children).toBe('CURRENT');
  });
  it('unmount aborts status/generation and never sets a late result', async () => {
    const pending = deferred<typeof result>(); f.generate.mockReturnValue(pending.promise);
    button(await ready(), 'Generate').onClick(); const signal = f.generate.mock.calls[0][3];
    for (const effect of f.effects) effect.cleanup?.();
    const before = JSON.stringify(f.slots); expect(signal.aborted).toBe(true);
    pending.resolve(result); await settle(); expect(JSON.stringify(f.slots)).toBe(before);
  });
  it('session swap/loss and permission revocation synchronously abort and reject late output', async () => {
    const pending = deferred<typeof result>(); f.generate.mockReturnValue(pending.promise);
    button(await ready(), 'Generate').onClick(); const signal = f.generate.mock.calls[0][3];
    updateState({ sessionToken: 'new-session' }); expect(signal.aborted).toBe(true);
    pending.resolve(result); await settle(); expect(output(render())).toBeUndefined();
    await settle(); button(render(), 'Generate').onClick(); await settle(); expect(output(render())).toBeDefined();
    updateState({ permissions: { ai_assistant: { view: true, ask: false } } });
    expect(output(render())).toBeUndefined(); expect(button(render(), 'Generate').disabled).toBe(true);
    updateState({ sessionToken: null, isAdminMode: false }); expect(output(render())).toBeUndefined();
  });
  it('local session expiry removes existing text and aborts pending generation', async () => {
    button(await ready(), 'Generate').onClick(); await settle(); expect(output(render())).toBeDefined();
    const pending = deferred<typeof result>(); f.generate.mockReturnValue(pending.promise);
    button(render(), 'Generate').onClick(); const signal = f.generate.mock.calls.at(-1)![3];
    await vi.advanceTimersByTimeAsync(60_000); expect(signal.aborted).toBe(true);
    pending.resolve(result); await settle(); expect(output(render())).toBeUndefined(); expect(button(render(), 'Generate').disabled).toBe(true);
  });
  it('missing dedicated capability never even checks server status', async () => {
    f.state.permissions = { dashboard: { view: true }, settings: { view: true, edit: true } };
    const tree = await ready(); expect(f.status).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(button(tree, 'Generate').disabled).toBe(true);
  });
  it.each(['feature_disabled', 'configuration_required', 'invalid_session', 'permission_denied'])('server %s removes generation capability and never displays fallback output', async (code) => {
    f.generate.mockRejectedValue(new PublicHelpError(code));
    button(await ready(), 'Generate').onClick(); await settle(); const tree = render();
    expect(output(tree)).toBeUndefined(); expect(button(tree, 'Generate').disabled).toBe(true);
    button(tree, 'Generate').onClick(); expect(f.generate).toHaveBeenCalledTimes(1);
  });
  it('a late status response after session loss cannot enable Generate', async () => {
    const pending = deferred<'ready'>(); f.status.mockReturnValue(pending.promise);
    render(); const signal = f.status.mock.calls[0][1];
    updateState({ sessionToken: null, isAdminMode: false }); expect(signal.aborted).toBe(true);
    pending.resolve('ready'); await settle(); const tree = render();
    expect(button(tree, 'Generate').disabled).toBe(true); expect(f.generate).not.toHaveBeenCalled();
  });
});
