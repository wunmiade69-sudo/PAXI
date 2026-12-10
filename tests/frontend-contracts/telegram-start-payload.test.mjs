import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSource } from './helpers.mjs';

test('Telegram /start referral payload is handed off through signed Main Mini App start_param', async () => {
  const webhook = await readSource('supabase/functions/telegram-webhook/index.ts');
  const auth = await readSource('supabase/functions/telegram-auth/index.ts');
  assert.match(webhook, /text\.match\(\/\^\\\/start/);
  assert.match(webhook, /\^a_\[A-Za-z0-9\]\{8\}\$/);
  assert.match(webhook, /\?startapp=\$\{encodeURIComponent\(referralPayload\)\}/);
  assert.match(auth, /rawCandidate\.startsWith\('A_'\)/);
  assert.match(auth, /validateTelegramInitData\(body\.initData/);
  assert.match(auth, /\.from\('referral_codes'\)/);
  assert.match(auth, /!existingUser && referredByCode/);
});

test('Splash route exits to authentication unless an authenticated bootstrap exists', async () => {
  const splash = await readSource('client/src/features/auth/components/SplashScreen.tsx');
  assert.match(splash, /useAuthStore\(\(state\) => state\.status\)/);
  assert.match(splash, /authStatus === 'authenticated' && bootstrap \? '\/dashboard' : '\/auth'/);
});
