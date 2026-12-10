// PAXI - POST /functions/v1/admin-spin-rewards
// Request: { sessionToken, mode: 'list'|'update_weight'|'set_active', wheelType? }
// update_weight body: { spinRewardId, weight }
// set_active body: { spinRewardId, isActive }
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.settings ?? {};
  const auditLog = async (action: string, entityId: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'spin_rewards',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    let query = supabaseAdmin
      .from('spin_rewards')
      .select('*, reward_config(label, type, currency_type, amount), boosters(name)')
      .order('wheel_type', { ascending: true })
      .order('sort_order', { ascending: true });
    if (body.wheelType) query = query.eq('wheel_type', body.wheelType);

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ rewards: data ?? [] });
  }

  if (mode === 'update_weight') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.spinRewardId || body.weight === undefined) {
      return jsonResponse({ error: 'spinRewardId and weight are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('spin_rewards')
      .update({ probability_weight: body.weight })
      .eq('id', body.spinRewardId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    await auditLog('spin_rewards.update_weight', body.spinRewardId, { weight: body.weight });
    return jsonResponse({ reward: data });
  }

  if (mode === 'set_active') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.spinRewardId || typeof body.isActive !== 'boolean') {
      return jsonResponse({ error: 'spinRewardId and isActive are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('spin_rewards')
      .update({ is_active: body.isActive })
      .eq('id', body.spinRewardId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    await auditLog('spin_rewards.set_active', body.spinRewardId, { isActive: body.isActive });
    return jsonResponse({ reward: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
