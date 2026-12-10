// PAXI - POST /functions/v1/admin-events
// Request: { sessionToken, mode: 'list'|'create'|'set_active' }
// create body: { event: { name, description, effectType, multiplierValue,
//   startsAt, endsAt } }
// set_active body: { eventId, isActive }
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
  const auditLog = async (action: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'events',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('events')
      .select('*')
      .order('starts_at', { ascending: false });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ events: data ?? [] });
  }

  if (mode === 'create') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const e = body.event;
    if (!e || !e.name || !e.effectType || !e.multiplierValue || !e.startsAt || !e.endsAt) {
      return jsonResponse({ error: 'name, effectType, multiplierValue, startsAt and endsAt are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('events')
      .insert({
        name: e.name,
        description: e.description ?? null,
        effect_type: e.effectType,
        multiplier_value: e.multiplierValue,
        starts_at: e.startsAt,
        ends_at: e.endsAt,
        is_active: true,
        created_by: adminSession.admin_user_id,
      })
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'create_failed' }, 400);
    await auditLog('events.create', data.id, data);
    return jsonResponse({ event: data });
  }

  if (mode === 'set_active') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.eventId || typeof body.isActive !== 'boolean') {
      return jsonResponse({ error: 'eventId and isActive are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('events')
      .update({ is_active: body.isActive })
      .eq('id', body.eventId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    await auditLog('events.set_active', body.eventId, { isActive: body.isActive });
    return jsonResponse({ event: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
