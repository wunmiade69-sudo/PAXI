// Read-only, aggregate-only administrator programme health. No grant/edit mode.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';
import { corsHeaders } from '../_shared/cors.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  try {
    let body: unknown;
    try { body = await req.json(); }
    catch { return json({ error: 'Invalid JSON', code: 'invalid_body' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Invalid body', code: 'invalid_body' }, 400);
    const input = body as Record<string, unknown>;
    const client = createSupabaseAdminClient();
    const { data: session, error } = await validateAdminSession(client, input.sessionToken);
    if (error || !session) return json({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
    if (session.admin_users.admin_roles.permissions.settings?.view !== true) {
      return json({ error: 'Settings view permission is required', code: 'forbidden' }, 403);
    }
    if (input.mode !== 'overview' || Object.keys(input).some(key => !['sessionToken', 'mode'].includes(key))) {
      return json({ error: 'Only a read-only overview is supported', code: 'invalid_mode' }, 400);
    }
    if (Deno.env.get('PAXI_STAGE_ACHIEVEMENTS_ENABLED') !== 'true') {
      return json({ error: 'Stage overview is not enabled', code: 'rollout_disabled' }, 503);
    }
    const result = await client.rpc('stage_achievement_admin_overview_v1');
    if (result.error || !result.data) return json({ error: 'The stage overview is unavailable', code: 'stage_overview_unavailable' }, 503);
    return json(result.data);
  } catch {
    return json({ error: 'The stage overview is unavailable', code: 'stage_overview_unavailable' }, 503);
  }
});
