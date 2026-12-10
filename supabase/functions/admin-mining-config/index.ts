// PAXI - POST /functions/v1/admin-mining-config
// Request (list):   { sessionToken, mode: 'list' }
// Request (upsert): { sessionToken, mode: 'upsert', configs: [{ id?, tierCode,
//   vipTierId?, baseRatePerHour, rewardCurrency, sessionDurationMinutes,
//   cooldownMinutes, maxDailySessions, isActive }] }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { sessionToken, mode } = body;
  if (!sessionToken || !mode) {
    return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions?.mining ?? {};

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('mining_config')
      .select('*, vip_tiers(name)')
      .order('base_rate_per_hour', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ configs: data ?? [] });
  }

  if (mode === 'upsert') {
    if (!permissions.configure) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!Array.isArray(body.configs) || body.configs.length === 0) {
      return jsonResponse({ error: 'configs array is required', code: 'missing_configs' }, 400);
    }
    const rows = body.configs.map((c: any) => ({
      ...(c.id ? { id: c.id } : {}),
      tier_code: c.tierCode,
      vip_tier_id: c.vipTierId ?? null,
      base_rate_per_hour: c.baseRatePerHour,
      reward_currency: c.rewardCurrency,
      session_duration_minutes: c.sessionDurationMinutes,
      cooldown_minutes: c.cooldownMinutes ?? 0,
      max_daily_sessions: c.maxDailySessions ?? null,
      is_active: c.isActive ?? true,
    }));

    const { data, error } = await supabaseAdmin
      .from('mining_config')
      .upsert(rows, { onConflict: 'tier_code' })
      .select('*, vip_tiers(name)');
    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'mining_config.upsert',
      entity_type: 'mining_config',
      after_data: { configs: rows },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ configs: data ?? [] });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
