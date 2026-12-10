import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? 'https://paxilaunch-lpegalf7.manus.space';
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-paxi-alert-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function createSupabaseAdminClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set as function secrets');
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);

  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return difference === 0;
}

function relatedRow<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function escapeTelegramText(value: string): string {
  return value.replace(/[\\_*\[\]()~`>#+\-=|{}.!]/g, '\\$&');
}

async function sendTelegramMessage(botToken: string, chatId: number, text: string): Promise<void> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'MarkdownV2',
      disable_web_page_preview: true,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Telegram sendMessage failed (${response.status}): ${detail.slice(0, 240)}`);
  }
}

async function claimAlert(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  alertKey: string,
  alertType: string,
  userId: string | null,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  const { error } = await supabaseAdmin.schema('private').from('paxi_alert_deliveries').insert({
    alert_key: alertKey,
    alert_type: alertType,
    user_id: userId,
    metadata,
  });

  if (!error) return true;
  if (error.code === '23505') return false;
  throw error;
}

async function releaseAlert(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  alertKey: string,
): Promise<void> {
  const { error } = await supabaseAdmin.schema('private').from('paxi_alert_deliveries').delete().eq('alert_key', alertKey);
  if (error) throw error;
}

async function createUserNotification(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  typeName: 'vip_expiring_soon' | 'mining_session_due',
  title: string,
  body: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const { data: notificationType, error: typeError } = await supabaseAdmin
    .from('notification_types')
    .select('id')
    .eq('name', typeName)
    .limit(1)
    .maybeSingle();
  if (typeError) throw typeError;

  const { error } = await supabaseAdmin.from('user_notifications').insert({
    user_id: userId,
    notification_type_id: notificationType?.id ?? null,
    title,
    body,
    metadata,
  });
  if (error) throw error;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();
  const providedKey = req.headers.get('x-paxi-alert-key') ?? '';

  const { data: config, error: configError } = await supabaseAdmin
    .schema('private')
    .from('paxi_alert_config')
    .select('alert_key, admin_telegram_id, enabled')
    .eq('singleton', true)
    .limit(1)
    .maybeSingle();

  if (configError || !config || !constantTimeEqual(providedKey, config.alert_key)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }
  if (!config.enabled) return jsonResponse({ ok: true, skipped: 'disabled' });

  // The worker is intentionally the single scheduled entry point for time-based
  // maintenance. These RPCs are service-role-only, server-clock driven, and safe
  // to retry; no second scheduler or duplicate payout engine is introduced.
  const [{ data: vipExpiry, error: vipExpiryError }, { data: guildSettlement, error: guildSettlementError }] = await Promise.all([
    supabaseAdmin.rpc('expire_vip_memberships', { p_now: new Date().toISOString() }),
    supabaseAdmin.rpc('settle_due_guild_wars'),
  ]);

  if (vipExpiryError) throw vipExpiryError;
  if (guildSettlementError) throw guildSettlementError;

  // Campaign eligibility depends on the immutable contribution events and the
  // Guild War's settled timestamp, so this must run after canonical settlement
  // in the same trusted maintenance invocation—not from an admin page.
  const { data: guildVipCampaignSettlement, error: guildVipCampaignSettlementError } = await supabaseAdmin.rpc('settle_due_guild_vip_campaigns');
  if (guildVipCampaignSettlementError) throw guildVipCampaignSettlementError;

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const now = new Date();
  const nowIso = now.toISOString();
  const inTwentyFourHoursIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const inOneHourIso = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const recentWindowIso = new Date(now.getTime() - 15 * 60 * 1000).toISOString();

  const [vipResult, miningDueResult, miningReadyResult] = await Promise.all([
    supabaseAdmin
      .from('vip_memberships')
      .select('id, user_id, expires_at, vip_tier_id, users(telegram_id, first_name), vip_tiers(name)')
      .eq('is_active', true)
      .not('expires_at', 'is', null)
      .gt('expires_at', nowIso)
      .lte('expires_at', inTwentyFourHoursIso)
      .limit(100),
    supabaseAdmin
      .from('mining_sessions')
      .select('id, user_id, ends_at, status, users(telegram_id, first_name)')
      .eq('status', 'active')
      .gt('ends_at', nowIso)
      .lte('ends_at', inOneHourIso)
      .limit(100),
    supabaseAdmin
      .from('mining_sessions')
      .select('id, user_id, ends_at, status, users(telegram_id, first_name)')
      .in('status', ['active', 'claimed', 'expired'])
      .gt('ends_at', recentWindowIso)
      .lte('ends_at', nowIso)
      .limit(100),
  ]);

  if (vipResult.error) throw vipResult.error;
  if (miningDueResult.error) throw miningDueResult.error;
  if (miningReadyResult.error) throw miningReadyResult.error;

  const delivered: string[] = [];
  const telegramLines: string[] = [];

  for (const row of vipResult.data ?? []) {
    const user = relatedRow<{ telegram_id: number; first_name: string | null }>(row.users);
    const tier = relatedRow<{ name: string | null }>(row.vip_tiers);
    const expiresAt = new Date(row.expires_at).toLocaleString('en-GB', { timeZone: 'UTC' });
    const alertKey = `vip-expiring:${row.id}:${row.expires_at}`;
    const claimed = await claimAlert(supabaseAdmin, alertKey, 'vip_expiring_soon', row.user_id, {
      expires_at: row.expires_at,
      tier: tier?.name ?? 'VIP',
    });
    if (!claimed) continue;

    try {
      await createUserNotification(
        supabaseAdmin,
        row.user_id,
        'vip_expiring_soon',
        'VIP expires soon',
        `Your ${tier?.name ?? 'VIP'} membership expires within 24 hours.`,
        { alert_key: alertKey, expires_at: row.expires_at },
      );
      delivered.push(alertKey);
    } catch (error) {
      await releaseAlert(supabaseAdmin, alertKey);
      throw error;
    }
    if (user?.telegram_id) {
      telegramLines.push(
        `• VIP expiring: ${escapeTelegramText(tier?.name ?? 'VIP')} — ${escapeTelegramText(user.first_name ?? 'Player')} — ${escapeTelegramText(expiresAt)} UTC`,
      );
    }
  }

  for (const row of miningDueResult.data ?? []) {
    const user = relatedRow<{ telegram_id: number; first_name: string | null }>(row.users);
    const alertKey = `mining-due:${row.id}:${row.ends_at}`;
    const claimed = await claimAlert(supabaseAdmin, alertKey, 'mining_session_due', row.user_id, {
      ends_at: row.ends_at,
      status: row.status,
    });
    if (!claimed) continue;

    try {
      await createUserNotification(
        supabaseAdmin,
        row.user_id,
        'mining_session_due',
        'Mining session ending soon',
        'Your active mining session ends within one hour. Open PAXI to review it.',
        { alert_key: alertKey, ends_at: row.ends_at },
      );
      delivered.push(alertKey);
    } catch (error) {
      await releaseAlert(supabaseAdmin, alertKey);
      throw error;
    }
    if (user?.telegram_id) {
      telegramLines.push(`• Mining ending soon: ${escapeTelegramText(user.first_name ?? 'Player')}`);
    }
  }

  for (const row of miningReadyResult.data ?? []) {
    const user = relatedRow<{ telegram_id: number; first_name: string | null }>(row.users);
    const alertKey = `mining-ready:${row.id}:${row.ends_at}`;
    const claimed = await claimAlert(supabaseAdmin, alertKey, 'mining_session_due', row.user_id, {
      ends_at: row.ends_at,
      status: row.status,
    });
    if (!claimed) continue;

    try {
      await createUserNotification(
        supabaseAdmin,
        row.user_id,
        'mining_session_due',
        'Mining session ready',
        'Your mining session is ready for attention. Open PAXI to claim or review it.',
        { alert_key: alertKey, ends_at: row.ends_at },
      );
      delivered.push(alertKey);
    } catch (error) {
      await releaseAlert(supabaseAdmin, alertKey);
      throw error;
    }
    if (user?.telegram_id) {
      telegramLines.push(`• Mining ready: ${escapeTelegramText(user.first_name ?? 'Player')}`);
    }
  }

  if (telegramLines.length > 0 && botToken) {
    const summary = [
      '*PAXI operational alerts*',
      `_${escapeTelegramText(now.toISOString())}_`,
      ...telegramLines.slice(0, 20),
      delivered.length > 20 ? `…and ${delivered.length - 20} more` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await sendTelegramMessage(botToken, Number(config.admin_telegram_id), summary);
  }

  if (!botToken && telegramLines.length > 0) {
    return jsonResponse({ error: 'Server misconfigured: TELEGRAM_BOT_TOKEN is required for Telegram delivery', delivered: delivered.length, maintenance: { vipExpiry, guildSettlement, guildVipCampaignSettlement } }, 500);
  }

  return jsonResponse({
    ok: true,
    delivered: delivered.length,
    maintenance: {
      vipExpiry,
      guildSettlement,
      guildVipCampaignSettlement,
    },
  });
});
