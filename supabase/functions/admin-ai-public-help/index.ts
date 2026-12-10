import { corsHeaders } from '../_shared/cors.ts';
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';
import {
  buildPublicHelpRequest, isRecord, parsePublicHelpOutput, publicHelpConfiguration,
  PUBLIC_HELP_MODEL, PUBLIC_HELP_SOURCE_VERSION, PUBLIC_HELP_TOPICS,
  PROVIDER_DEADLINE_MS, readBoundedText,
  type PublicHelpAction, type PublicHelpTopic,
} from '../_shared/adminAiPublicHelp.ts';

const headers = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (status: number, payload: Record<string, unknown>) => new Response(JSON.stringify(payload), { status, headers });
const fail = (status: number, code: string) => reply(status, { code, error: 'Public help request could not be completed.' });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed');
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return fail(400, 'invalid_request');
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await readBoundedText(req.body, 2_048, req.signal));
    if (!isRecord(parsed)) return fail(400, 'invalid_request');
    body = parsed;
  } catch { return fail(req.signal.aborted ? 499 : 400, req.signal.aborted ? 'request_cancelled' : 'invalid_request'); }

  const statusOnly = body.action === 'status';
  const allowedKeys = statusOnly ? ['sessionToken', 'action'] : ['sessionToken', 'action', 'topic'];
  if (
    Object.keys(body).some((key) => !allowedKeys.includes(key)) ||
    typeof body.sessionToken !== 'string' || !body.sessionToken.trim() || body.sessionToken.length > 512 ||
    (!statusOnly && (body.action !== 'explain' && body.action !== 'draft_template')) ||
    (!statusOnly && (typeof body.topic !== 'string' || !Object.hasOwn(PUBLIC_HELP_TOPICS, body.topic)))
  ) return fail(400, 'invalid_request');

  try {
    const supabase = createSupabaseAdminClient();
    const { data: session, error } = await validateAdminSession(supabase, body.sessionToken);
    if (error || !session) return fail(401, 'invalid_session');
    const permission = session.admin_users.admin_roles.permissions.ai_assistant;
    if (permission?.view !== true || permission?.ask !== true) return fail(403, 'permission_denied');

    const configuration = publicHelpConfiguration((name) => Deno.env.get(name));
    if (statusOnly) return reply(200, { status: configuration, sourceVersion: PUBLIC_HELP_SOURCE_VERSION, publicOnly: true });
    if (configuration !== 'ready') return fail(503, configuration === 'disabled' ? 'feature_disabled' : 'configuration_required');
    if (req.signal.aborted) return fail(499, 'request_cancelled');

    // No private reads beyond active-session validation and durable quota RPCs.
    // No fallback counter: missing/unavailable/malformed RPC always fails closed.
    let reservation: string;
    try {
      const result = await supabase.rpc('admin_ai_public_help_reserve', { p_admin_user_id: session.admin_user_id });
      if (result.error || !isRecord(result.data)) return fail(503, 'quota_unavailable');
      if (result.data.allowed === false) return fail(429, 'quota_exceeded');
      if (result.data.allowed !== true || typeof result.data.reservation_id !== 'string' || !uuid.test(result.data.reservation_id) || typeof result.data.expires_at !== 'string' || !(Date.parse(result.data.expires_at) >= Date.now() + PROVIDER_DEADLINE_MS + 5_000)) return fail(503, 'quota_unavailable');
      reservation = result.data.reservation_id;
    } catch { return fail(503, 'quota_unavailable'); }

    const controller = new AbortController();
    let deadlineReached = false;
    const timer = setTimeout(() => { deadlineReached = true; controller.abort(); }, PROVIDER_DEADLINE_MS);
    const cancel = () => controller.abort();
    req.signal.addEventListener('abort', cancel, { once: true });
    let providerCompleted = false;
    let response: Response;
    try {
      if (req.signal.aborted) controller.abort();
      if (controller.signal.aborted) return fail(499, 'request_cancelled');
      const provider = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${PUBLIC_HELP_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('PAXI_ADMIN_AI_API_KEY')! },
        body: JSON.stringify(buildPublicHelpRequest(body.action as PublicHelpAction, body.topic as PublicHelpTopic)),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!provider.ok) {
        // Cancellation hooks may stall. Do not let error-body cleanup outlive
        // the provider deadline or turn a safe provider failure into a hung request.
        void provider.body?.cancel().catch(() => undefined);
        providerCompleted = true;
        response = fail(503, 'provider_unavailable');
      } else {
        const raw = await readBoundedText(provider.body, 16_384, controller.signal);
        providerCompleted = true;
        const text = parsePublicHelpOutput(JSON.parse(raw));
        response = reply(200, {
          text, advisory: true, manualReviewRequired: true,
          sourceVersion: PUBLIC_HELP_SOURCE_VERSION,
          source: 'Static public-interface editorial help; not live account or operational data',
          generatedAt: new Date().toISOString(),
        });
      }
    } catch {
      response = fail(deadlineReached ? 504 : req.signal.aborted ? 499 : 503,
        deadlineReached ? 'provider_timeout' : req.signal.aborted ? 'request_cancelled' : 'provider_unavailable');
    } finally {
      clearTimeout(timer);
      req.signal.removeEventListener('abort', cancel);
    }

    // Uncertain network/abort outcomes retain their lease until expiry. Daily
    // and minute budgets are NEVER refunded, including malformed/provider errors.
    if (providerCompleted && !controller.signal.aborted) {
      try {
        const finished = await supabase.rpc('admin_ai_public_help_finish', { p_reservation_id: reservation, p_admin_user_id: session.admin_user_id });
        if (finished.error || finished.data !== true) return fail(503, 'quota_unavailable');
      } catch { return fail(503, 'quota_unavailable'); }
    }
    if (controller.signal.aborted) return fail(deadlineReached ? 504 : 499, deadlineReached ? 'provider_timeout' : 'request_cancelled');
    return response;
  } catch {
    // No raw request, provider response, credential or database error logging.
    return fail(503, 'service_unavailable');
  }
});
