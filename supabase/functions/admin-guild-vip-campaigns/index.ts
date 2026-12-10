// Graphite-console campaign controller. It only configures a server-settled pool
// for active VIP contributors; all eligibility, pool debits, and wallet credits
// remain in the scheduled service-role SQL procedure.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= max ? normalized : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400); }

  const sessionToken = typeof body.sessionToken === 'string' ? body.sessionToken : '';
  const mode = typeof body.mode === 'string' ? body.mode : '';
  if (!sessionToken || !mode) return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);

  const { data: session, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);
  if (sessionError || !session) return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);

  const permissions = session.admin_users?.admin_roles?.permissions?.reward_pools ?? {};
  const canView = permissions.view === true;
  const canEdit = permissions.edit === true;
  const audit = async (action: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin', actor_id: session.admin_user_id, action, entity_type: 'guild_vip_campaign', entity_id: entityId, after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const [campaignsResult, warsResult, poolsResult] = await Promise.all([
      supabaseAdmin.from('guild_vip_campaigns').select('id, guild_war_id, reward_pool_id, name, description, status, settled_at, created_at, guild_war:guild_war_id(id, season_id, week_start, week_end, status, settled_at), reward_pool:reward_pool_id(id, name, category, currency, total_allocated, total_distributed, is_active)').order('created_at', { ascending: false }),
      supabaseAdmin.from('guild_wars').select('id, season_id, week_start, week_end, status, settled_at, seasons(name)').in('status', ['scheduled', 'active']).order('week_start', { ascending: false }),
      supabaseAdmin.from('reward_pools').select('id, name, category, currency, season_id, total_allocated, total_distributed, is_active').eq('is_active', true).order('name'),
    ]);
    const error = campaignsResult.error || warsResult.error || poolsResult.error;
    if (error) return jsonResponse({ error: error.message, code: 'catalogue_load_failed' }, 400);
    return jsonResponse({ campaigns: campaignsResult.data ?? [], wars: warsResult.data ?? [], pools: poolsResult.data ?? [] });
  }

  if (mode === 'upsert') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const campaign = body.campaign as Record<string, unknown> | undefined;
    if (!campaign) return jsonResponse({ error: 'campaign is required', code: 'missing_fields' }, 400);
    const id = typeof campaign.id === 'string' && campaign.id ? campaign.id : null;
    const guildWarId = typeof campaign.guildWarId === 'string' ? campaign.guildWarId : '';
    const rewardPoolId = typeof campaign.rewardPoolId === 'string' ? campaign.rewardPoolId : '';
    const name = text(campaign.name, 96);
    const description = typeof campaign.description === 'string' ? campaign.description.trim().slice(0, 500) : null;
    const isActive = typeof campaign.isActive === 'boolean' ? campaign.isActive : false;
    if (!guildWarId || !rewardPoolId || !name) return jsonResponse({ error: 'Guild War, funded reward pool, and campaign name are required.', code: 'missing_fields' }, 400);

    const [{ data: war, error: warError }, { data: pool, error: poolError }] = await Promise.all([
      supabaseAdmin.from('guild_wars').select('id, season_id, status').eq('id', guildWarId).single(),
      supabaseAdmin.from('reward_pools').select('id, category, season_id, total_allocated, total_distributed, is_active').eq('id', rewardPoolId).single(),
    ]);
    if (warError || !war || !['scheduled', 'active'].includes(war.status)) return jsonResponse({ error: 'Select a scheduled or active Guild War that has not settled.', code: 'invalid_guild_war' }, 400);
    if (poolError || !pool || !pool.is_active || Number(pool.total_allocated) <= Number(pool.total_distributed)) return jsonResponse({ error: 'Select an active reward pool with remaining allocation.', code: 'invalid_reward_pool' }, 400);
    if (pool.category !== 'guild_vip_campaign') return jsonResponse({ error: 'Choose a dedicated pool with category guild_vip_campaign so no other reward programme shares this budget.', code: 'invalid_reward_pool_category' }, 400);
    if (pool.season_id && pool.season_id !== war.season_id) return jsonResponse({ error: 'The reward pool belongs to a different season.', code: 'reward_pool_season_mismatch' }, 400);

    const record = { guild_war_id: guildWarId, reward_pool_id: rewardPoolId, name, description: description || null, status: isActive ? 'active' : 'draft', created_by: session.admin_user_id };
    const query = id
      ? supabaseAdmin.from('guild_vip_campaigns').update(record).eq('id', id).in('status', ['draft', 'active'])
      : supabaseAdmin.from('guild_vip_campaigns').insert(record);
    const { data, error } = await query.select('id, guild_war_id, reward_pool_id, name, description, status, settled_at, created_at').single();
    if (error) return jsonResponse({ error: error.message, code: id ? 'update_failed' : 'create_failed' }, 400);
    await audit(id ? 'guild_vip_campaign.update' : 'guild_vip_campaign.create', data.id, data);
    return jsonResponse({ campaign: data });
  }

  if (mode === 'set_active') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const campaignId = typeof body.campaignId === 'string' ? body.campaignId : '';
    const isActive = body.isActive;
    if (!campaignId || typeof isActive !== 'boolean') return jsonResponse({ error: 'campaignId and isActive are required', code: 'missing_fields' }, 400);
    const { data: campaign, error: campaignError } = await supabaseAdmin.from('guild_vip_campaigns')
      .select('id, guild_war_id, reward_pool_id, status, guild_war:guild_war_id(status), reward_pool:reward_pool_id(category, is_active, total_allocated, total_distributed)')
      .eq('id', campaignId).in('status', ['draft', 'active']).single();
    if (campaignError || !campaign) return jsonResponse({ error: 'Campaign is unavailable for activation changes.', code: 'campaign_unavailable' }, 400);
    if (isActive) {
      const war = Array.isArray(campaign.guild_war) ? campaign.guild_war[0] : campaign.guild_war;
      const pool = Array.isArray(campaign.reward_pool) ? campaign.reward_pool[0] : campaign.reward_pool;
      if (!war || !['scheduled', 'active'].includes(war.status) || !pool || !pool.is_active || pool.category !== 'guild_vip_campaign' || Number(pool.total_allocated) <= Number(pool.total_distributed)) {
        return jsonResponse({ error: 'The Guild War or dedicated funded pool is no longer eligible for activation.', code: 'campaign_not_eligible' }, 400);
      }
    }
    const { data, error } = await supabaseAdmin.from('guild_vip_campaigns')
      .update({ status: isActive ? 'active' : 'draft' }).eq('id', campaignId).in('status', ['draft', 'active'])
      .select('id, name, status').single();
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
    await audit('guild_vip_campaign.set_active', campaignId, { isActive });
    return jsonResponse({ campaign: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
