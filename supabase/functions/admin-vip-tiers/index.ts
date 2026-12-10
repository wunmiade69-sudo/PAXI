// PAXI - POST /functions/v1/admin-vip-tiers
//
// Request (list):   { sessionToken, mode: 'list' }
// Request (upsert): { sessionToken, mode: 'upsert', tiers: [{ code, name,
//                      sortOrder, priceUsdt,
//                      miningMultiplier, xpMultiplier, isActive }] }
// Response: { tiers: vip_tiers[] }
//
// vip_tiers only has a "select where is_active" policy for regular
// users, so the admin panel needs a service-role Edge Function both to
// see inactive tiers and to write price changes at all.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface TierInput {
  code: string;
  name: string;
  sortOrder?: number;
  priceUsdt?: number | null;
  miningMultiplier?: number | null;
  xpMultiplier?: number | null;
  isActive?: boolean;
}

interface RequestBody {
  sessionToken?: string;
  mode?: 'list' | 'upsert';
  tiers?: TierInput[];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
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

  const permissions = adminSession.admin_users.admin_roles.permissions;
  const canView = permissions?.settings?.view === true || permissions?.settings?.edit === true;
  const canEdit = permissions?.settings?.edit === true;

  if (mode === 'list') {
    if (!canView) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    const { data, error } = await supabaseAdmin
      .from('vip_tiers')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ tiers: data ?? [] });
  }

  if (mode === 'upsert') {
    if (!canEdit) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    if (!Array.isArray(body.tiers) || body.tiers.length === 0) {
      return jsonResponse({ error: 'tiers array is required', code: 'missing_tiers' }, 400);
    }

    const rows = body.tiers.map((t) => ({
      code: t.code,
      name: t.name,
      sort_order: t.sortOrder ?? 0,
      price_usdt: t.priceUsdt ?? null,
      // VIP is a single monthly subscription product. Never trust a browser
      // value for duration: purchases calculate expiry from this persisted term.
      duration_days: 30,
      mining_multiplier: t.miningMultiplier ?? null,
      xp_multiplier: t.xpMultiplier ?? null,
      is_active: t.isActive ?? true,
    }));

    const { data, error } = await supabaseAdmin
      .from('vip_tiers')
      .upsert(rows, { onConflict: 'code' })
      .select('*');

    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'vip_tiers.upsert',
      entity_type: 'vip_tiers',
      after_data: { tiers: rows },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ tiers: data ?? [] });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
