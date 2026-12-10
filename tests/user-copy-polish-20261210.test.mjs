import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('brand footer uses a compact quiet treatment', () => {
  const footer = read('../client/src/shared/layouts/BrandFooter.tsx');
  assert.match(footer, /text-\[10px\]/);
  assert.match(footer, /py-3/);
  assert.match(footer, /Adegoke Technologies Limited/);
});

test('ordinary wallet rate note does not expose exchange provider branding', () => {
  const note = read('../client/src/features/wallet/components/UsdtRateNote.tsx');
  assert.doesNotMatch(note, /Kraken/);
  assert.match(note, /Live market estimate/);
});

test('wallet deposit status uses plain-language progress', () => {
  const wallet = read('../client/src/features/wallet/pages/WalletPage.tsx');
  const errors = read('../client/src/features/wallet/services/depositErrorMessages.ts');
  assert.match(wallet, /Being confirmed/);
  assert.match(errors, /Your transfer is still being confirmed/);
  assert.doesNotMatch(errors, /required BSC confirmations/);
});

test('streak recovery explains monthly allowance in everyday language', () => {
  const recovery = read('../client/src/features/checkins/components/StreakRecoveryCard.tsx');
  assert.match(recovery, /up to 4 times each month/i);
  assert.match(recovery, /chances reset/);
  assert.doesNotMatch(recovery, /UTC calendar month/);
});
