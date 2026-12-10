// PAXI - POST /functions/v1/checkin-claim
//
// Request:  { idempotencyKey: string }
// Response: { checkin: UserCheckin }
//
// All validation (one claim per UTC day, streak calculation, which
// reward day applies) lives in perform_checkin() (Sprint 5 migration).
// This route only resolves identity and calls it.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface CheckinClaimRequestBody {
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

  let body: CheckinClaimRequestBody;
  try {
    body = (await req.json()) as CheckinClaimRequestBody;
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

  const { data, error } = await supabaseAdmin.rpc('perform_checkin', {
    p_user_id: userId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('perform_checkin failed', error);
    return jsonResponse({ error: error.message, code: 'checkin_failed' }, 400);
  }

  const checkin = Array.isArray(data) ? data[0] : data;
  if (!checkin?.id || !checkin.reward_config_id) {
    return jsonResponse(
      { error: 'Check-in completed without a reward snapshot.', code: 'reward_snapshot_missing' },
      500,
    );
  }

  const { data: rewardConfig, error: rewardConfigError } = await supabaseAdmin
    .from('reward_config')
    .select('label, amount, currency_type')
    .eq('id', checkin.reward_config_id)
    .maybeSingle();

  if (rewardConfigError || !rewardConfig) {
    console.error('Unable to resolve check-in reward snapshot', rewardConfigError);
    return jsonResponse(
      { error: 'Check-in completed, but the reward details are temporarily unavailable.', code: 'reward_details_unavailable' },
      500,
    );
  }

  const baseAmount = Number(rewardConfig.amount);
  const streakCount = Number(checkin.streak_count);
  const rewardAmount = baseAmount * streakCount;

  return jsonResponse({
    checkin: {
      ...checkin,
      reward: {
        amount: rewardAmount,
        currency_type: rewardConfig.currency_type,
        label: rewardConfig.label,
      },
    },
  });
});
