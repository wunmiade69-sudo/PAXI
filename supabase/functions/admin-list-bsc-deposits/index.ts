// BSC-only, administrator-authorized deposit review queue. Read access is
// server-side because administrators authenticate with admin_sessions, not RLS.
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
  reviewStatus?: 'pending' | 'awaiting_confirmations' | 'approved' | 'rejected' | 'duplicate';
}

function canViewDeposits(permissions: Record<string, unknown> | undefined): boolean {
  const treasury = permissions?.treasury as Record<string, unknown> | undefined;
  return treasury?.view === true || treasury?.approve_withdrawals === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let body: ListBody;
  try {
    body = (await req.json()) as ListBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.sessionToken) return jsonResponse({ error: 'sessionToken is required', code: 'missing_fields' }, 400);

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, body.sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const adminUser = adminSession.admin_users as unknown as { admin_roles?: { permissions?: Record<string, unknown> } } | null;
  if (!canViewDeposits(adminUser?.admin_roles?.permissions)) {
    return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
  }

  const validStatuses = new Set(['pending', 'awaiting_confirmations', 'approved', 'rejected', 'duplicate']);
  if (body.reviewStatus && !validStatuses.has(body.reviewStatus)) {
    return jsonResponse({ error: 'Invalid review status', code: 'invalid_review_status' }, 400);
  }

  let query = supabaseAdmin
    .from('deposits')
    .select(
      `id, user_id, currency, amount, tx_hash, from_address, to_address, network, confirmations,
       status, review_status, reviewed_at, reviewed_by, rejection_reason, review_evidence_reference, chain_id, token_contract,
       transfer_log_index, receipt_status, block_number, detected_at, confirmed_at,
       users:user_id (telegram_id, telegram_username, first_name)`,
    )
    .eq('network', 'BSC')
    .eq('currency', 'usdt')
    .order('detected_at', { ascending: false })
    .limit(200);

  if (body.reviewStatus) query = query.eq('review_status', body.reviewStatus);

  const { data, error } = await query;
  if (error) {
    console.error('Failed to list BSC deposits', error);
    return jsonResponse({ error: 'Unable to load BSC deposit history', code: 'list_failed' }, 500);
  }

  return jsonResponse({ deposits: data ?? [] });
});
