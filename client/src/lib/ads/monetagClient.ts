import { configService } from '@/lib/config/configService';

// PAXI startup resilience: this wrapper keeps the original ad UI intact while
// separating non-rewarded automatic interstitials from verified opt-in rewards.
// Monetag is loaded asynchronously only after PAXI has rendered, so provider
// compatibility errors can never block Telegram Mini App startup.
type MonetagInAppSettings = {
  frequency?: number;
  capping?: number;
  interval?: number;
  timeout?: number;
  everyPage?: boolean;
};

export interface MonetagRewardResult {
  reward_event_type?: 'valued' | 'non_valued';
  ymid?: string;
  zone_id?: number;
  request_var?: string;
  estimated_price?: number;
}

type MonetagShowOptions = {
  type: 'inApp' | 'end';
  ymid?: string;
  requestVar?: string;
  catchIfNoFeed?: boolean;
  inAppSettings?: MonetagInAppSettings;
};

type MonetagShowFn = {
  (options: MonetagShowOptions): Promise<MonetagRewardResult | void>;
};

const MONETAG_SCRIPT_ID = 'paxi-monetag-sdk';
const MONETAG_SDK_URL = 'https://libtl.com/sdk.js';
let monetagLoadPromise: Promise<MonetagShowFn | null> | null = null;
let presentationActive = false;

function getMonetagShowFn(): MonetagShowFn | null {
  const fnName = `show_${configService.getConfig().monetagZoneId}`;
  const fn = (window as unknown as Record<string, unknown>)[fnName];
  return typeof fn === 'function' ? (fn as MonetagShowFn) : null;
}

/**
 * Load Monetag only when an already-authorized action needs an ad. Loading the
 * third-party SDK from index.html caused it to run Telegram APIs before React
 * mounted; an unsupported host API must not be able to blank the whole app.
 */
async function loadMonetagSdk(): Promise<MonetagShowFn | null> {
  const available = getMonetagShowFn();
  if (available) return available;

  if (monetagLoadPromise) return monetagLoadPromise;

  monetagLoadPromise = new Promise((resolve) => {
    const existing = document.getElementById(MONETAG_SCRIPT_ID) as HTMLScriptElement | null;
    const script = existing ?? document.createElement('script');
    let settled = false;

    const finish = (show: MonetagShowFn | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      // A failed tag will not emit load again. Remove only our own tag so a
      // later explicit tap can actually retry instead of waiting on dead DOM.
      if (!show && script.id === MONETAG_SCRIPT_ID) script.remove();
      resolve(show);
    };
    const onLoad = () => finish(getMonetagShowFn());
    const onError = () => finish(null);

    const timeoutId = window.setTimeout(() => finish(getMonetagShowFn()), 7_500);

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });

    if (!existing) {
      const zoneId = String(configService.getConfig().monetagZoneId);
      script.id = MONETAG_SCRIPT_ID;
      script.async = true;
      script.src = MONETAG_SDK_URL;
      script.dataset.zone = zoneId;
      script.dataset.sdk = `show_${zoneId}`;
      document.head.appendChild(script);
    }
  });

  const loaded = await monetagLoadPromise;
  if (!loaded) monetagLoadPromise = null;
  return loaded;
}

/** Load code only, never present or preload an advert or consume a reward slot. */
export async function prepareRewardedAd(): Promise<void> {
  if (!await loadMonetagSdk()) {
    throw new Error('Ads could not load. Check your connection or content blocker, then tap Watch ad to try again. No reward session was started.');
  }
}

/**
 * Displays one non-rewarded automatic interstitial after the authenticated
 * server cooldown grants a slot. Timing and cross-reopen enforcement live in
 * the server; this client method only asks Monetag to render the ad.
 */
export async function showAutomaticInAppAd(canPresent: () => boolean = () => true): Promise<void> {
  if (presentationActive || !canPresent()) return;
  presentationActive = true;
  try {
    const show = await loadMonetagSdk();
    if (!canPresent()) return;
    if (!show) throw new Error('Ad SDK is not available');
    await show({
      type: 'inApp',
      inAppSettings: {
        // The PAXI backend releases at most one slot per account every
        // 40 minutes. This conservative SDK cap prevents rapid local repeats.
        frequency: 1,
        capping: 1,
        interval: 14400,
        timeout: 1,
        everyPage: false,
      },
      catchIfNoFeed: true,
    });
  } catch {
    console.warn('Monetag automatic interstitial could not be shown');
  } finally {
    presentationActive = false;
  }
}

/**
 * Shows a user-initiated Rewarded Interstitial. The returned result is used
 * only for UI feedback; points are issued solely by the Monetag server
 * postback after it verifies a valued event.
 */
export async function showRewardedAd(
  trackingId: string,
  requestVar: string,
  canPresent: () => boolean = () => true,
): Promise<MonetagRewardResult> {
  if (presentationActive || !canPresent()) throw new Error('Another ad is active or this session is no longer current.');
  presentationActive = true;
  try {
    const show = await loadMonetagSdk();
    if (!canPresent()) throw new Error('Ad session is no longer current.');
    if (!show) throw new Error('Ad SDK is not available');
    const result = await show({ type: 'end', ymid: trackingId, requestVar, catchIfNoFeed: true });
    return result ?? {};
  } finally { presentationActive = false; }
}
