// PAXI - POST /functions/v1/redeem-secret-code
// Request:  { code: string, idempotencyKey: string }
// Response: { claim: reward_claims }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let userId: string | null;
  try {
    userId = await getAuthenticatedUserId(req);
  } catch (err) {
    console.error('Failed to resolve authenticated user', err);
    return jsonResponse({ error: 'Server misconfigured', code: 'server_misconfigured' }, 500);
  }
  if (!userId) return jsonResponse({ error: 'Not authenticated', code: 'not_authenticated' }, 401);

  let body: { code?: string; idempotencyKey?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.code || !body.idempotencyKey) {
    return jsonResponse({ error: 'code and idempotencyKey are required', code: 'missing_fields' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.rpc('redeem_secret_code', {
    p_user_id: userId,
    p_code: body.code,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('redeem_secret_code failed', error);
    return jsonResponse({ error: error.message, code: 'redeem_failed' }, 400);
  }

  // reward_claims only stores reward_config_id - fetch the actual
  // label/amount/currency so the client can show what was won.
  const { data: rewardConfig } = await supabaseAdmin
    .from('reward_config')
    .select('label, currency_type, amount, type')
    .eq('id', data.reward_config_id)
    .single();

  return jsonResponse({ claim: { ...data, reward_config: rewardConfig } });
});
