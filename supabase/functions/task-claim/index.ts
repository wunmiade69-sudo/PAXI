// PAXI - POST /functions/v1/task-claim
//
// Request:  { taskId: string, idempotencyKey: string }
// Response: { progress: UserTaskProgress }
//
// Shared by both Daily Tasks and Weekly Challenges - they are the same
// `tasks` table distinguished by `frequency`. All validation (task must
// be completed for its CURRENT period, not already claimed) lives in
// claim_task_reward() (Sprint 5 migration). This route only resolves
// identity and calls it.
//
// There is deliberately no "report-progress" edge function here: task
// progress only ever moves via public.report_task_event(), called
// server-side from within other features' own validated flows (e.g.
// mining-claim). No client request can move a task's progress directly.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

interface TaskClaimRequestBody {
  taskId?: string;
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

  let body: TaskClaimRequestBody;
  try {
    body = (await req.json()) as TaskClaimRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }
  if (!body.taskId || !body.idempotencyKey) {
    return jsonResponse(
      { error: 'taskId and idempotencyKey are required', code: 'missing_fields' },
      400,
    );
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data, error } = await supabaseAdmin.rpc('claim_task_reward', {
    p_user_id: userId,
    p_task_id: body.taskId,
    p_idempotency_key: body.idempotencyKey,
  });

  if (error) {
    console.error('claim_task_reward failed', error);
    return jsonResponse({ error: error.message, code: 'task_claim_failed' }, 400);
  }

  return jsonResponse({ progress: data });
});
