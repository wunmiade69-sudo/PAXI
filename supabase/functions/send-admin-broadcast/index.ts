// PAXI - POST /functions/v1/send-admin-broadcast
// Request: { sessionToken, mode: 'create'|'send'|'list', broadcast?: {
//   title, body, audience: 'all'|'vip_only' }, broadcastId? }
//
// Fixed two bugs found while wiring the admin UI to this:
//   1. No auth check at all - any caller who guessed/enumerated a
//      broadcastId could trigger a mass notification blast.
//   2. The 'vip_only' audience filtered on users.is_vip, a column that
//      does not exist anywhere in the schema (VIP status lives on
//      vip_memberships) - every VIP-only broadcast would have thrown a
//      Postgres error and failed outright.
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

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('admin_broadcasts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ broadcasts: data ?? [] });
  }

  if (mode === 'create') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const b = body.broadcast;
    if (!b || !b.title || !b.body) {
      return jsonResponse({ error: 'title and body are required', code: 'missing_fields' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('admin_broadcasts')
      .insert({
        admin_user_id: adminSession.admin_user_id,
        title: b.title,
        body: b.body,
        audience: b.audience ?? 'all',
        status: 'draft',
      })
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'create_failed' }, 400);
    return jsonResponse({ broadcast: data });
  }

  if (mode === 'send') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { broadcastId } = body;
    if (!broadcastId) {
      return jsonResponse({ error: 'broadcastId is required', code: 'missing_params' }, 400);
    }

    const { data: broadcast, error: broadcastError } = await supabaseAdmin
      .from('admin_broadcasts')
      .select('*')
      .eq('id', broadcastId)
      .single();

    if (broadcastError || !broadcast) {
      return jsonResponse({ error: 'Broadcast not found', code: 'broadcast_not_found' }, 404);
    }
    if (broadcast.status === 'sent') {
      return jsonResponse({ error: 'This broadcast was already sent.', code: 'already_sent' }, 400);
    }

    let userIds: string[];
    if (broadcast.audience === 'vip_only') {
      const { data: vipRows, error: vipError } = await supabaseAdmin
        .from('vip_memberships')
        .select('user_id')
        .eq('is_active', true)
        .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString());
      if (vipError) {
        console.error('Error fetching VIP users for broadcast:', vipError);
        return jsonResponse({ error: 'Failed to fetch VIP users', code: 'user_fetch_failed' }, 500);
      }
      userIds = [...new Set((vipRows ?? []).map((r) => r.user_id))];
    } else {
      const { data: users, error: usersError } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('is_banned', false);
      if (usersError) {
        console.error('Error fetching users for broadcast:', usersError);
        return jsonResponse({ error: 'Failed to fetch users', code: 'user_fetch_failed' }, 500);
      }
      userIds = (users ?? []).map((u) => u.id);
    }

    if (userIds.length === 0) {
      await supabaseAdmin
        .from('admin_broadcasts')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('id', broadcastId);
      return jsonResponse({ success: true, message: 'No matching users to send broadcast to' });
    }

    const notificationsToInsert = userIds.map((userId) => ({
      user_id: userId,
      notification_type_id: null,
      title: broadcast.title,
      body: broadcast.body,
      metadata: { broadcast_id: broadcastId, ...(broadcast.metadata ?? {}) },
    }));

    const { error: notificationsError } = await supabaseAdmin
      .from('user_notifications')
      .insert(notificationsToInsert);

    if (notificationsError) {
      console.error('Error creating notifications from broadcast:', notificationsError);
      await supabaseAdmin.from('admin_broadcasts').update({ status: 'failed' }).eq('id', broadcastId);
      return jsonResponse({ error: 'Failed to create notifications', code: 'notification_creation_failed' }, 500);
    }

    await supabaseAdmin
      .from('admin_broadcasts')
      .update({ status: 'sent', sent_at: new Date().toISOString() })
      .eq('id', broadcastId);

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'broadcast.sent',
      entity_type: 'admin_broadcasts',
      entity_id: broadcastId,
      after_data: { audience: broadcast.audience, user_count: userIds.length },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ success: true, message: `Broadcast sent to ${userIds.length} users` });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
