import { afterEach, describe, expect, it, vi } from 'vitest';
import { guidePreferenceKey, hideGuide, readGuidePreference } from './guidePreference';

afterEach(() => vi.unstubAllGlobals());
describe('local, account-specific tutorial preference', () => {
  it('does not reuse another account’s dismissal', () => {
    const values = new Map<string, string>();
    const storage = { getItem: vi.fn((key: string) => values.get(key)), setItem: vi.fn((key: string, value: string) => { values.set(key, value); }) };
    vi.stubGlobal('window', { localStorage: storage });
    expect(readGuidePreference('pref-a').hidden).toBe(false);
    expect(hideGuide('pref-a')).toBe(true);
    expect(values.get(guidePreferenceKey('pref-a'))).toBe('hidden');
    expect(readGuidePreference('pref-a').hidden).toBe(true);
    expect(readGuidePreference('pref-b').hidden).toBe(false);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
  it('contains throwing storage getters and remembers dismissal for this app session', () => {
    vi.stubGlobal('window', Object.defineProperty({}, 'localStorage', { get() { throw new Error('Blocked'); } }));
    expect(readGuidePreference('blocked-a')).toEqual({ hidden: false, persistent: false });
    expect(hideGuide('blocked-a')).toBe(false);
    expect(readGuidePreference('blocked-a')).toEqual({ hidden: true, persistent: false });
    expect(readGuidePreference('blocked-b').hidden).toBe(false);
  });
  it('handles unavailable browser globals and full storage without throwing', () => {
    vi.stubGlobal('window', undefined);
    expect(hideGuide('no-browser')).toBe(false);
    expect(readGuidePreference('no-browser').hidden).toBe(true);
    vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem: () => { throw new Error('Quota exceeded'); } } });
    expect(hideGuide('quota')).toBe(false); expect(readGuidePreference('quota')).toEqual({ hidden: true, persistent: false });
  });
});
