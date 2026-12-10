// PAXI - POST /functions/v1/mining-start
//
// Request:  { idempotencyKey: string }
// Response: { session: MiningSession }
//
// This route is intentionally thin - all validation (tier resolution,
// overlapping sessions, cooldown, daily cap) lives in the
// start_mining_session() Postgres function (Sprint 4 migration), which
// only service_role can execute. This function's only jobs are:
// resolve the caller's identity from their session, and call it.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface MiningStartRequestBody {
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

  let body: MiningStartRequestBody;
  try {
    body = (await req.json()) as MiningStartRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.idempotencyKey) {
    return jsonResponse(
      { error: 'idempotencyKey is required', code: 'missing_idempotency_key' },
      400,
    );
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('start_mining_session', {
    p_user_id: userId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('start_mining_session failed', error);
    return jsonResponse({ error: error.message, code: 'mining_start_failed' }, 400);
  }

  return jsonResponse({ session: data });
});
