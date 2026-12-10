// PAXI - POST /functions/v1/withdraw-request
//
// Request:  { currency: 'points'|'tokens'|'usdt', amount: number,
//              destinationAddress: string, network?: string,
//              idempotencyKey: string }
// Response: { request: withdrawal_requests }
//
// Funds are held (debited) immediately so a pending request can't be
// spent twice; the request then waits in withdrawal_requests as
// 'pending' for manual admin review (see admin-review-withdrawal).
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface WithdrawRequestBody {
  currency?: string;
  amount?: number;
  destinationAddress?: string;
  network?: string;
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

  let body: WithdrawRequestBody;
  try {
    body = (await req.json()) as WithdrawRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { currency, amount, destinationAddress, idempotencyKey } = body;
  if (!currency || !amount || !destinationAddress || !idempotencyKey) {
    return jsonResponse(
      {
        error: 'currency, amount, destinationAddress and idempotencyKey are required',
        code: 'missing_fields',
      },
      400,
    );
  }
  if (typeof amount !== 'number' || amount <= 0) {
    return jsonResponse({ error: 'amount must be a positive number', code: 'invalid_amount' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('request_withdrawal', {
    p_user_id: userId,
    p_currency: currency,
    p_amount: amount,
    p_destination_address: destinationAddress,
    p_network: body.network ?? 'BEP20',
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    console.error('request_withdrawal failed', error);
    return jsonResponse({ error: error.message, code: 'withdrawal_request_failed' }, 400);
  }

  return jsonResponse({ request: data });
});
