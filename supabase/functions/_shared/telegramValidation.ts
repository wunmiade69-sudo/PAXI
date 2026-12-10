// PAXI - Server-only Telegram signature validation.
// Never move the bot token or these checks into client-side code.

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
  is_premium?: boolean;
}

export interface TelegramInitDataValidationResult {
  valid: boolean;
  user?: TelegramUser;
  authDate?: number;
  reason?: string;
}

async function hmacSha256(key: string | Uint8Array, message: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyBytes = typeof key === 'string' ? encoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
  return new Uint8Array(signature);
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

function validAuthDate(authDate: number, maxAgeSeconds: number): string | undefined {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (authDate > nowSeconds + 60) return 'auth_date_in_future';
  if (nowSeconds - authDate > maxAgeSeconds) return 'auth_data_expired';
  return undefined;
}

function parseTelegramUser(raw: string | undefined): { user?: TelegramUser; reason?: string } {
  if (!raw) return { reason: 'missing_user' };

  try {
    const user = JSON.parse(raw) as TelegramUser;
    if (!user || typeof user.id !== 'number' || !Number.isSafeInteger(user.id) || user.id <= 0) {
      return { reason: 'invalid_user_id' };
    }
    return { user };
  } catch {
    return { reason: 'invalid_user_json' };
  }
}

export async function validateTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds: number,
): Promise<TelegramInitDataValidationResult> {
  if (!initData || typeof initData !== 'string') {
    return { valid: false, reason: 'missing_init_data' };
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash) return { valid: false, reason: 'missing_hash' };
  params.delete('hash');

  const sortedKeys = Array.from(new Set(params.keys())).sort();
  const dataCheckString = sortedKeys
    .map((key) => `${key}=${params.get(key) ?? ''}`)
    .join('\n');

  const secretKey = await hmacSha256('WebAppData', botToken);
  const computedHash = bytesToHex(await hmacSha256(secretKey, dataCheckString));
  if (!timingSafeEqual(computedHash, receivedHash.toLowerCase())) {
    return { valid: false, reason: 'hash_mismatch' };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number.parseInt(authDateRaw, 10) : NaN;
  if (!authDateRaw || !Number.isSafeInteger(authDate)) {
    return { valid: false, reason: 'missing_auth_date' };
  }
  const dateError = validAuthDate(authDate, maxAgeSeconds);
  if (dateError) return { valid: false, reason: dateError };

  const parsed = parseTelegramUser(params.get('user') ?? undefined);
  if (!parsed.user) return { valid: false, reason: parsed.reason };
  return { valid: true, user: parsed.user, authDate };
}

/**
 * Telegram Login Widget validation. The widget uses SHA256(botToken) as the
 * HMAC key, unlike Mini App initData which uses HMAC(WebAppData, botToken).
 */
export async function validateTelegramLoginWidget(
  widgetData: Record<string, string>,
  botToken: string,
  maxAgeSeconds: number,
): Promise<TelegramInitDataValidationResult> {
  if (!widgetData || typeof widgetData !== 'object') {
    return { valid: false, reason: 'missing_widget_data' };
  }

  const receivedHash = widgetData.hash;
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return { valid: false, reason: 'missing_widget_hash' };
  }

  const authDate = Number.parseInt(widgetData.auth_date ?? '', 10);
  if (!Number.isSafeInteger(authDate)) {
    return { valid: false, reason: 'missing_auth_date' };
  }
  const dateError = validAuthDate(authDate, maxAgeSeconds);
  if (dateError) return { valid: false, reason: dateError };

  const dataCheckString = Object.keys(widgetData)
    .filter((key) => key !== 'hash')
    .sort()
    .map((key) => `${key}=${widgetData[key]}`)
    .join('\n');

  const secretKey = await sha256(botToken);
  const computedHash = bytesToHex(await hmacSha256(secretKey, dataCheckString));
  if (!timingSafeEqual(computedHash, receivedHash.toLowerCase())) {
    return { valid: false, reason: 'widget_hash_mismatch' };
  }

  const userId = Number.parseInt(widgetData.id ?? '', 10);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return { valid: false, reason: 'invalid_user_id' };
  }

  return {
    valid: true,
    authDate,
    user: {
      id: userId,
      first_name: widgetData.first_name,
      last_name: widgetData.last_name,
      username: widgetData.username,
      photo_url: widgetData.photo_url,
    },
  };
}
