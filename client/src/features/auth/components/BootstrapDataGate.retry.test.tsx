import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootstrapDataGate } from './BootstrapDataGate';

const fixture = vi.hoisted(() => ({
  refresh: vi.fn(), state: vi.fn(), cleanups: [] as Array<() => void>,
}));
// Execute the actual recovery handler with explicit hook storage. No browser,
// authenticated session or backend is created; this is not DOM acceptance.
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => [initial, fixture.state],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: (effect: () => () => void) => { fixture.cleanups.push(effect()); },
}));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ pathname: '/wallet' }) }));
vi.mock('@stores/authStore', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({
    bootstrap: { profile: { id: 'account-a' }, unavailableResources: ['wallet'] },
    refreshBootstrap: fixture.refresh,
  }),
}));

function mountRetry() {
  const gate = BootstrapDataGate({ children: null });
  if (typeof gate.type !== 'function') throw new Error('Expected the unavailable component');
  const tree = (gate.type as (props: unknown) => ReactElement<{ children: unknown[] }>)(gate.props);
  const children = tree.props.children;
  const button = children.find((child) => isValidElement<{ onClick: () => void }>(child) && child.type === 'button');
  if (!isValidElement<{ onClick: () => void }>(button)) throw new Error('Missing recovery button');
  return button.props.onClick;
}

beforeEach(() => { vi.clearAllMocks(); fixture.cleanups.length = 0; });

describe('actual bootstrap recovery handler with offline hook doubles', () => {
  it('requires a click and suppresses duplicate in-flight retries', async () => {
    let finish!: () => void;
    fixture.refresh.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const retry = mountRetry();
    expect(fixture.refresh).not.toHaveBeenCalled();
    retry();
    retry();
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() => expect(fixture.state).toHaveBeenCalledWith(false));
    retry();
    expect(fixture.refresh).toHaveBeenCalledTimes(2);
  });

  it('does not update an unmounted recovery surface after a late response', async () => {
    let finish!: () => void;
    fixture.refresh.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const retry = mountRetry();
    retry();
    fixture.cleanups.forEach((cleanup) => cleanup());
    fixture.state.mockClear();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.state).not.toHaveBeenCalled();
  });

  it('contains retry rejection and permits a subsequent manual attempt', async () => {
    fixture.refresh.mockRejectedValue(new Error('synthetic private failure'));
    const retry = mountRetry();
    retry();
    await vi.waitFor(() => expect(fixture.state).toHaveBeenCalledWith(false));
    retry();
    expect(fixture.refresh).toHaveBeenCalledTimes(2);
    await Promise.resolve();
  });
});
