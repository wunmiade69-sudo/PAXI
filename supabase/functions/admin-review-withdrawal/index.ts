// PAXI - POST /functions/v1/admin-review-withdrawal
//
// Request:  { sessionToken: string, withdrawalId: string,
//              action: 'approve'|'reject'|'complete',
//              txHash?: string, rejectionReason?: string }
// Response: { request: withdrawal_requests }
//
// 'complete' is how the admin confirms they have manually sent the
// funds on-chain - it requires a txHash. 'reject' automatically refunds
// the held amount back to the user's wallet.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ReviewBody {
  sessionToken?: string;
  withdrawalId?: string;
  action?: 'approve' | 'reject' | 'complete';
  txHash?: string;
  rejectionReason?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  let body: ReviewBody;
  try {
    body = (await req.json()) as ReviewBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { sessionToken, withdrawalId, action } = body;
  if (!sessionToken || !withdrawalId || !action) {
    return jsonResponse(
      { error: 'sessionToken, withdrawalId and action are required', code: 'missing_fields' },
      400,
    );
  }
  if (!['approve', 'reject', 'complete'].includes(action)) {
    return jsonResponse({ error: 'Invalid action', code: 'invalid_action' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions;
  const canReview = permissions?.treasury?.approve_withdrawals === true;
  if (!canReview) {
    return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
  }

  // A privileged role must never be able to approve, reject, or mark its own
  // withdrawal as complete. Requiring a different administrator preserves the
  // four-eyes control even when an admin is also a PAXI player.
  const { data: withdrawalRequest, error: withdrawalLookupError } = await supabaseAdmin
    .from('withdrawal_requests')
    .select('user_id')
    .eq('id', withdrawalId)
    .maybeSingle();

  if (withdrawalLookupError) {
    console.error('Failed to resolve withdrawal owner', withdrawalLookupError);
    return jsonResponse({ error: 'Unable to review this withdrawal', code: 'withdrawal_lookup_failed' }, 500);
  }
  if (!withdrawalRequest) {
    return jsonResponse({ error: 'Withdrawal request not found', code: 'withdrawal_not_found' }, 404);
  }
  const reviewerUserId = adminSession.admin_users.user_id;
  if (!reviewerUserId) {
    return jsonResponse({ error: 'Administrator account is not linked to a player identity', code: 'admin_identity_invalid' }, 403);
  }
  if (withdrawalRequest.user_id === reviewerUserId) {
    return jsonResponse({
      error: 'A different authorized administrator must review your own withdrawal',
      code: 'self_review_forbidden',
    }, 403);
  }

  if (action === 'complete' && (!body.txHash || body.txHash.trim().length === 0)) {
    return jsonResponse(
      { error: 'txHash is required to mark a withdrawal as sent', code: 'missing_tx_hash' },
      400,
    );
  }

  const { data, error } = await supabaseAdmin.rpc('admin_review_withdrawal', {
    // withdrawal_requests.reviewed_by references public.users(id), whereas
    // admin_user_id is the separate admin_users row identifier. Passing the
    // linked player identity keeps the independent-review control and satisfies
    // the immutable reviewer foreign key.
    p_admin_user_id: reviewerUserId,
    p_withdrawal_id: withdrawalId,
    p_action: action,
    p_tx_hash: body.txHash ?? null,
    p_rejection_reason: body.rejectionReason ?? null,
  });

  if (error) {
    console.error('admin_review_withdrawal failed', error);
    return jsonResponse({ error: error.message, code: 'withdrawal_review_failed' }, 400);
  }

  await supabaseAdmin.from('audit_logs').insert({
    actor_type: 'admin',
    actor_id: adminSession.admin_user_id,
    action: `withdrawal.${action}`,
    entity_type: 'withdrawal_request',
    entity_id: withdrawalId,
    after_data: data,
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });

  return jsonResponse({ request: data });
});
