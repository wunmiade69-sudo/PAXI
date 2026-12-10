import { chromium } from '/home/ubuntu/.local/share/pnpm/store/v11/links/@/playwright/1.62.1/5b815a5747caaeedceab8fe05c7ba4519832fa8f0bcd00e5f23a0b3dbb138261/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const targetOrigin = process.env.PAXI_TARGET_ORIGIN ?? 'https://paxilaunch-lpegalf7.manus.space';
const launchPath = process.env.PAXI_LAUNCH_PATH ?? '/launch-49280689';
const verificationPath = process.env.PAXI_VERIFY_PATH ?? '';
const targetUrl = `${targetOrigin}${launchPath}#tgWebAppData=query_id%3Dsimulation%26auth_date%3D0%26hash%3Dinvalid&tgWebAppVersion=7.10&tgWebAppPlatform=ios`;
const outputDir = '/home/ubuntu/paxi-launch-v2/qa/simulations';
const outputPath = `${outputDir}/authenticated-native-bridge-simulation.json`;
const screenshotPath = `${outputDir}/authenticated-native-bridge-simulation.png`;
const now = new Date().toISOString();
const userId = '00000000-0000-4000-8000-000000000001';
const authId = '00000000-0000-4000-8000-000000000002';

mkdirSync(outputDir, { recursive: true });

const events = [];
const record = (kind, value) => events.push({ kind, value: String(value).slice(0, 360) });
const json = (route, data, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify(data),
});

const browser = await chromium.launch({
  headless: true,
  executablePath: '/usr/bin/chromium',
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Telegram-Android/11.0',
});

await context.addInitScript(() => {
  const listeners = new Map();
  const invoke = (callback, ...args) => {
    if (typeof callback === 'function') callback(...args);
  };
  const mainButton = {
    show() {}, hide() {}, enable() {}, disable() {}, showProgress() {}, hideProgress() {},
    setText() {}, onClick() {}, offClick() {}, setParams() {},
  };
  const backButton = { show() {}, hide() {}, onClick() {}, offClick() {} };
  const cloudStorage = {
    getItem(key, callback) { invoke(callback, null, null); },
    setItem(key, value, callback) { invoke(callback, null, true); },
    removeItem(key, callback) { invoke(callback, null, true); },
  };

  window.TelegramWebviewProxy = { postEvent() {} };
  window.Telegram = {
    WebApp: {
      initData: 'query_id=simulation&auth_date=0&hash=invalid',
      initDataUnsafe: {},
      version: '7.10',
      platform: 'ios',
      colorScheme: 'dark',
      themeParams: { bg_color: '#0F0D1B', text_color: '#F5F3FA' },
      ready() {}, expand() {}, close() {}, sendData() {},
      setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {},
      onEvent(event, callback) { listeners.set(event, callback); },
      offEvent(event) { listeners.delete(event); },
      MainButton: mainButton,
      BackButton: backButton,
      HapticFeedback: { impactOccurred() {}, notificationOccurred() {}, selectionChanged() {} },
      CloudStorage: cloudStorage,
    },
  };
});

const page = await context.newPage();
page.on('console', (message) => record(`console:${message.type()}`, message.text()));
page.on('pageerror', (error) => record('pageerror', error.message));
page.on('requestfailed', (request) => record('requestfailed', `${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`));
page.on('response', (response) => {
  if (response.status() >= 400) record('response', `${response.status()} ${response.url()}`);
});

await page.route('**/functions/v1/telegram-auth', (route) => json(route, {
  email: 'tg-simulation@users.paxi.internal',
  tokenHash: 'simulation-token-hash',
  sessionId: null,
  isAdmin: false,
}));

await page.route('**/auth/v1/verify**', (route) => json(route, {
  access_token: 'simulation.access.token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: 'simulation-refresh-token',
  user: {
    id: authId,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'tg-simulation@users.paxi.internal',
    app_metadata: {},
    user_metadata: {},
    created_at: now,
  },
}));

await page.route('**/rest/v1/**', (route) => {
  const table = new URL(route.request().url()).pathname.split('/').pop();
  if (table === 'users') {
    return json(route, [{
      id: userId,
      telegram_id: 999999999,
      telegram_username: 'simulation',
      first_name: 'Simulation',
      last_name: 'User',
      photo_url: null,
      language_code: 'en',
      is_banned: false,
      last_login_at: now,
      created_at: now,
    }]);
  }
  if (table === 'wallets') {
    return json(route, [{
      id: '00000000-0000-4000-8000-000000000003',
      user_id: userId,
      balance_points: '0',
      balance_tokens: '0',
      balance_usdt: '0',
      updated_at: now,
    }]);
  }
  if (table === 'user_xp') return json(route, [{ current_xp: '0', current_level: 1 }]);
  if (table === 'levels_config') return json(route, [
    { level_number: 1, xp_required: '0', title: 'Novice' },
    { level_number: 2, xp_required: '1000', title: 'Explorer' },
  ]);
  return json(route, []);
});

await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30_000 }).catch((error) => record('navigation', error.message));
await page.waitForTimeout(7_000);

if (verificationPath) {
  await page.goto(`${targetOrigin}${verificationPath}`, { waitUntil: 'networkidle', timeout: 30_000 }).catch((error) => record('verification-navigation', error.message));
  await page.waitForTimeout(3_000);
}

const result = {
  targetUrl,
  title: await page.title(),
  path: await page.evaluate(() => window.location.pathname),
  bodyText: await page.locator('body').innerText(),
  bodyHtmlLength: await page.locator('body').evaluate((body) => body.innerHTML.length),
  events,
};

await page.screenshot({ path: screenshotPath, fullPage: true });
writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
await browser.close();

console.log(outputPath);
