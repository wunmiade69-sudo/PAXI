import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/ubuntu/.local/share/pnpm/store/v11/links/@/playwright/1.62.1/5b815a5747caaeedceab8fe05c7ba4519832fa8f0bcd00e5f23a0b3dbb138261/node_modules/playwright');

const targetOrigin = process.env.PAXI_TARGET_ORIGIN ?? 'http://localhost:3000';
const targetUrl = `${targetOrigin}/spin-wheel#tgWebAppData=query_id%3Dbalance-simulation%26auth_date%3D0%26hash%3Dinvalid&tgWebAppVersion=7.10&tgWebAppPlatform=ios`;
const outputDir = '/home/ubuntu/paxi-launch-v2/qa/simulations';
const outputPath = `${outputDir}/spin-balance-refresh-simulation.json`;
const now = new Date().toISOString();
const userId = '00000000-0000-4000-8000-000000000001';
const authId = '00000000-0000-4000-8000-000000000002';

mkdirSync(outputDir, { recursive: true });
const events = [];
const record = (kind, value) => events.push({ kind, value: String(value).slice(0, 360) });
const json = (route, data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

let spinGranted = false;
const walletBalances = [];
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium' });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Telegram-Android/11.0',
});

await context.addInitScript(() => {
  const mainButton = { show() {}, hide() {}, enable() {}, disable() {}, showProgress() {}, hideProgress() {}, setText() {}, onClick() {}, offClick() {}, setParams() {} };
  const backButton = { show() {}, hide() {}, onClick() {}, offClick() {} };
  window.TelegramWebviewProxy = { postEvent() {} };
  window.Telegram = {
    WebApp: {
      initData: 'query_id=balance-simulation&auth_date=0&hash=invalid', initDataUnsafe: {}, version: '7.10', platform: 'ios', colorScheme: 'dark',
      themeParams: { bg_color: '#0F0D1B', text_color: '#F5F3FA' }, ready() {}, expand() {}, close() {}, sendData() {}, setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {},
      onEvent() {}, offEvent() {}, MainButton: mainButton, BackButton: backButton,
      HapticFeedback: { impactOccurred() {}, notificationOccurred() {}, selectionChanged() {} },
      CloudStorage: { getItem(_key, callback) { callback(null, null); }, setItem(_key, _value, callback) { callback(null, true); }, removeItem(_key, callback) { callback(null, true); } },
    },
  };
});

const page = await context.newPage();
page.on('console', (message) => record(`console:${message.type()}`, message.text()));
page.on('pageerror', (error) => record('pageerror', error.message));
page.on('response', (response) => { if (response.status() >= 400) record('response', `${response.status()} ${response.url()}`); });

await page.route('**/functions/v1/telegram-auth', (route) => json(route, { email: 'tg-simulation@users.paxi.internal', tokenHash: 'simulation-token-hash', sessionId: null, isAdmin: false }));
await page.route('**/auth/v1/verify**', (route) => json(route, {
  access_token: 'simulation.access.token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'simulation-refresh-token',
  user: { id: authId, aud: 'authenticated', role: 'authenticated', email: 'tg-simulation@users.paxi.internal', app_metadata: {}, user_metadata: {}, created_at: now },
}));
await page.route('**/functions/v1/spin-wheel-spin', (route) => {
  spinGranted = true;
  return json(route, [{ reward_config_id: 'reward-points-100', reward_label: '100 Points', reward_type: 'currency', currency_type: 'points', amount: '100', item_id: null, item_quantity: null, xp_amount: null, bonus_lucky_draw_tickets: 0, bonus_booster_name: null }]);
});
await page.route('**/rest/v1/**', (route) => {
  const table = new URL(route.request().url()).pathname.split('/').pop();
  if (table === 'users') return json(route, [{ id: userId, telegram_id: 999999999, telegram_username: 'simulation', first_name: 'Simulation', last_name: 'User', photo_url: null, language_code: 'en', is_banned: false, last_login_at: now, created_at: now }]);
  if (table === 'wallets') {
    const balance = spinGranted ? '100' : '0';
    walletBalances.push(balance);
    return json(route, [{ id: '00000000-0000-4000-8000-000000000003', user_id: userId, balance_points: balance, balance_tokens: '0', balance_usdt: '0', updated_at: now }]);
  }
  if (table === 'user_xp') return json(route, [{ current_xp: '0', current_level: 1 }]);
  if (table === 'levels_config') return json(route, [{ level_number: 1, xp_required: '0', title: 'Novice' }, { level_number: 2, xp_required: '1000', title: 'Explorer' }]);
  if (table === 'spin_rewards') return json(route, [{ reward_config_id: 'reward-points-100', color: '#2563eb', icon: '💠', probability_weight: 1, reward_config: { label: '100 Points', type: 'currency', amount: '100', item_quantity: null } }]);
  if (table === 'spin_wheel_config') return json(route, { cooldown_minutes: 0, max_daily_spins: 20, is_active: true });
  return json(route, []);
});

await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30_000 }).catch((error) => record('navigation', error.message));
await page.getByRole('button', { name: /spin the wheel/i }).click({ timeout: 12_000 }).catch((error) => record('spinClick', error.message));
await page.waitForTimeout(10_000);

const bodyText = await page.locator('body').innerText();
const result = { targetUrl, spinGranted, walletBalances, pointsBalanceUpdated: /100\s+PTS/.test(bodyText), bodyText, events };
writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
await browser.close();
console.log(outputPath);
