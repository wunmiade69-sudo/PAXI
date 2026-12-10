// Authenticated task funnel event collector. It stores only the PAXI user/task
// identifiers, a constrained event/source pair and a client idempotency key.
// It cannot complete tasks, approve evidence, or issue rewards.
import { createSupabaseAdminClient } from "../_shared/supabaseAdmin.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { getAuthenticatedUserId } from "../_shared/getAuthenticatedUser.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CLIENT_EVENTS = new Set(["viewed", "started"]);
const SOURCES = new Set(["task_card", "task_link", "task_verify", "task_action"]);

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  const userId = await getAuthenticatedUserId(req);
  if (!userId) return response({ error: "Authentication required", code: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; }
  catch { return response({ error: "Invalid request body", code: "invalid_body" }, 400); }

  const taskId = typeof body.taskId === "string" ? body.taskId : "";
  const eventType = typeof body.eventType === "string" ? body.eventType : "";
  const eventKey = typeof body.eventKey === "string" ? body.eventKey : "";
  const source = typeof body.source === "string" ? body.source : "";
  if (!UUID_PATTERN.test(taskId) || !UUID_PATTERN.test(eventKey) || !CLIENT_EVENTS.has(eventType) || !SOURCES.has(source)) {
    return response({ error: "Task engagement event is invalid", code: "invalid_event" }, 400);
  }
  if (eventType === "viewed" && source !== "task_card") {
    return response({ error: "Viewed events must originate from a task card", code: "invalid_source" }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.rpc("track_task_engagement", {
    p_task_id: taskId,
    p_user_id: userId,
    p_event_type: eventType,
    p_event_key: eventKey,
    p_source: source,
  });
  if (error) return response({ error: "Task engagement could not be recorded", code: "tracking_unavailable" }, 503);
  return response({ tracked: data === true });
});
