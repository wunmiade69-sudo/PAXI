export interface MonetagCallbackFields {
  trackingId: string | null;
  zoneId: string | null;
  eventType: string;
  rewardEventType: string;
}

/**
 * Monetag documents both canonical names and compact aliases in its postback
 * examples. Accept both forms, but keep settlement strict downstream: the RPC
 * still requires a matching zone and a valued impression.
 */
export function readMonetagCallback(url: URL): MonetagCallbackFields {
  const get = (...names: string[]) => {
    for (const name of names) {
      const value = url.searchParams.get(name);
      if (value !== null && value.trim() !== "") return value.trim();
    }
    return null;
  };

  return {
    trackingId: get("ymid"),
    zoneId: get("zone_id", "zone"),
    eventType: get("event_type", "event") ?? "",
    rewardEventType: get("reward_event_type", "value") ?? "",
  };
}

// Persist only documented, bounded provider metadata. Never copy URL parameters
// wholesale: the authentication token and arbitrary query fields are secrets /
// untrusted data. Recovery additionally matches placement/subzone in PostgreSQL.
export function sanitizedMonetagEvent(url: URL, callbackToken: string): Record<string, string> {
  const fields = readMonetagCallback(url);
  const candidates: Record<string, string | null> = {
    ymid: fields.trackingId,
    zone_id: fields.zoneId,
    sub_zone_id: url.searchParams.get('sub_zone_id')?.trim() ?? null,
    request_var: url.searchParams.get('request_var')?.trim() ?? null,
    event_type: fields.eventType,
    reward_event_type: fields.rewardEventType,
    telegram_id: url.searchParams.get('telegram_id'),
    estimated_price: url.searchParams.get('estimated_price'),
  };
  return Object.fromEntries(Object.entries(candidates).filter(([key, value]) => {
    if (!value || value.length > 200 || value.includes(callbackToken)) return false;
    if (key === 'estimated_price') return /^\d{1,15}(?:\.\d{1,7})?$/.test(value);
    if (key === 'telegram_id' || key.endsWith('zone_id')) return /^\d{1,30}$/.test(value);
    return /^[A-Za-z0-9_.-]+$/.test(value);
  })) as Record<string, string>;
}
