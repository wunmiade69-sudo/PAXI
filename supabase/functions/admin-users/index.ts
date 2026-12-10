// PAXI - POST /functions/v1/admin-users
// Request: { sessionToken, mode: 'list'|'ban'|'unban', search?, limit?,
//   userId?, reason? }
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.users ?? {};

  const auditLog = async (action: string, entityId: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'users',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    let query = supabaseAdmin
      .from('users')
      .select('id, telegram_id, telegram_username, first_name, last_name, is_banned, banned_reason, banned_at, last_login_at, created_at')
      .order('created_at', { ascending: false })
      .limit(body.limit ?? 50);

    if (body.search) {
      const term = String(body.search).trim();
      if (/^\d+$/.test(term)) {
        query = query.eq('telegram_id', term);
      } else {
        query = query.or(`telegram_username.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%`);
      }
    }

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ users: data ?? [] });
  }

  if (mode === 'ban' || mode === 'unban') {
    if (!permissions.ban) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.userId) return jsonResponse({ error: 'userId is required', code: 'missing_fields' }, 400);

    const update = mode === 'ban'
      ? { is_banned: true, banned_reason: body.reason ?? 'Banned by admin', banned_at: new Date().toISOString() }
      : { is_banned: false, banned_reason: null, banned_at: null };

    const { error } = await supabaseAdmin.from('users').update(update).eq('id', body.userId);
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);

    await auditLog(`users.${mode}`, body.userId, update);
    return jsonResponse({ success: true });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
