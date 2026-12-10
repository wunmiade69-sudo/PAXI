import { describe, expect, it } from 'vitest';
import { resolvePaxiLocale } from './telegramClient';

describe('resolvePaxiLocale', () => {
  it('prefers a supported Telegram language over the browser language', () => {
    expect(resolvePaxiLocale('es', 'fr-FR')).toBe('es');
    expect(resolvePaxiLocale('fr-FR', 'es-ES')).toBe('fr');
  });

  it('normalizes regional language tags', () => {
    expect(resolvePaxiLocale(undefined, 'es-MX')).toBe('es');
    expect(resolvePaxiLocale(undefined, 'fr_CA')).toBe('fr');
  });

  it('falls back to English for unsupported or unavailable languages', () => {
    expect(resolvePaxiLocale('de', 'it-IT')).toBe('en');
    expect(resolvePaxiLocale(undefined, undefined)).toBe('en');
  });
});
