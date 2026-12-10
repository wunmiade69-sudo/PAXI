// PAXI - POST /functions/v1/purchase-vip
//
// Request:  { vipTierId: string, idempotencyKey: string }
// Response: { membership: vip_memberships }
//
// Debits vip_tiers.price_usdt from the caller's wallet and grants (or
// extends) VIP. All validation lives in purchase_vip_tier() so this
// route only resolves identity and calls it.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface PurchaseVipBody {
  vipTierId?: string;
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

  let body: PurchaseVipBody;
  try {
    body = (await req.json()) as PurchaseVipBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.vipTierId || !body.idempotencyKey) {
    return jsonResponse(
      { error: 'vipTierId and idempotencyKey are required', code: 'missing_fields' },
      400,
    );
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('purchase_vip_tier', {
    p_user_id: userId,
    p_vip_tier_id: body.vipTierId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('purchase_vip_tier failed', error);
    return jsonResponse({ error: error.message, code: 'vip_purchase_failed' }, 400);
  }

  return jsonResponse({ membership: data });
});
