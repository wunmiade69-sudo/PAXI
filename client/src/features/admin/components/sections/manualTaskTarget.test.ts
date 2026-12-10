import { describe, expect, it } from 'vitest';
import { normalizeManualTaskTarget } from '../../../../../../supabase/functions/_shared/manualTaskTarget';

describe('manual task target validation', () => {
  it.each([
    ['linkedin', 'paxi', 'https://www.linkedin.com/company/paxi/'],
    ['facebook', 'PAXI', 'https://www.facebook.com/PAXI'],
    ['tiktok', 'PaxiWeb3', 'https://www.tiktok.com/@PaxiWeb3'],
    ['youtube', 'PaxiWeb3', 'https://www.youtube.com/@PaxiWeb3'],
    ['website', 'example.org', 'https://example.org/mission'],
  ] as const)('accepts a valid %s target', (provider, identifier, url) => {
    expect(normalizeManualTaskTarget(provider, identifier, url)).not.toBeNull();
  });

  it('accepts known legacy providers and the staged bot provider', () => {
    expect(normalizeManualTaskTarget('x', 'PaxiWeb3', 'https://x.com/PaxiWeb3')).not.toBeNull();
    expect(normalizeManualTaskTarget('reddit', 'PAXI', 'https://www.reddit.com/r/PAXI/')).not.toBeNull();
    expect(normalizeManualTaskTarget('telegram_bot', 'PaxiBot', 'https://t.me/PaxiBot?start=paxi')).not.toBeNull();
  });

  it.each([
    ['linkedin', 'paxi', 'https://linkedin.com.attacker.example/company/paxi'],
    ['facebook', 'paxi', 'https://facebook.com.evil.test/paxi'],
    ['tiktok', 'paxi', 'https://www.tiktok.com/@someone-else'],
    ['youtube', 'PaxiWeb3', 'https://www.youtube.com/@someone-else'],
    ['website', 'localhost', 'https://localhost/admin'],
    ['website', '127.0.0.1', 'https://127.0.0.1/secret'],
    ['website', 'example.org', 'http://example.org/mission'],
    ['youtube', 'PaxiWeb3', 'javascript:alert(1)'],
  ] as const)('rejects invalid or mismatched %s destination', (provider, identifier, url) => {
    expect(normalizeManualTaskTarget(provider, identifier, url)).toBeNull();
  });
});
