import { afterEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  loadPublicEnv: vi.fn(),
  createRoot: vi.fn(),
  appLoads: vi.fn(),
}));

vi.mock('@/config/publicEnv', () => ({
  loadPublicEnv: fixture.loadPublicEnv,
  PublicEnvError: class extends Error {},
}));
vi.mock('react-dom/client', () => ({ createRoot: fixture.createRoot }));
vi.mock('@/styles/index.css', () => ({}));
vi.mock('@app/App', () => {
  fixture.appLoads();
  throw new Error('synthetic internal chunk failure — must not appear in the DOM');
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('actual initial bootstrap chunk recovery (offline DOM double)', () => {
  it('shows a safe manual retry before React mounts and preserves the launch URL', async () => {
    const elements: Array<{
      tag: string;
      textContent?: string;
      disabled?: boolean;
      children: unknown[];
      handlers: Record<string, () => void>;
    }> = [];
    const root = { replaceChildren: vi.fn() };
    const location = {
      href: 'https://paxi.invalid/admin/auth?launch=harmless#entry-marker',
      replace: vi.fn(), reload: vi.fn(),
    };
    vi.stubGlobal('document', {
      getElementById: (id: string) => id === 'root' ? root : null,
      createElement: (tag: string) => {
        const element = {
          tag, textContent: '', children: [] as unknown[], handlers: {} as Record<string, () => void>,
          append(...children: unknown[]) { this.children.push(...children); },
          addEventListener(event: string, handler: () => void) { this.handlers[event] = handler; },
        };
        elements.push(element);
        return element;
      },
    });
    vi.stubGlobal('window', { location });

    await import('../main');
    await vi.waitFor(() => expect(root.replaceChildren).toHaveBeenCalledTimes(1));
    expect(fixture.loadPublicEnv).toHaveBeenCalledTimes(1);
    expect(fixture.appLoads).toHaveBeenCalledTimes(1);
    expect(fixture.createRoot).not.toHaveBeenCalled();
    const text = elements.map((element) => element.textContent).join(' ');
    expect(text).toContain('PAXI could not finish loading');
    expect(text).not.toContain('synthetic internal chunk failure');
    expect(location.replace).not.toHaveBeenCalled();
    expect(location.reload).not.toHaveBeenCalled();

    const button = elements.find((element) => element.tag === 'button');
    const click = button?.handlers.click;
    if (!button || !click) throw new Error('Manual startup retry was not wired');
    click();
    expect(button.disabled).toBe(true);
    const destination = new URL(location.replace.mock.calls[0]?.[0] as string);
    expect(destination.pathname).toBe('/admin/auth');
    expect(destination.searchParams.get('launch')).toBe('harmless');
    expect(destination.searchParams.has('paxi_retry')).toBe(true);
    expect(destination.hash).toBe('#entry-marker');
    expect(fixture.appLoads).toHaveBeenCalledTimes(1);
  }, 15_000);
});
