// PAXI - POST /functions/v1/admin-audit-logs
// Request: { sessionToken, entityType?, actorType?, limit? }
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

  const { sessionToken } = body;
  if (!sessionToken) {
    return jsonResponse({ error: 'sessionToken is required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions?.audit_logs ?? {};
  if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);

  let query = supabaseAdmin
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(body.limit ?? 100);

  if (body.entityType) query = query.eq('entity_type', body.entityType);
  if (body.actorType) query = query.eq('actor_type', body.actorType);

  const { data, error } = await query;
  if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
  return jsonResponse({ logs: data ?? [] });
});
