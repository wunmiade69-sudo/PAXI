import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GettingStarted } from './GettingStarted';

const fixture = vi.hoisted(() => ({ hidden: false, persistent: true, hide: vi.fn() }));
vi.mock('./guidePreference', () => ({ readGuidePreference: () => ({ hidden: fixture.hidden, persistent: fixture.persistent }), hideGuide: fixture.hide }));
const render = (autoStart = true, ownerId = 'account-a') => renderToStaticMarkup(<MemoryRouter><GettingStarted ownerId={ownerId} autoStart={autoStart} /></MemoryRouter>);
beforeEach(() => { fixture.hidden = false; fixture.persistent = true; vi.clearAllMocks(); });
describe('non-blocking first-time guide', () => {
  it('offers a dismissible first step without writing preferences on render', () => {
    const html = render(); expect(html).toContain('Step 1 of 4'); expect(html).toContain('Dismiss guide'); expect(html).toContain('shortcuts, not proof'); expect(fixture.hide).not.toHaveBeenCalled();
  });
  it('keeps replay available after dismissal and in Profile without auto-opening', () => {
    fixture.hidden = true; expect(render()).toContain('Replay tutorial');
    fixture.hidden = false; expect(render(false)).toContain('Replay tutorial'); expect(render(false)).not.toContain('Step 1 of 4');
  });
  it('explains unavailable storage instead of blocking use', () => { fixture.persistent = false; expect(render()).toContain('Storage is unavailable'); });
  it('does not create a shared guest preference', () => { expect(render(true, '')).toBe(''); expect(fixture.hide).not.toHaveBeenCalled(); });
});
