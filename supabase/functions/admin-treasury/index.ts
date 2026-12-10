// PAXI - POST /functions/v1/admin-treasury
// Request: { sessionToken, mode: 'list_accounts'|'list_transactions', accountId? }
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.treasury ?? {};
  if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);

  if (mode === 'list_accounts') {
    const { data, error } = await supabaseAdmin
      .from('treasury_accounts')
      .select('*')
      .order('name', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ accounts: data ?? [] });
  }

  if (mode === 'list_transactions') {
    let query = supabaseAdmin
      .from('treasury_transactions')
      .select('*, treasury_accounts(name, currency)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (body.accountId) query = query.eq('account_id', body.accountId);

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ transactions: data ?? [] });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
