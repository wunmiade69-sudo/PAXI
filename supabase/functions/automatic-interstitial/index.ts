// PAXI - authenticated 40-minute automatic Monetag interstitial gate.
// It stores no UI state and never grants currency; it only issues timed slots.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface AutomaticRequest {
  action?: 'status' | 'claim';
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const userId = await getAuthenticatedUserId(req);
  if (!userId) return jsonResponse({ error: 'Not authenticated' }, 401);

  let body: AutomaticRequest;
  try {
    body = await req.json() as AutomaticRequest;
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const rpcName = body.action === 'claim' ? 'claim_automatic_ad_cooldown' : 'arm_automatic_ad_cooldown';
  if (body.action !== 'status' && body.action !== 'claim') return jsonResponse({ error: 'Invalid request' }, 400);

  const { data, error } = await supabaseAdmin.rpc(rpcName, { p_user_id: userId });
  if (error || !data) return jsonResponse({ error: error?.message ?? 'Could not update ad cooldown' }, 400);

  const response = data as { granted?: boolean; next_eligible_at: string };
  if (body.action === 'claim') {
    return jsonResponse({ granted: Boolean(response.granted), nextEligibleAt: response.next_eligible_at });
  }

  const nextMs = new Date(response.next_eligible_at).getTime();
  return jsonResponse({
    nextEligibleAt: response.next_eligible_at,
    remainingMs: Math.max(nextMs - Date.now(), 0),
  });
});
