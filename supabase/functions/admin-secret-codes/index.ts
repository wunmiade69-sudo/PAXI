// Request: { sessionToken, mode: 'list'|'create'|'set_active' }
// create body: { code: { rewardType: 'currency'|'item', ... } }
// Item rewards reuse the existing items -> reward_config -> grant_reward engine.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isPositiveNumber(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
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
  const auditLog = async (action: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'secret_codes',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const [codesResult, itemsResult] = await Promise.all([
      supabaseAdmin
        .from('secret_codes')
        .select('*, reward_config(label, currency_type, amount, type, item_id, item_quantity, xp_amount, items(name, code))')
        .order('created_at', { ascending: false })
        .limit(200),
      supabaseAdmin
        .from('items')
        .select('id, code, name, category, rarity')
        .eq('is_active', true)
        .order('name', { ascending: true })
        .limit(200),
    ]);
    if (codesResult.error) return jsonResponse({ error: codesResult.error.message, code: 'list_failed' }, 400);
    if (itemsResult.error) return jsonResponse({ error: itemsResult.error.message, code: 'item_catalog_failed' }, 400);
    return jsonResponse({ codes: codesResult.data ?? [], items: itemsResult.data ?? [] });
  }

  if (mode === 'create') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const c = body.code;
    if (!c || typeof c.code !== 'string' || !c.code.trim() || !c.rewardType) {
      return jsonResponse({ error: 'code and rewardType are required', code: 'missing_fields' }, 400);
    }

    const rewardType = c.rewardType === 'item' ? 'item' : c.rewardType === 'currency' ? 'currency' : null;
    if (!rewardType) {
      return jsonResponse({ error: 'rewardType must be currency or item', code: 'invalid_reward_type' }, 400);
    }

    let rewardConfig: Record<string, unknown> = {
      label: `Secret code: ${c.code.trim().toUpperCase()}`,
      type: rewardType,
    };

    if (rewardType === 'currency') {
      if (!['points', 'tokens', 'usdt'].includes(c.currency) || !isPositiveNumber(c.amount)) {
        return jsonResponse({ error: 'A valid currency and positive amount are required', code: 'invalid_currency_reward' }, 400);
      }
      rewardConfig = { ...rewardConfig, currency_type: c.currency, amount: c.amount };
    } else {
      if (typeof c.itemId !== 'string' || !isPositiveNumber(c.itemQuantity)) {
        return jsonResponse({ error: 'A valid item and positive quantity are required', code: 'invalid_item_reward' }, 400);
      }
      const { data: item, error: itemError } = await supabaseAdmin
        .from('items')
        .select('id, name, code')
        .eq('id', c.itemId)
        .eq('is_active', true)
        .maybeSingle();
      if (itemError) return jsonResponse({ error: itemError.message, code: 'item_lookup_failed' }, 400);
      if (!item) return jsonResponse({ error: 'The selected item is not active', code: 'item_not_available' }, 400);
      rewardConfig = { ...rewardConfig, item_id: item.id, item_quantity: c.itemQuantity };
    }

    const { data: rc, error: rcError } = await supabaseAdmin
      .from('reward_config')
      .insert(rewardConfig)
      .select('id')
      .single();
    if (rcError || !rc) {
      return jsonResponse({ error: rcError?.message ?? 'Failed to create reward', code: 'reward_create_failed' }, 400);
    }

    const { data, error } = await supabaseAdmin
      .from('secret_codes')
      .insert({
        code: c.code.trim().toUpperCase(),
        reward_config_id: rc.id,
        max_claims: c.maxClaims ?? null,
        expires_at: c.expiresAt ?? null,
        is_active: true,
        created_by: adminSession.admin_user_id,
      })
      .select('*, reward_config(label, currency_type, amount, type, item_id, item_quantity, xp_amount, items(name, code))')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'create_failed' }, 400);

    await auditLog('secret_codes.create', data.id, data);
    return jsonResponse({ secretCode: data });
  }

  if (mode === 'set_active') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.codeId || typeof body.isActive !== 'boolean') {
      return jsonResponse({ error: 'codeId and isActive are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('secret_codes')
      .update({ is_active: body.isActive })
      .eq('id', body.codeId)
      .select('*, reward_config(label, currency_type, amount, type, item_id, item_quantity, xp_amount, items(name, code))')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);

    await auditLog('secret_codes.set_active', body.codeId, { isActive: body.isActive });
    return jsonResponse({ secretCode: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
