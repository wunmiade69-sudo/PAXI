import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  let mismatch = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);

  for (let index = 0; index < length; index += 1) {
    mismatch |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return mismatch === 0;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedSeverities = new Set(['low', 'medium', 'high', 'critical']);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  let body: {
    userId?: string;
    flagType?: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    description?: string;
    metadata?: Record<string, unknown>;
    sessionToken?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { userId, flagType, severity = 'medium', description, metadata, sessionToken } = body;

  if (!userId || !flagType || !uuidPattern.test(userId)) {
    return jsonResponse({ error: 'Missing required parameters', code: 'missing_params' }, 400);
  }
  if (flagType.length > 120 || !allowedSeverities.has(severity)) {
    return jsonResponse({ error: 'Invalid flag parameters', code: 'invalid_flag_parameters' }, 400);
  }

  // This function uses the service role to write admin-only tables. It must
  // never accept arbitrary public POSTs: an internal security worker must
  // present the server-only PAXI_INTERNAL_SECURITY_KEY, or a human operator
  // must present a current admin_sessions token with Settings edit access.
  const expectedInternalKey = Deno.env.get('PAXI_INTERNAL_SECURITY_KEY');
  const providedInternalKey = req.headers.get('x-paxi-internal-security-key');
  const trustedInternalCall = Boolean(
    expectedInternalKey &&
      providedInternalKey &&
      constantTimeEquals(providedInternalKey, expectedInternalKey),
  );

  let actorType: 'system' | 'admin' = 'system';
  let actorId: string | null = null;

  if (!trustedInternalCall) {
    if (!sessionToken) {
      return jsonResponse({ error: 'Authentication is required', code: 'authentication_required' }, 401);
    }

    const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

    if (sessionError || !adminSession) {
      return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
    }

    const permissions = adminSession.admin_users?.admin_roles?.permissions?.settings ?? {};
    if (permissions.edit !== true) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }

    actorType = 'admin';
    actorId = adminSession.admin_user_id;
  }

  // Insert a new security flag
  const { data: newFlag, error: insertError } = await supabaseAdmin
    .from('security_flags')
    .insert({
      user_id: userId,
      flag_type: flagType,
      severity: severity,
      description: description || `Flagged for ${flagType} activity.`,
      is_active: true,
      triggered_by: actorType,
      metadata: metadata || {},
    })
    .select('*')
    .single();

  if (insertError || !newFlag) {
    console.error('Error creating security flag:', insertError);
    return jsonResponse({ error: 'Failed to flag activity', code: 'flag_creation_failed' }, 500);
  }

  // Add to manual review queue if severity is high or critical
  if (severity === 'high' || severity === 'critical') {
    const { error: reviewError } = await supabaseAdmin
      .from('manual_review_queue')
      .upsert(
        {
          user_id: userId,
          reason: `Account flagged for ${flagType} activity (severity: ${severity}).`,
          status: 'pending',
        },
        { onConflict: 'user_id', ignoreDuplicates: true } // Only add if not already in queue
      );

    if (reviewError) {
      console.error('Error adding user to manual review queue:', reviewError);
    }
  }

  // Log audit event
  const { error: auditError } = await supabaseAdmin.from('audit_logs').insert({
    actor_type: actorType,
    actor_id: actorId,
    action: `security.flagged_${flagType}`,
    entity_type: 'users',
    entity_id: userId,
    after_data: { flagId: newFlag.id, flagType, severity },
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });
  if (auditError) {
    console.error('Failed to write security flag audit log', auditError);
  }

  return jsonResponse({ success: true, flag: newFlag });
});
