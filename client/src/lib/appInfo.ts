/**
 * Static app metadata for the About Us screen. Website is still a
 * placeholder - swap in the real URL once it exists.
 */

export const APP_VERSION = '0.2.1';
export const APP_BUILD_NAME = 'Beta v0.2 - Core Wallet + Manage/Guide/Discover';

export interface AboutLink {
  label: string;
  url: string;
}

export const ABOUT_LINKS: AboutLink[] = [
  { label: 'Website', url: '#' },
  { label: 'X / Twitter', url: 'https://x.com/PaxiToken' },
  { label: 'Telegram', url: 'https://telegram.me/paxiofficial' },
];

export const SUPPORT_EMAIL = 'paxisupport@gmail.com';

export const TOKEN_STORY = `PAXI takes its name from "pax" - peace. Crypto wallets today force a tradeoff between control and convenience: self-custody usually means fumbling between chains, apps, and seed phrases, while convenience usually means giving up your keys to someone else. PAXI exists to close that gap - one wallet, multiple chains and multiple wallets side by side, without handing custody to anyone.

The WPAXI token carries that same idea into the network itself: a way to align everyone actually using the wallet - through fees, referrals, and governance - rather than just the earliest holders. It launches once the wallet itself is solid, not before - utility first, token second.`;
