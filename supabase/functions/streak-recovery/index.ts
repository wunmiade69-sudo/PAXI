import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { streakRecoveryAvailable } from '../_shared/streakRecoveryGate.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);
  const userId = await getAuthenticatedUserId(req);
  if (!userId) return json({ code: 'not_authenticated' }, 401);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch { return json({ code: 'invalid_body' }, 400); }
  const action = body.action;
  if (typeof action !== 'string' || !['status', 'start', 'start_ad', 'complete', 'cancel'].includes(action)) {
    return json({ code: 'invalid_action' }, 400);
  }
  for (const field of ['attemptId', 'requestId']) {
    if (body[field] !== undefined && (typeof body[field] !== 'string' || !uuid.test(body[field] as string))) {
      return json({ code: 'invalid_id' }, 400);
    }
  }
  // Only authenticated provider postbacks qualify shows; never browser success.
  // Remains default-off until the separately approved SQL/provider release.
  const available = streakRecoveryAvailable(name => Deno.env.get(name));
  if (!available && ['start', 'start_ad', 'complete'].includes(action)) {
    return json({ code: 'provider_verification_unavailable', error: 'Verified ad completion is not configured.' }, 503);
  }
  const { data, error } = await createSupabaseAdminClient().rpc('streak_recovery_action', {
    p_user_id: userId, p_action: action,
    p_attempt_id: body.attemptId ?? null, p_request_id: body.requestId ?? null,
  });
  if (error) {
    const code = /^[a-z_]+$/.test(error.message) ? error.message : 'recovery_failed';
    return json({ code, error: code.replaceAll('_', ' ') }, 400);
  }
  return json({ ...data, available });
});
