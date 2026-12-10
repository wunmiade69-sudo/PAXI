/**
 * PAXI Telegram-native referral routing:
 * create only documented Main Mini App `startapp` URLs, preserve the compact
 * dark-console product flow, and never treat a browser URL as attribution.
 * The server validates Telegram initData + start_param before it may attach a referral.
 */
const TELEGRAM_BOT_USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}Bot$/;
const REFERRAL_START_PARAM = /^[A-Z0-9]{8}$/;

function normalizeBotUsername(value: string): string | null {
  const candidate = value.replace(/^@/, '').trim();
  return TELEGRAM_BOT_USERNAME.test(candidate) ? candidate : null;
}

function normalizeReferralCode(value: string): string | null {
  const candidate = value.trim().toUpperCase();
  return REFERRAL_START_PARAM.test(candidate) ? candidate : null;
}

/**
 * A Main Mini App direct link delivers the opaque referral code as Telegram's
 * `start_param` / `tgWebAppStartParam` launch value. The URL needs a configured
 * Main Mini App in BotFather; `?start=` only targets the bot chat and does not
 * reliably launch the Mini App with an attributable referral context.
 */
export function buildTelegramReferralLink(botUsername: string, referralCode: string): string | null {
  const bot = normalizeBotUsername(botUsername);
  const code = normalizeReferralCode(referralCode);
  if (!bot || !code) return null;

  return `https://t.me/${bot}?startapp=${code}`;
}

/** Creates the documented HTTPS share route, safe for native Telegram and browser fallbacks. */
export function buildTelegramReferralShareLink(referralLink: string): string {
  const shareUrl = new URL('https://t.me/share/url');
  shareUrl.searchParams.set('url', referralLink);
  shareUrl.searchParams.set('text', 'Join me on PAXI and build your mining progress together.');
  return shareUrl.toString();
}
