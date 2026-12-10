// PAXI - POST /functions/v1/admin-jackpot
// Request: { sessionToken, mode: 'create_pool'|'draw_winner'|'lock_pool',
//   pool?: { name, currency, seedAmount }, poolId? }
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.jackpot ?? {};
  const canView = permissions.view === true || permissions.manage === true;

  if (mode === 'list_pools') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin.from('jackpot_pools').select('*').order('created_at', { ascending: false });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ pools: data ?? [] });
  }

  if (mode === 'list_winners') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    let query = supabaseAdmin.from('jackpot_winners').select('*').order('won_at', { ascending: false }).limit(50);
    if (body.poolId) query = query.eq('pool_id', body.poolId);
    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ winners: data ?? [] });
  }

  if (!permissions.manage && !permissions.edit) {
    return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
  }

  const auditLog = async (action: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'jackpot_pools',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'create_pool') {
    const p = body.pool;
    if (!p || !p.name || !p.currency) {
      return jsonResponse({ error: 'name and currency are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('jackpot_pools')
      .insert({
        name: p.name,
        currency: p.currency,
        seed_amount: p.seedAmount ?? 0,
        current_amount: p.seedAmount ?? 0,
        status: 'active',
      })
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'create_failed' }, 400);
    await auditLog('jackpot.create_pool', data.id, data);
    return jsonResponse({ pool: data });
  }

  if (mode === 'lock_pool') {
    if (!body.poolId) return jsonResponse({ error: 'poolId is required', code: 'missing_fields' }, 400);
    const { data, error } = await supabaseAdmin
      .from('jackpot_pools')
      .update({ status: 'locked' })
      .eq('id', body.poolId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'lock_failed' }, 400);
    await auditLog('jackpot.lock_pool', body.poolId, data);
    return jsonResponse({ pool: data });
  }

  if (mode === 'draw_winner') {
    if (!body.poolId) return jsonResponse({ error: 'poolId is required', code: 'missing_fields' }, 400);
    const idempotencyKey = body.idempotencyKey ?? crypto.randomUUID();
    const { data, error } = await supabaseAdmin.rpc('select_jackpot_winner', {
      p_pool_id: body.poolId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) return jsonResponse({ error: error.message, code: 'draw_failed' }, 400);
    await auditLog('jackpot.draw_winner', body.poolId, data);
    return jsonResponse({ winner: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
