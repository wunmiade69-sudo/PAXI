// BSC-only manual settlement. This endpoint never trusts browser-supplied
// amounts or transaction data and delegates the atomic review to a locked RPC.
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
  depositId?: string;
  action?: 'approve' | 'reject';
  rejectionReason?: string;
  approvalEvidenceReference?: string;
}

function canReviewDeposits(permissions: Record<string, unknown> | undefined): boolean {
  const treasury = permissions?.treasury as Record<string, unknown> | undefined;
  // The current role contract has one explicit financial-review capability.
  // Pool administration alone must never authorize settlement or rejection.
  return treasury?.approve_withdrawals === true;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let body: ReviewBody;
  try {
    body = (await req.json()) as ReviewBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  if (!body.sessionToken || !body.depositId || !body.action) {
    return jsonResponse({ error: 'sessionToken, depositId and action are required', code: 'missing_fields' }, 400);
  }
  if (!UUID_PATTERN.test(body.depositId)) {
    return jsonResponse({ error: 'Invalid deposit identifier', code: 'invalid_deposit_id' }, 400);
  }
  if (!['approve', 'reject'].includes(body.action)) {
    return jsonResponse({ error: 'Invalid review action', code: 'invalid_action' }, 400);
  }
  if (body.action === 'reject' && (body.rejectionReason?.trim().length ?? 0) > 500) {
    return jsonResponse({ error: 'Rejection reason is too long', code: 'invalid_rejection_reason' }, 400);
  }
  if (body.action === 'approve') {
    const evidenceLength = body.approvalEvidenceReference?.trim().length ?? 0;
    if (evidenceLength < 24 || evidenceLength > 500) {
      return jsonResponse({
        error: 'Approval requires a 24-500 character independent ownership-evidence reference',
        code: 'missing_approval_evidence',
      }, 400);
    }
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, body.sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const adminUser = adminSession.admin_users as unknown as {
    id?: string;
    user_id?: string;
    admin_roles?: { permissions?: Record<string, unknown> };
  } | null;
  if (!adminUser?.user_id || !canReviewDeposits(adminUser.admin_roles?.permissions)) {
    return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
  }

  const { data, error } = await supabaseAdmin.rpc('admin_review_bsc_deposit', {
    p_admin_user_id: adminUser.user_id,
    p_deposit_id: body.depositId,
    p_action: body.action,
    p_rejection_reason: body.action === 'reject' ? (body.rejectionReason?.trim() || null) : null,
    p_approval_evidence_reference: body.action === 'approve' ? body.approvalEvidenceReference?.trim() : null,
  });

  if (error) {
    console.error('admin_review_bsc_deposit failed', error);
    const lowerMessage = error.message.toLowerCase();
    const status = lowerMessage.includes('not found') ? 404 : lowerMessage.includes('different authorized administrator') ? 403 : 400;
    return jsonResponse({ error: error.message, code: 'deposit_review_failed' }, status);
  }

  await supabaseAdmin.from('audit_logs').insert({
    actor_type: 'admin',
    actor_id: adminUser.id ?? adminUser.user_id,
    action: `bsc_deposit.${body.action}`,
    entity_type: 'deposit',
    entity_id: body.depositId,
    after_data: data,
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });

  return jsonResponse({ deposit: data });
});
