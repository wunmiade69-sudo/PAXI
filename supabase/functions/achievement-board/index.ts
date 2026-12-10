// Reconciles recognition-only stages from committed server records. No browser identity, counter, amount or unlock flag is accepted.
import { createSupabaseAdminClient } from './_shared/supabaseAdmin.ts';
import { getAuthenticatedUserId } from './_shared/getAuthenticatedUser.ts';
import { corsHeaders } from './_shared/cors.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

async function stageRolloutEnabled(client: ReturnType<typeof createSupabaseAdminClient>): Promise<boolean> {
  const override = Deno.env.get('PAXI_STAGE_ACHIEVEMENTS_ENABLED');
  if (override === 'false') return false;
  if (override === 'true') return true;
  const { data, error } = await client.from('global_config').select('value').eq('key', 'stage_achievements_enabled').limit(1).maybeSingle();
  return !error && data?.value && typeof data.value === 'object' && (data.value as { enabled?: unknown }).enabled === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return json({ error: 'Not authenticated', code: 'not_authenticated' }, 401);
    let body: unknown;
    try { body = await req.json(); }
    catch { return json({ error: 'An empty JSON object is required', code: 'invalid_body' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'No progress or identity parameters are accepted', code: 'invalid_body' }, 400);
    }
    const input = body as Record<string, unknown>;
    const collect = input.mode === 'collect_badge' && Object.keys(input).length === 2
      && typeof input.achievementId === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.achievementId);
    if (Object.keys(input).length !== 0 && !collect) {
      return json({ error: 'No progress or identity parameters are accepted', code: 'invalid_body' }, 400);
    }
    const client = createSupabaseAdminClient();
    if (!await stageRolloutEnabled(client)) {
      return json({ error: 'Stage reconciliation is not enabled', code: 'rollout_disabled' }, 503);
    }
    if (collect) {
      const { data, error } = await client.rpc('collect_stage_badge_v1', { p_user_id: userId, p_achievement_id: input.achievementId });
      if (error || !data) return json({ error: 'This badge could not be collected. Refresh your board before trying again.', code: 'badge_collect_unavailable' }, 409);
      return json({ progress: data });
    }
    const { data, error } = await client.rpc('sync_stage_achievements_v1', { p_user_id: userId });
    if (error || !data) return json({ error: 'Stage progress could not be checked. Please try again later.', code: 'stage_sync_unavailable' }, 503);
    // The SQL RPC intentionally returns the canonical account and stage count.
    // Add a server timestamp required by the client response contract.
    return json({ ...data, syncedAt: new Date().toISOString() });
  } catch {
    return json({ error: 'Stage progress is temporarily unavailable', code: 'stage_sync_unavailable' }, 503);
  }
});
