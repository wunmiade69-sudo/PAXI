// PAXI - POST /functions/v1/admin-list-withdrawals
//
// Request:  { sessionToken: string, status?: string }
// Response: { requests: Array<withdrawal_requests + user telegram info> }
//
// withdrawal_requests only has a "users can view their own" RLS policy,
// so the admin panel (which authenticates via admin_sessions, not a
// Supabase auth session) has to go through a service-role Edge
// Function to see every user's requests.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ListBody {
  sessionToken?: string;
  status?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  let body: ListBody;
  try {
    body = (await req.json()) as ListBody;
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

  const permissions = adminSession.admin_users.admin_roles.permissions;
  // Queue visibility mirrors the protected review capability and dashboard.
  // Managing pools alone never grants access to withdrawal review records.
  const canView = permissions?.treasury?.view === true || permissions?.treasury?.approve_withdrawals === true;
  if (!canView) {
    return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
  }

  let query = supabaseAdmin
    .from('withdrawal_requests')
    .select(
      `id, user_id, currency, amount, fee_amount, net_amount, destination_address, network,
       status, tx_hash, requested_at, reviewed_at, completed_at, rejection_reason,
       users:user_id ( telegram_id, telegram_username, first_name )`,
    )
    .order('requested_at', { ascending: false })
    .limit(200);

  if (body.status) {
    query = query.eq('status', body.status);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Failed to list withdrawal requests', error);
    return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
  }

  return jsonResponse({ requests: data ?? [] });
});
