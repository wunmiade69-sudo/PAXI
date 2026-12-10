/**
 * Returns a coarse, human-readable device/OS descriptor derived from
 * the user agent (e.g. "Android", "iOS", "macOS"). This is a best-effort
 * label for session activity display ("Logged in from Android") - not
 * a precise device model, and never used for feature gating.
 */
export function getDeviceDescriptor(): string {
  const ua = navigator.userAgent;

  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS';
  if (/macintosh/i.test(ua)) return 'macOS';
  if (/windows/i.test(ua)) return 'Windows';
  if (/linux/i.test(ua)) return 'Linux';

  return 'Unknown';
}
