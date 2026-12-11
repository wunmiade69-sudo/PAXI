export const MANUAL_TASK_PROVIDERS = [
  'x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube',
] as const;
export type ManualTaskProvider = typeof MANUAL_TASK_PROVIDERS[number];

// Providers added beyond the original X/Reddit release remain behind the
// owner-controlled manual-evidence release gate until the staged DB change
// and review/claim acceptance checks have passed.
export const isExternalTaskProvider = (provider: unknown) =>
  provider === 'telegram_bot' || provider === 'website' ||
  provider === 'linkedin' || provider === 'facebook' ||
  provider === 'tiktok' || provider === 'youtube';

type NormalizedTarget = { identifier: string; url: string };

function isSafePublicHost(host: string): boolean {
  return host.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) &&
    !/(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(host);
}

function same(value: string | undefined, expected: string): boolean {
  return typeof value === 'string' && value.toLowerCase() === expected.toLowerCase();
}

/**
 * Validate administrator-entered public destinations only. This function
 * never fetches a destination and never treats a URL open as task completion.
 * Restricting the host and canonical path blocks javascript:, credentials,
 * arbitrary redirects and lookalike platform domains.
 */
export function normalizeManualTaskTarget(
  provider: unknown,
  identifier: unknown,
  targetUrl: unknown,
): NormalizedTarget | null {
  if (typeof identifier !== 'string' || typeof targetUrl !== 'string' || targetUrl.length > 2_048) return null;
  if (!MANUAL_TASK_PROVIDERS.includes(provider as ManualTaskProvider)) return null;

  const rawId = identifier.trim();
  const id = provider === 'reddit' ? rawId.replace(/^r\//i, '')
    : ['x', 'tiktok', 'youtube', 'linkedin', 'facebook', 'telegram_bot'].includes(provider as string) ? rawId.replace(/^@/, '')
    : rawId;
  if (!id || id.length > 80) return null;

  try {
    const url = new URL(targetUrl.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);

    if (provider === 'x' && /^[A-Za-z0-9_]{1,15}$/.test(id) &&
      ['x.com', 'www.x.com'].includes(host) && parts.length === 1 && same(parts[0], id)) {
      return { identifier: id, url: url.toString() };
    }
    if (provider === 'reddit' && /^[A-Za-z0-9_]{3,21}$/.test(id) &&
      ['reddit.com', 'www.reddit.com'].includes(host) && parts.length === 2 &&
      same(parts[0], 'r') && same(parts[1], id)) {
      return { identifier: id, url: url.toString() };
    }
    if (provider === 'telegram_bot' && /^(?=.{4,32}$)[A-Za-z][A-Za-z0-9_]*$/i.test(id) &&
      ['t.me', 'www.t.me'].includes(host) && parts.length === 1 && same(parts[0], id)) {
      // Telegram bot deep links use start=; Mini App links use startapp=.
      // Accept one supported launch parameter only, with Telegram-safe payload characters.
      const params = [...url.searchParams.entries()];
      if (params.length > 1) return null;
      if (params.length === 1) {
        const [key, value] = params[0];
        const maxLength = key === 'start' ? 64 : key === 'startapp' ? 512 : 0;
        if (!maxLength || value.length < 1 || value.length > maxLength || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
      }
      return { identifier: id, url: url.toString() };
    }
    if (provider === 'website' && isSafePublicHost(host) && host === id.toLowerCase()) {
      return { identifier: host, url: url.toString() };
    }

    if (provider === 'linkedin' && /^[A-Za-z0-9_-]{1,80}$/.test(id) &&
      ['linkedin.com', 'www.linkedin.com'].includes(host) && parts.length >= 2 &&
      ['in', 'company', 'school'].includes(parts[0].toLowerCase()) && same(parts[1], id)) {
      return { identifier: id, url: url.toString() };
    }

    if (provider === 'facebook' && /^[A-Za-z0-9._-]{1,80}$/.test(id) &&
      ['facebook.com', 'www.facebook.com', 'm.facebook.com'].includes(host)) {
      const matchesProfile = parts.length >= 1 && same(parts[0], id) &&
        !['watch', 'share', 'groups', 'events', 'help', 'login', 'privacy', 'policies'].includes(parts[0].toLowerCase());
      const matchesPage = parts[0]?.toLowerCase() === 'pages' && (same(parts[1], id) || same(parts[2], id));
      const matchesGroup = parts[0]?.toLowerCase() === 'groups' && same(parts[1], id);
      if (matchesProfile || matchesPage || matchesGroup) return { identifier: id, url: url.toString() };
    }

    if (provider === 'tiktok' && /^[A-Za-z0-9._]{2,24}$/.test(id) &&
      ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(host) &&
      parts.length >= 1 && parts.length <= 3 && parts[0].startsWith('@') &&
      same(parts[0].slice(1), id) && (parts.length === 1 || (parts.length === 3 && same(parts[1], 'video') && /^[0-9]{5,30}$/.test(parts[2])))) {
      return { identifier: id, url: url.toString() };
    }

    if (provider === 'youtube' && ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
      const channelPath = (parts.length >= 1 && parts[0].startsWith('@') && same(parts[0].slice(1), id)) ||
        (parts.length >= 2 && ['channel', 'c', 'user'].includes(parts[0].toLowerCase()) && same(parts[1], id));
      const videoId = url.searchParams.get('v');
      const videoPath = parts.length === 1 && videoId === id && /^[A-Za-z0-9_-]{6,20}$/.test(id) && same(parts[0], 'watch');
      const shortVideoPath = parts.length === 2 && ['shorts', 'live', 'embed'].includes(parts[0].toLowerCase()) && same(parts[1], id) && /^[A-Za-z0-9_-]{6,20}$/.test(id);
      if (channelPath || videoPath || shortVideoPath) return { identifier: id, url: url.toString() };
    }
    if (provider === 'youtube' && host === 'youtu.be' && parts.length === 1 && same(parts[0], id) && /^[A-Za-z0-9_-]{6,20}$/.test(id)) {
      return { identifier: id, url: url.toString() };
    }
  } catch { /* Fail closed. Link validation never proves the requested action. */ }
  return null;
}
