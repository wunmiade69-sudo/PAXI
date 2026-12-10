// PAXI - POST /functions/v1/lucky-draw-entry
// Request:  { eventId, quantity, idempotencyKey }
// Response: lucky_draw_entries row
//
// REWRITTEN: the previous version hand-rolled entry logic and called
// deduct_balance(), which updates users.balance_points/balance_usdt/
// balance_paxi - columns that do not exist anywhere in this schema
// (balances live on the separate `wallets` table). Every entry attempt
// was failing with a database error. A correct, complete function
// (enter_lucky_draw - real idempotency, row locking, event window
// checks, max-entries enforcement, proper wallet debit) already
// existed and was simply never called. This just calls it.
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

  let body: { eventId?: string; quantity?: number; idempotencyKey?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.eventId || !body.quantity || !body.idempotencyKey) {
    return jsonResponse({ error: 'eventId, quantity and idempotencyKey are required', code: 'missing_fields' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.rpc('enter_lucky_draw', {
    p_user_id: userId,
    p_event_id: body.eventId,
    p_quantity: body.quantity,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('enter_lucky_draw failed', error);
    return jsonResponse({ error: error.message, code: 'entry_failed' }, 400);
  }

  return jsonResponse(data);
});
