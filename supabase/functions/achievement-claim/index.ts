// PAXI - POST /functions/v1/achievement-claim
//
// Request:  { achievementId: string, idempotencyKey: string }
// Response: { progress: UserAchievement }
//
// All validation (must be unlocked, not already claimed) lives in
// claim_achievement_reward() (Sprint 6 migration). This route only
// resolves identity and calls it.
//
// As with Tasks, there is deliberately no "report-progress" edge
// function here: achievement progress only ever moves via
// public.report_achievement_event(), called server-side from within
// other features' own validated flows (mining, check-ins, tasks,
// leveling). No client request can move achievement progress directly.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface AchievementClaimRequestBody {
  achievementId?: string;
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

  let body: AchievementClaimRequestBody;
  try {
    body = (await req.json()) as AchievementClaimRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.achievementId || !body.idempotencyKey) {
    return jsonResponse(
      { error: 'achievementId and idempotencyKey are required', code: 'missing_fields' },
      400,
    );
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('claim_achievement_reward', {
    p_user_id: userId,
    p_achievement_id: body.achievementId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('claim_achievement_reward failed', error);
    return jsonResponse({ error: error.message, code: 'achievement_claim_failed' }, 400);
  }

  return jsonResponse({ progress: data });
});
