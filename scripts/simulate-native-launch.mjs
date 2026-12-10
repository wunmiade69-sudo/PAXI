import { chromium } from '/home/ubuntu/.local/share/pnpm/store/v11/links/@/playwright/1.62.1/5b815a5747caaeedceab8fe05c7ba4519832fa8f0bcd00e5f23a0b3dbb138261/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const targetUrl = 'https://paxilaunch-lpegalf7.manus.space/launch-49280689?tgWebAppPlatform=ios&tgWebAppVersion=7.10&tgWebAppData=query_id%3Dsimulation%26auth_date%3D0%26hash%3Dinvalid';
const outputDir = '/home/ubuntu/paxi-launch-v2/qa/simulations';
const outputPath = `${outputDir}/native-bridge-simulation.json`;
const screenshotPath = `${outputDir}/native-bridge-simulation.png`;

mkdirSync(outputDir, { recursive: true });

const events = [];
const record = (kind, value) => events.push({ kind, value: String(value).slice(0, 300) });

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

await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30_000 }).catch((error) => record('navigation', error.message));
await page.waitForTimeout(7_000);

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
