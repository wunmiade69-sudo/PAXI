// PAXI - POST /functions/v1/convert-points
// Request:  { pointsAmount: number, idempotencyKey: string }
// Response: { pointsConverted, paxiCredited, rateUsed }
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

  // Conversion is intentionally paused until the season conversion policy is published.
  // Keep this server-side gate so direct API calls cannot bypass the UI.
  return jsonResponse({ error: 'Points conversion is coming soon.', code: 'conversion_not_available' }, 503);

  let body: { pointsAmount?: number; idempotencyKey?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.pointsAmount || !body.idempotencyKey) {
    return jsonResponse({ error: 'pointsAmount and idempotencyKey are required', code: 'missing_fields' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data, error } = await supabaseAdmin
    .rpc('convert_points_to_paxi', {
      p_user_id: userId,
      p_points_amount: body.pointsAmount,
      p_idempotency_key: body.idempotencyKey,
    })
    .single();

  if (error) {
    console.error('convert_points_to_paxi failed', error);
    return jsonResponse({ error: error.message, code: 'conversion_failed' }, 400);
  }

  return jsonResponse({ result: data });
});
