// PAXI - POST /functions/v1/admin-legacy-config
//
// Fixes a systemic bug found while debugging: Settings, Emergency
// Controls, PAXI Shield, and the original Spins section all called
// global_config / feature_flags / security_flags / manual_review_queue
// directly from the browser client. None of those tables have RLS
// policies granting the admin panel any access (global_config has NO
// policy at all for anyone; the others allow authenticated SELECT only,
// no writes) - and the admin panel doesn't hold a real Supabase Auth
// session anyway (admin login is a separate admin_sessions token, not
// supabase.auth.signIn), so even the readable ones would evaluate as
// anon and fail. Every read AND write from these four sections has been
// silently broken. This routes all of it through one service-role
// function instead, same pattern as every other admin feature this
// project uses.
//
// Request: { sessionToken, mode, ...params }
// modes: global_config_list | global_config_get | global_config_upsert |
//        global_config_delete | feature_flags_list | feature_flags_toggle |
//        security_flags_list | security_flags_resolve |
//        review_queue_list | review_queue_update_status
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const PROMOTION_CTA_PATHS = new Set(['/marketplace', '/boosters', '/inventory', '/lucky-draw', '/vip', '/events']);

function validateHomePromotionBanner(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Promotion value must be an object.';
  const banner = value as Record<string, unknown>;
  if (typeof banner.active !== 'boolean') return 'Promotion active must be a boolean.';
  const requiredText = [
    ['title', 80], ['body', 220], ['imageUrl', 500], ['altText', 140], ['ctaLabel', 32],
  ] as const;
  for (const [key, maxLength] of requiredText) {
    if (typeof banner[key] !== 'string' || !banner[key].trim() || banner[key].trim().length > maxLength) return `Promotion ${key} is required and exceeds its allowed length.`;
  }
  if (!(banner.imageUrl as string).trim().startsWith('/manus-storage/')) return 'Promotion imageUrl must use an approved /manus-storage URL.';
  if (typeof banner.ctaPath !== 'string' || !PROMOTION_CTA_PATHS.has(banner.ctaPath)) return 'Promotion CTA destination is not allowed.';
  return null;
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
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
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

  // global_config.updated_by references public.users.id, whereas the
  // session is owned by public.admin_users.id. Keep the administrator
  // session for RBAC/audit logs but use its canonical PAXI user identity
  // whenever a configuration foreign key requires public.users.
  const adminActorUserId = adminSession.admin_users?.user_id;
  if (!adminActorUserId) {
    return jsonResponse({ error: 'Administrator identity is incomplete', code: 'invalid_admin_identity' }, 403);
  }

  const settingsPermissions = adminSession.admin_users.admin_roles.permissions?.settings ?? {};
  const shieldPermissions = adminSession.admin_users.admin_roles.permissions?.paxi_shield ?? {};
  const canView = settingsPermissions.view === true;
  const canEdit = settingsPermissions.edit === true;
  const canViewShield = shieldPermissions.view === true;
  const canManageShield = shieldPermissions.manage === true || shieldPermissions.edit === true;

  const auditLog = async (action: string, entityType: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: entityType,
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  // ---- global_config ----
  if (mode === 'global_config_list') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin.from('global_config').select('*').order('key');
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ settings: data ?? [] });
  }

  if (mode === 'global_config_get') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.key) return jsonResponse({ error: 'key is required', code: 'missing_fields' }, 400);
    const { data, error } = await supabaseAdmin.from('global_config').select('*').eq('key', body.key).maybeSingle();
    if (error) return jsonResponse({ error: error.message, code: 'get_failed' }, 400);
    return jsonResponse({ setting: data });
  }

  if (mode === 'global_config_upsert') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.key || body.value === undefined) {
      return jsonResponse({ error: 'key and value are required', code: 'missing_fields' }, 400);
    }
    if (typeof body.key !== 'string' || !body.value || typeof body.value !== 'object' || Array.isArray(body.value)) {
      return jsonResponse({ error: 'A setting key and object value are required', code: 'invalid_setting' }, 400);
    }
    const numericFields: Record<string, string[]> = {
      spin_wheel_costs: ['points', 'tokens'], mystery_box_costs: ['points'],
      lucky_draw_costs: ['cost'], mining_base_rate: ['rate'],
    };
    for (const field of numericFields[body.key] ?? []) {
      if (typeof body.value[field] !== 'number' || !Number.isFinite(body.value[field]) || body.value[field] < 0) {
        return jsonResponse({ error: `${field} must be a non-negative finite number`, code: 'invalid_setting' }, 400);
      }
    }
    if (['feature_referral_system', 'feature_vip_tiers', 'feature_marketplace', 'feature_achievements', 'feature_notifications'].includes(body.key) && typeof body.value.enabled !== 'boolean') {
      return jsonResponse({ error: 'Feature enabled must be a boolean', code: 'invalid_setting' }, 400);
    }
    if (body.key === 'wallet_usdt_address') {
      return jsonResponse({
        error: 'The BSC USDT deposit recipient is server-managed and cannot be changed here',
        code: 'server_managed_deposit_configuration',
      }, 400);
    }
    if (body.key === 'home_promotion_banner') {
      const validationError = validateHomePromotionBanner(body.value);
      if (validationError) return jsonResponse({ error: validationError, code: 'invalid_promotion_banner' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('global_config')
      .upsert(
        {
          key: body.key,
          value: body.value,
          description: body.description ?? '',
          updated_at: new Date().toISOString(),
          updated_by: adminActorUserId,
        },
        { onConflict: 'key' },
      )
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);
    await auditLog('global_config.upsert', 'global_config', data.id, data);
    return jsonResponse({ setting: data });
  }

  if (mode === 'global_config_delete') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.key) return jsonResponse({ error: 'key is required', code: 'missing_fields' }, 400);
    if (body.key === 'wallet_usdt_address') {
      return jsonResponse({
        error: 'The legacy BSC recipient is retained for history and cannot be deleted here',
        code: 'server_managed_deposit_configuration',
      }, 400);
    }
    const { error } = await supabaseAdmin.from('global_config').delete().eq('key', body.key);
    if (error) return jsonResponse({ error: error.message, code: 'delete_failed' }, 400);
    await auditLog('global_config.delete', 'global_config', null, { key: body.key });
    return jsonResponse({ success: true });
  }

  // ---- feature_flags ----
  if (mode === 'feature_flags_list') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin.from('feature_flags').select('*').order('name');
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ flags: data ?? [] });
  }

  if (mode === 'feature_flags_toggle') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.flagId || typeof body.isEnabled !== 'boolean') {
      return jsonResponse({ error: 'flagId and isEnabled are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('feature_flags')
      .update({ is_enabled: body.isEnabled, last_updated_by: adminSession.admin_user_id })
      .eq('id', body.flagId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'toggle_failed' }, 400);
    await auditLog('feature_flags.toggle', 'feature_flags', body.flagId, { isEnabled: body.isEnabled });
    return jsonResponse({ flag: data });
  }

  // ---- security_flags ----
  if (mode === 'security_flags_list') {
    if (!canViewShield) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('security_flags')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ flags: data ?? [] });
  }

  if (mode === 'security_flags_resolve') {
    if (!canManageShield) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.flagId) return jsonResponse({ error: 'flagId is required', code: 'missing_fields' }, 400);
    const { data, error } = await supabaseAdmin
      .from('security_flags')
      .update({ is_active: false, resolved_at: new Date().toISOString(), resolved_by: adminSession.admin_user_id })
      .eq('id', body.flagId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'resolve_failed' }, 400);
    await auditLog('security_flags.resolve', 'security_flags', body.flagId, data);
    return jsonResponse({ flag: data });
  }

  // ---- manual_review_queue ----
  if (mode === 'review_queue_list') {
    if (!canViewShield) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('manual_review_queue')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ items: data ?? [] });
  }

  if (mode === 'review_queue_update_status') {
    if (!canManageShield) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.itemId || !body.status) {
      return jsonResponse({ error: 'itemId and status are required', code: 'missing_fields' }, 400);
    }
    const update: Record<string, unknown> = { status: body.status, updated_at: new Date().toISOString() };
    if (body.assignedToAdminUserId) update.assigned_to = body.assignedToAdminUserId;

    const { data, error } = await supabaseAdmin
      .from('manual_review_queue')
      .update(update)
      .eq('id', body.itemId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    await auditLog('review_queue.update_status', 'manual_review_queue', body.itemId, update);
    return jsonResponse({ item: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
