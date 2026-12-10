import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = existsSync(resolve(process.cwd(), 'supabase'))
  ? process.cwd()
  : resolve(process.cwd(), 'paxi-launch-v2');

const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('economy production guards', () => {
  it('does not expose a development wallet or fabricated balance', () => {
    const source = read('client/src/features/wallet/services/walletService.ts');
    expect(source).not.toContain('dev-wallet');
    expect(source).not.toContain('dev-user');
    expect(source).not.toContain('balancePoints: \'1000\'');
    expect(source).not.toContain('VITE_APP_ENV');
  });

  it('does not invent referral identities when the server has no display name', () => {
    const source = read('client/src/features/referrals/services/referralService.ts');
    expect(source).not.toContain('A new user');
    expect(source).toContain("'Telegram user'");
    expect(source).toContain('get_my_referral_status');
  });

  it('rejects malformed marketplace rows and weak purchase idempotency fallbacks', () => {
    const source = read('client/src/features/marketplace/services/marketplaceService.ts');
    expect(source).toContain('Number.isFinite(priceAmount)');
    expect(source).toContain("['points', 'tokens', 'usdt'].includes(priceCurrency)");
    expect(source).not.toContain('Math.random()');
    expect(source).toContain('crypto.randomUUID()');
  });
});
