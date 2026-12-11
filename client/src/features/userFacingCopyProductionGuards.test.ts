import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('player-facing copy guards', () => {
  it('uses plain airdrop language on the main reward surfaces', () => {
    const sources = [
      read('client/src/features/dashboard/components/MiningStatusCard.tsx'),
      read('client/src/features/spins/pages/SpinWheelPage.tsx'),
      read('client/src/features/referrals/pages/ReferralPage.tsx'),
      read('client/src/features/marketplace/pages/MarketplacePage.tsx'),
      read('client/src/features/mystery-boxes/pages/MysteryBoxPage.tsx'),
    ].join('\n');

    expect(sources).not.toContain('Verified reward terminal');
    expect(sources).not.toContain('Reward engine');
    expect(sources).not.toContain('Live ledger');
    expect(sources).not.toContain('server-recorded');
    expect(sources).not.toContain('server-timed');
  });

  it('keeps wallet instructions expandable without inventing fixed withdrawal terms', () => {
    const wallet = read('client/src/features/wallet/pages/WalletPage.tsx');
    expect(wallet).toContain('<details');
    expect(wallet).toContain('Wallet Guide');
    expect(wallet).toContain('BNB Smart Chain (BEP-20) USDT');
    expect(wallet).toContain('currently configured minimum, fees, and request limits in the Withdraw tab');
    expect(wallet).toContain('Final amounts are determined by the server.');
    // Policy is unresolved; copy must not select economics or quotas for it.
    expect(wallet).not.toContain('0.15% fee');
    expect(wallet).not.toContain('up to 3 requests each day');
    expect(wallet).not.toContain('Server-issued deposit address');
    expect(wallet).not.toContain('Server-calculated account total');
  });

  it('keeps task screens concise and centralizes detailed privacy guidance', () => {
    const tasks = read('client/src/features/tasks/pages/TasksPage.tsx');
    const templates = read('client/src/features/admin/components/sections/taskTemplates.ts');
    const gettingStarted = read('client/src/features/onboarding/GettingStarted.tsx');
    const privacy = read('client/src/features/privacy/pages/PrivacySafetyPage.tsx');

    expect(tasks).not.toContain('artificial likes');
    expect(tasks).not.toContain('Never share passwords');
    expect(templates).not.toContain('Never provide Telegram passwords');
    expect(templates).not.toContain('artificial likes');
    expect(gettingStarted).not.toContain('Opening a link or uploading a screenshot does not complete a task');
    expect(privacy).toContain('Telegram login code (OTP)');
    expect(privacy).toContain('wallet recovery phrase');
    expect(privacy).toContain('artificial engagement');
  });

  it('uses friendly authentication copy instead of ledger and settlement jargon', () => {
    const auth = read('client/src/features/auth/pages/AuthenticationPage.tsx');
    expect(auth).not.toContain('Reward ledger');
    expect(auth).not.toContain('server settled');
    expect(auth).not.toContain('Authorize your account console');
    expect(auth).toContain('Open your account');
  });
});
