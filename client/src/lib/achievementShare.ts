const ACHIEVEMENT_NAME_LIMIT = 80;

function cleanAchievementName(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, ACHIEVEMENT_NAME_LIMIT);
}

export function buildAchievementShareText(name: string, days: number): string {
  const safeName = cleanAchievementName(name) || `${days}-Day Check-In Badge`;
  return `I unlocked the ${safeName} on PAXI by keeping my check-in streak going!`;
}

export function buildTelegramAchievementShareLink(text: string, appUrl: string): string {
  const shareUrl = new URL('https://t.me/share/url');
  shareUrl.searchParams.set('url', appUrl);
  shareUrl.searchParams.set('text', text);
  return shareUrl.toString();
}
