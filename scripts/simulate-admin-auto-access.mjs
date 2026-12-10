import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '/home/ubuntu/.local/share/pnpm/store/v11/links/@/playwright/1.62.1/5b815a5747caaeedceab8fe05c7ba4519832fa8f0bcd00e5f23a0b3dbb138261/node_modules/playwright/index.mjs';

const targetOrigin = process.env.PAXI_TARGET_ORIGIN ?? 'http://localhost:3000';
const outputDir = '/home/ubuntu/paxi-launch-v2/qa/simulations';
const outputPath = `${outputDir}/admin-auto-access-simulation.json`;
const adminSession = {
  isAdmin: true,
  adminUserId: '00000000-0000-4000-8000-000000000004',
  role: 'Super Admin',
  permissions: { dashboard: { view: true } },
  sessionToken: 'simulation-admin-session',
  sessionId: '00000000-0000-4000-8000-000000000005',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

mkdirSync(outputDir, { recursive: true });
const events = [];
const record = (kind, value) => events.push({ kind, value: String(value).slice(0, 360) });

const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium' });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });

await context.addInitScript(() => {
  const mainButton = { show() {}, hide() {}, enable() {}, disable() {}, showProgress() {}, hideProgress() {}, setText() {}, onClick() {}, offClick() {}, setParams() {} };
  window.Telegram = {
    WebApp: {
      initData: 'query_id=simulation&auth_date=0&hash=invalid',
      initDataUnsafe: {}, version: '7.10', platform: 'ios', colorScheme: 'dark',
      themeParams: { bg_color: '#0F0D1B', text_color: '#F5F3FA' },
      ready() {}, expand() {}, close() {}, onEvent() {}, offEvent() {},
      setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {},
      MainButton: mainButton, BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
      HapticFeedback: { impactOccurred() {}, notificationOccurred() {}, selectionChanged() {} },
      CloudStorage: { getItem(_key, callback) { callback(null, null); }, setItem(_key, _value, callback) { callback(null, true); } },
    },
  };
});

const page = await context.newPage();
page.on('pageerror', (error) => record('pageerror', error.message));
page.on('console', (message) => message.type() === 'error' && record('console:error', message.text()));
await page.route('**/functions/v1/admin-auth', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(adminSession) }));
await page.route('**/functions/v1/telegram-auth', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'simulation@paxi.internal', tokenHash: 'simulation-token', isAdmin: true }) }));
await page.route('**/auth/v1/verify**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'simulation.token', refresh_token: 'simulation.refresh', token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'simulation@paxi.internal', app_metadata: {}, user_metadata: {} } }) }));
await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));

await page.goto(`${targetOrigin}/admin/auth#tgWebAppData=query_id%3Dsimulation%26auth_date%3D0%26hash%3Dinvalid&tgWebAppVersion=7.10&tgWebAppPlatform=ios`, { waitUntil: 'networkidle', timeout: 30_000 }).catch((error) => record('navigation', error.message));
await page.waitForTimeout(4_000);

const result = {
  targetOrigin,
  path: await page.evaluate(() => window.location.pathname),
  bodyText: (await page.locator('body').innerText()).slice(0, 800),
  adminSessionSet: await page.evaluate(() => window.location.pathname === '/admin/dashboard'),
  events,
};
writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
await browser.close();
console.log(outputPath);
