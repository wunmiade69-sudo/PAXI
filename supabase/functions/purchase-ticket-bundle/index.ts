// PAXI - POST /functions/v1/purchase-ticket-bundle
// Request:  { bundleId: string, idempotencyKey: string }
// Response: { credit: lucky_draw_ticket_credits }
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

  let body: { bundleId?: string; idempotencyKey?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.bundleId || !body.idempotencyKey) {
    return jsonResponse({ error: 'bundleId and idempotencyKey are required', code: 'missing_fields' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.rpc('purchase_ticket_bundle', {
    p_user_id: userId,
    p_bundle_id: body.bundleId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('purchase_ticket_bundle failed', error);
    return jsonResponse({ error: error.message, code: 'ticket_bundle_purchase_failed' }, 400);
  }

  return jsonResponse({ credit: data });
});
