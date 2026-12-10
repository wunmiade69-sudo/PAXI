import {
  init,
  backButton,
  mainButton,
  viewport,
  themeParams,
  miniApp,
  initData,
  retrieveLaunchParams,
  retrieveRawInitData,
  hapticFeedback,
  cloudStorage,
} from '@telegram-apps/sdk-react';

/**
 * PAXI - Telegram Mini App SDK bootstrap (lib layer).
 *
 * The native APIs are preserved for Telegram launches. Standard browsers
 * skip launch-parameter parsing and continue to the safe web/auth surface.
 */
export function isTelegramMiniAppContext(): boolean {
  if (typeof window === 'undefined') return false;

  const webApp = window.Telegram?.WebApp;
  const query = new URLSearchParams(window.location.search);
  const hasLaunchParams = query.has('tgWebAppPlatform') || query.has('tgWebAppVersion');

  return Boolean(webApp?.initData || hasLaunchParams);
}

function syncTelegramViewportLayout(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const webApp = window.Telegram?.WebApp as any;
  const safeArea = webApp?.safeAreaInset ?? {};
  const contentSafeArea = webApp?.contentSafeAreaInset ?? {};
  const viewportTop = Math.max(Number(safeArea.top) || 0, Number(contentSafeArea.top) || 0);
  const viewportBottom = Math.max(Number(safeArea.bottom) || 0, Number(contentSafeArea.bottom) || 0);

  document.documentElement.style.setProperty('--paxi-telegram-content-safe-area-top', `${viewportTop}px`);
  document.documentElement.style.setProperty('--paxi-telegram-content-safe-area-bottom', `${viewportBottom}px`);
}

export function initTelegramSdk(): boolean {
  if (!isTelegramMiniAppContext()) {
    return false;
  }

  try {
    init();
    try { (miniApp as any).mountSync(); } catch {}
    try { (themeParams as any).mountSync(); } catch {}
    try { (viewport as any).mount(); } catch {}
    try { (viewport as any).expand?.(); } catch {}
    try { (webAppExpandFallback()); } catch {}
    try { (backButton as any).mount(); } catch {}
    try { (mainButton as any).mount(); } catch {}
    try { (initData as any).restore(); } catch {}
    syncTelegramViewportLayout();

    const webApp = window.Telegram?.WebApp as any;
    try { webApp?.onEvent?.('viewportChanged', syncTelegramViewportLayout); } catch {}
    try { window.visualViewport?.addEventListener('resize', syncTelegramViewportLayout); } catch {}
    return true;
  } catch (error) {
    console.warn('Telegram Mini App SDK initialization failed:', error);
    return false;
  }
}

function webAppExpandFallback(): void {
  const webApp = typeof window === 'undefined' ? undefined : (window.Telegram?.WebApp as any);
  try { webApp?.expand?.(); } catch {}
}

export const haptics = {
  impact: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'medium') => {
    try { (hapticFeedback as any).impactOccurred(style); } catch {}
  },
  notification: (type: 'error' | 'success' | 'warning') => {
    try { (hapticFeedback as any).notificationOccurred(type); } catch {}
  },
  selection: () => {
    try { (hapticFeedback as any).selectionChanged(); } catch {}
  },
};

/**
 * Opens a trusted, configured Telegram destination from an in-app user action.
 * Mini App hosts can ignore `window.open`, particularly on iOS, so prefer the
 * native bridge and use same-tab browser navigation only outside Telegram.
 */
export function openTelegramLink(rawUrl: string): boolean {
  if (typeof window === 'undefined') return false;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }

  // The backend validates destination hosts and bot start payloads before
  // returning task targets. Keep only a transport-scheme guard in this bridge.
  if (url.protocol !== 'https:' || url.username || url.password) return false;

  try {
    const webApp = window.Telegram?.WebApp as any;
    if (typeof webApp?.openTelegramLink === 'function') {
      webApp.openTelegramLink(url.href);
      return true;
    }

    window.location.assign(url.href);
    return true;
  } catch {
    return false;
  }
}

