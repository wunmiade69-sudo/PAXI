// PAXI - POST /functions/v1/mining-claim
//
// Request:  { sessionId: string, idempotencyKey: string }
// Response: { session: MiningSession }
//
// All validation (ownership, not-already-claimed, "has the session
// actually finished per server time") lives in claim_mining_session()
// (Sprint 4 migration). This route only resolves identity and calls it.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface MiningClaimRequestBody {
  sessionId?: string;
  idempotencyKey?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  let userId: string | null;
  try {
    userId = await getAuthenticatedUserId(req);
  } catch (err) {
    console.error('Failed to resolve authenticated user', err);
    return jsonResponse({ error: 'Server misconfigured', code: 'server_misconfigured' }, 500);
  }
  if (!userId) {
    return jsonResponse({ error: 'Not authenticated', code: 'not_authenticated' }, 401);
  }

  let body: MiningClaimRequestBody;
  try {
    body = (await req.json()) as MiningClaimRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.sessionId || !body.idempotencyKey) {
    return jsonResponse(
      { error: 'sessionId and idempotencyKey are required', code: 'missing_fields' },
      400,
    );
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('claim_mining_session', {
    p_user_id: userId,
    p_session_id: body.sessionId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('claim_mining_session failed', error);
    return jsonResponse({ error: error.message, code: 'mining_claim_failed' }, 400);
  }

  return jsonResponse({ session: data });
});
