// PAXI - authenticated Monetag Rewarded Interstitial session API.
// Creates and reads server-tracked sessions; it never credits a wallet itself.
import { createSupabaseAdminClient } from "../_shared/supabaseAdmin.ts";
import { getAuthenticatedUserId } from "../_shared/getAuthenticatedUser.ts";
import { corsHeaders } from "../_shared/cors.ts";

type SessionAction = "start" | "status";

interface SessionRequest {
  action?: SessionAction;
  trackingId?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function serializeStart(data: Record<string, unknown>) {
  return {
    trackingId: data.tracking_id,
    requestVar: data.request_var,
    rewardAmount: Number(data.reward_amount),
    rewardCurrency: data.reward_currency,
    expiresAt: data.expires_at,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST")
    return jsonResponse({ error: "Method not allowed" }, 405);

  const userId = await getAuthenticatedUserId(req);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);

  let body: SessionRequest;
  try {
    body = (await req.json()) as SessionRequest;
  } catch {
    return jsonResponse({ error: "Invalid request body" }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  if (body.action === "start") {
    const { data, error } = await supabaseAdmin.rpc(
      "start_monetag_reward_session",
      {
        p_user_id: userId,
        p_zone_id: "11102556",
      }
    );
    if (error || !data)
      return jsonResponse(
        { error: error?.message ?? "Could not start ad reward" },
        400
      );
    return jsonResponse(serializeStart(data as Record<string, unknown>));
  }

  if (body.action === "status" && body.trackingId) {
    const { data, error } = await supabaseAdmin
      .from("monetag_reward_sessions")
      .select("status,reward_amount,reward_currency")
      .eq("tracking_id", body.trackingId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error)
      return jsonResponse({ error: "Could not read ad reward status" }, 500);
    if (!data)
      return jsonResponse({ error: "Ad reward session not found" }, 404);
    return jsonResponse({
      status: data.status,
      rewardAmount: Number(data.reward_amount),
      rewardCurrency: data.reward_currency,
    });
  }

  return jsonResponse({ error: "Invalid request" }, 400);
});