export const storage = {
  get: async (key: string): Promise<string | undefined> => {
    try {
      const values = await cloudStorage.getItem(key);
      return (values as any)[key];
    } catch {
      return undefined;
    }
  },
  set: async (key: string, value: string): Promise<void> => {
    try { await cloudStorage.setItem(key, value); } catch {}
  },
  delete: async (key: string): Promise<void> => {
    try { await (cloudStorage as any).deleteItem(key); } catch {}
  },
};

export const mainBtn = {
  show: (text: string, onClick: () => void) => {
    try {
      mainButton.setParams({ text, isVisible: true, isEnabled: true });
      mainButton.onClick(onClick);
    } catch {}
  },
  hide: () => {
    try {
      mainButton.setParams({ isVisible: false });
      mainButton.offClick(() => {});
    } catch {}
  },
  setLoading: (loading: boolean) => {
    try { mainButton.setParams({ isLoaderVisible: loading }); } catch {}
  },
};

export const backBtn = {
  show: (onClick: () => void) => {
    try { backButton.show(); backButton.onClick(onClick); } catch {}
  },
  hide: () => {
    try { backButton.hide(); backButton.offClick(() => {}); } catch {}
  },
};

export function syncTelegramTheme(): void {
  try {
    const params = (themeParams as any).state;
    if (!params || typeof document === 'undefined') return;
    Object.entries(params).forEach(([key, value]) => {
      if (value) {
        // Preserve host colors for diagnostics or future host-chrome work, but
        // never overwrite PAXI's application tokens with a Telegram light theme.
        const cssVarName = `--paxi-host-tg-${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
        document.documentElement.style.setProperty(cssVarName, value as string);
      }
    });
  } catch (error) {
    console.warn('Failed to sync Telegram theme:', error);
  }
}

export function getTelegramInitDataRaw(): string | undefined {
  // Read the raw payload directly from the SDK's launch-parameter helper.
  // This is available at native launch before the initData signal has fully
  // restored, so authentication never depends on hydration timing.
  try {
    const raw = retrieveRawInitData();
    if (typeof raw === 'string' && raw.trim()) {
      return raw;
    }
  } catch {}

  try {
    const raw = initData.raw();
    if (raw) return raw;
  } catch {}

  // Telegram exposes this value directly in the native WebApp bridge. This
  // fallback preserves server-side validation while avoiding a false
  // "not_in_telegram" result during SDK hydration.
  const nativeRaw = typeof window === 'undefined' ? undefined : window.Telegram?.WebApp?.initData;
  return typeof nativeRaw === 'string' && nativeRaw.trim() ? nativeRaw : undefined;
}

export type PaxiLocale = 'en' | 'es' | 'fr';

function normalizeLocale(languageCode: unknown): PaxiLocale | null {
  if (typeof languageCode !== 'string') return null;
  const language = languageCode.trim().toLowerCase().split(/[-_]/)[0];
  if (language === 'es') return 'es';
  if (language === 'fr') return 'fr';
  if (language === 'en') return 'en';
  return null;
}

export function resolvePaxiLocale(telegramLanguageCode: unknown, browserLanguageCode: unknown): PaxiLocale {
  return normalizeLocale(telegramLanguageCode) ?? normalizeLocale(browserLanguageCode) ?? 'en';
}

/** Prefer Telegram's account language, then the host browser language. */
export function getPaxiLocale(): PaxiLocale {
  try {
    const telegramLanguage = (window.Telegram?.WebApp as any)?.initDataUnsafe?.user?.language_code;
    const browserLanguage = typeof navigator !== 'undefined' ? navigator.language : undefined;
    return resolvePaxiLocale(telegramLanguage, browserLanguage);
  } catch {
    return 'en';
  }
}

export function getTelegramClientInfo(): { platform?: string; version?: string } {
  try {
    const launchParams = retrieveLaunchParams();
    return { platform: launchParams.platform as string, version: launchParams.version as string };
  } catch {
    return {};
  }
}
