// PAXI - public Monetag server-to-server postback endpoint.
// JWT is intentionally disabled at deployment because Monetag does not send a
// user JWT. A high-entropy MONETAG_POSTBACK_TOKEN plus tracked server session
// validates each callback before any wallet movement can occur.
import { createSupabaseAdminClient } from "../_shared/supabaseAdmin.ts";
import { readMonetagCallback, sanitizedMonetagEvent } from "../_shared/monetagPostback.ts";
import { streakRecoveryAvailable } from "../_shared/streakRecoveryGate.ts";

function response(message: string, status = 200): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET") return response("Method not allowed", 405);

  const callbackToken = Deno.env.get("MONETAG_POSTBACK_TOKEN");
  if (!callbackToken) {
    return response("Server configuration missing", 500);
  }

  const url = new URL(req.url);
  if (url.searchParams.get("token") !== callbackToken)
    return response("Unauthorized", 401);

  const { trackingId, zoneId, eventType, rewardEventType } =
    readMonetagCallback(url);
  const expectedZone = "11102556";

  if (!trackingId || !zoneId || zoneId !== expectedZone)
    return response("Invalid postback", 400);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      trackingId
    )
  ) {
    return response("Invalid tracking ID", 400);
  }

  // Exactly one SQL router chooses recovery OR normal economics. Missing repair
  // / transport errors fail closed; never retry the other settlement path.
  try {
    const { error } = await createSupabaseAdminClient().rpc("process_monetag_postback", {
      p_tracking_id: trackingId,
      p_zone_id: zoneId,
      p_event_type: eventType,
      p_reward_event_type: rewardEventType,
      p_provider_event: sanitizedMonetagEvent(url, callbackToken),
      p_recovery_enabled: streakRecoveryAvailable(name => Deno.env.get(name)),
    });
    if (error) return response("Retry later", 500);
  } catch {
    // Never log raw RPC errors: provider query strings contain the secret token.
    return response("Retry later", 500);
  }

  return response("OK");
});
