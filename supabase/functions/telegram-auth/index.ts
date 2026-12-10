// PAXI - POST /functions/v1/telegram-auth
//
// Request:  { initData: string, platform?: string, telegramVersion?: string, device?: string }
// Response: { email: string, tokenHash: string, isNewUser: boolean, sessionId: string | null }
//
// The client redeems { email, tokenHash } via:
//   supabase.auth.verifyOtp({ type: 'email', token_hash: tokenHash })
// to establish a real, refreshable Supabase session - see
// src/features/auth/services/telegramAuthService.ts.
//
// This function is the ONLY place the Telegram bot token is used. It
// must run with the service role key (bypasses RLS by design - this is
// the trusted provisioning path, everything it writes is exactly what
// RLS would otherwise block a normal client from writing).
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import {
  validateTelegramInitData,
  validateTelegramLoginWidget,
} from '../_shared/telegramValidation.ts';
import { hashIp } from '../_shared/hashIp.ts';
import { corsHeaders } from '../_shared/cors.ts';

const DEFAULT_MAX_AGE_SECONDS = 86400; // 24 hours

interface TelegramAuthRequestBody {
  initData?: string;
  widgetData?: Record<string, string>;
  platform?: string;
  telegramVersion?: string;
  device?: string;
}

function readVerifiedReferralCode(initData?: string): string | null {
  if (!initData) return null;

  try {
    const rawCandidate = new URLSearchParams(initData).get('start_param')?.trim().toUpperCase() ?? '';
    // Legacy bot links use `?start=a_<8-char-code>`. Main Mini App links
    // carry the same payload in signed initData.start_param. Normalize the
    // transport prefix only after Telegram signature validation; never accept
    // a browser query parameter as referral proof.
    const candidate = rawCandidate.startsWith('A_') ? rawCandidate.slice(2) : rawCandidate;
    return /^[A-Z0-9]{8}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN is not configured');
    return jsonResponse({ error: 'Server misconfigured', code: 'server_misconfigured' }, 500);
  }

  const configuredMaxAge = Number.parseInt(
    Deno.env.get('TELEGRAM_INITDATA_MAX_AGE_SECONDS') ?? '',
    10,
  );
  const maxAgeSeconds = Number.isFinite(configuredMaxAge) && configuredMaxAge > 0
    ? configuredMaxAge
    : DEFAULT_MAX_AGE_SECONDS;

  let body: TelegramAuthRequestBody;
  try {
    body = (await req.json()) as TelegramAuthRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  if (!body.initData && !body.widgetData) {
    return jsonResponse(
      { error: 'Telegram authentication data is required', code: 'missing_auth_data' },
      400,
    );
  }

  if (body.initData && body.initData.length > 8192) {
    return jsonResponse({ error: 'Authentication payload is too large', code: 'payload_too_large' }, 413);
  }

  if (body.widgetData && JSON.stringify(body.widgetData).length > 8192) {
    return jsonResponse({ error: 'Authentication payload is too large', code: 'payload_too_large' }, 413);
  }

  const validation = body.widgetData
    ? await validateTelegramLoginWidget(body.widgetData, botToken, maxAgeSeconds)
    : await validateTelegramInitData(body.initData as string, botToken, maxAgeSeconds);
  if (!validation.valid || !validation.user) {
    return jsonResponse(
      { error: 'Invalid Telegram authentication data', code: validation.reason ?? 'invalid' },
      401,
    );
  }

  const telegramUser = validation.user;
  const supabaseAdmin = createSupabaseAdminClient();

  // Referral attribution is derived only after Telegram initData has passed
  // signature and freshness validation above. The code must also exist in the
  // server-owned referral_codes table before it can reach the users trigger.
  const candidateReferralCode = readVerifiedReferralCode(body.initData);
  let referredByCode: string | null = null;
  if (candidateReferralCode) {
    const { data: referralCodeRow, error: referralCodeError } = await supabaseAdmin
      .from('referral_codes')
      .select('code')
      .eq('code', candidateReferralCode)
      .limit(1)
      .maybeSingle();

    if (referralCodeError) {
      console.error('Failed to validate referral code', referralCodeError);
    } else {
      referredByCode = referralCodeRow?.code ?? null;
    }
  }

  const { data: existingUser, error: existingUserError } = await supabaseAdmin
    .from('users')
    .select('id, auth_user_id')
    .eq('telegram_id', telegramUser.id)
    .limit(1)
    .maybeSingle();

  if (existingUserError) {
    console.error('Failed to inspect existing Telegram profile', existingUserError);
    return jsonResponse({ error: 'Failed to provision user', code: 'provisioning_failed' }, 500);
  }

  // Upsert the profile row: creates it on first login, refreshes
  // Telegram-provided profile fields on every subsequent login. This
  // does not touch auth_user_id / is_banned / last_login_at.
  const { data: userRow, error: upsertError } = await supabaseAdmin
    .from("users")
    .upsert(
      {
        telegram_id: telegramUser.id,
        telegram_username: telegramUser.username ?? null,
        first_name: telegramUser.first_name ?? null,
        last_name: telegramUser.last_name ?? null,
        photo_url: telegramUser.photo_url ?? null,
        language_code: telegramUser.language_code ?? null,
        ...(!existingUser && referredByCode ? { referred_by_code: referredByCode } : {}),
      },
      { onConflict: "telegram_id" },
    )
    .select("id, auth_user_id, is_banned, banned_reason, referred_by_code")
    .single();

  if (upsertError || !userRow) {
    console.error('Failed to upsert user', upsertError);
    return jsonResponse({ error: 'Failed to provision user', code: 'provisioning_failed' }, 500);
  }

  if (userRow.is_banned) {
    return jsonResponse({ error: 'This account has been suspended', code: 'account_banned' }, 403);
  }

  // This flag is intentionally only a presentation signal. It is true only
  // after signed Telegram launch data, a server-owned referral-code lookup,
  // and first-time profile creation have produced the canonical stored link.
  // It cannot qualify a referral or release any reward on its own.
  const referralAttributed = Boolean(
    !existingUser
      && candidateReferralCode
      && userRow.referred_by_code === candidateReferralCode,
  );

  // admin_users.user_id references users.id (an internal UUID), not the
  // Telegram numeric id - so this check must run after we have userRow.id.
  const { data: adminUserCheck } = await supabaseAdmin
    .from('admin_users')
    .select('id, is_active')
    .eq('user_id', userRow.id)
    .eq('is_active', true)
    .single();

  const isAdmin = Boolean(adminUserCheck);

  // A user can be seeded before the original INSERT trigger was introduced.
  // Ensure bootstrap dependencies exist for both normal users and admins before
  // issuing a client session. These idempotent zero-value inserts use the
  // trusted server client and do not modify an existing wallet, XP, or trust
  // record. The referral procedure is also idempotent: it restores a missing
  // personal invite code for historical accounts but never creates a referral
  // relationship or pays any reward by itself.
  const bootstrapWrites = await Promise.all([
    supabaseAdmin
      .from('wallets')
      .upsert({ user_id: userRow.id }, { onConflict: 'user_id', ignoreDuplicates: true }),
    supabaseAdmin
      .from('user_xp')
      .upsert({ user_id: userRow.id }, { onConflict: 'user_id', ignoreDuplicates: true }),
    supabaseAdmin
      .from('user_trust_profiles')
      .upsert({ user_id: userRow.id }, { onConflict: 'user_id', ignoreDuplicates: true }),
    supabaseAdmin.rpc('create_referral_code', { p_user_id: userRow.id }),
  ]);
  const bootstrapError = bootstrapWrites.find((result) => result.error)?.error;
  if (bootstrapError) {
    console.error('Failed to ensure user bootstrap records', bootstrapError);
    return jsonResponse({ error: 'Failed to prepare user account', code: 'provisioning_failed' }, 500);
  }

  const isNewIdentity = !userRow.auth_user_id;
  const syntheticEmail = `tg-${telegramUser.id}@users.paxi.internal`;

  // generateLink with type 'magiclink' creates the underlying auth.users
  // identity if it doesn't exist yet, and always returns a redeemable
  // hashed_token - one call covers both first login and return visits.
  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email: syntheticEmail,
  });

  if (linkError || !linkData?.properties?.hashed_token || !linkData.user) {
    console.error('Failed to generate auth link', linkError);
    return jsonResponse(
      { error: 'Failed to create session', code: 'session_creation_failed' },
      500,
    );
  }

  // Always reconcile the profile linkage after a verified Telegram login.
  // Pre-seeded admin rows can contain a stale auth_user_id from an earlier
  // environment; leaving it unchanged makes every RLS-protected bootstrap
  // query invisible to the freshly issued session and causes a post-splash
  // failure. The generated identity is deterministic for the validated
  // synthetic email, so this update is safe and idempotent.
  const { error: linkUpdateError } = await supabaseAdmin
    .from('users')
    .update({ auth_user_id: linkData.user.id })
    .eq('id', userRow.id);

  if (linkUpdateError) {
    console.error('Failed to link auth_user_id', linkUpdateError);
    return jsonResponse({ error: 'Failed to link user identity', code: 'link_failed' }, 500);
  }

  // Non-fatal bookkeeping: a failure here should never block a login.
  const { error: loginUpdateError } = await supabaseAdmin
    .from('users')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', userRow.id);
  if (loginUpdateError) {
    console.error('Failed to update last_login_at', loginUpdateError);
  }

  const rawIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  const ipHashSecret = Deno.env.get('SESSION_IP_HASH_SECRET');
  const ipHash = rawIp && ipHashSecret ? await hashIp(rawIp, ipHashSecret) : null;
  if (rawIp && !ipHashSecret) {
    console.error('SESSION_IP_HASH_SECRET is not configured - skipping ip_hash for this login');
  }

  const { error: auditError } = await supabaseAdmin.from('audit_logs').insert({
    actor_type: 'user',
    actor_id: userRow.id,
    action: body.widgetData
      ? (isNewIdentity ? 'user.first_login_widget' : 'user.login_widget')
      : (isNewIdentity ? 'user.first_login' : 'user.login'),
    entity_type: 'users',
    entity_id: userRow.id,
    ip_address: rawIp,
    user_agent: req.headers.get('user-agent') ?? null,
  });
  if (auditError) {
    console.error('Failed to write audit log', auditError);
  }

  // Session activity: one row per login (not per user), so each device/
  // platform combination has its own Last Active history. Non-fatal -
  // a failure here should never block sign-in, but the client won't be
  // able to send heartbeats for this session if it fails.
  const { data: sessionRow, error: sessionError } = await supabaseAdmin
    .from('user_sessions')
    .insert({
      user_id: userRow.id,
      device: body.device ?? null,
      platform: body.platform ?? null,
      telegram_version: body.telegramVersion ?? null,
      ip_hash: ipHash,
    })
    .select('id')
    .single();
  if (sessionError) {
    console.error('Failed to create session record', sessionError);
  }

  return jsonResponse({
    email: syntheticEmail,
    tokenHash: linkData.properties.hashed_token,
    isNewUser: isNewIdentity,
    sessionId: sessionRow?.id ?? null,
    isAdmin,
    referralAttributed,
  });
});
