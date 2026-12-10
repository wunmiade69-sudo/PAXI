// PAXI admin style: referrals are a fixed, server-authoritative program.
// This endpoint validates an administrator session and permits only a matching
// active referral-pool mapping for an existing Program v2 currency milestone.
// It cannot create milestones, edit reward configurations, fund pools, validate
// relationships, grant items/VIP/currency, or backfill historical users.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isSupportedCurrency(value: unknown): value is 'points' | 'tokens' | 'usdt' {
  return value === 'points' || value === 'tokens' || value === 'usdt';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: adminSession } = await validateAdminSession(supabaseAdmin, body.sessionToken);
  if (!adminSession) return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);

  const permissions = adminSession.admin_users?.admin_roles?.permissions?.referrals ?? {};
  const auditLog = async (action: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'referrals',
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (body.mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);

    const [milestones, pools, topReferrers] = await Promise.all([
      supabaseAdmin
        .from('referral_milestone_config')
        .select('*, reward_config:reward_config!referral_milestone_config_reward_config_id_fkey(label, currency_type, amount, type, item_id, item_quantity, items(name, code)), vip_tier:vip_tiers(id, code, name), reward_pool:reward_pools!referral_milestone_config_reward_pool_id_fkey(id, name, category, currency, total_allocated, total_distributed, is_active)')
        .eq('program_key', 'referral_v2')
        .order('milestone_count', { ascending: true }),
      supabaseAdmin
        .from('reward_pools')
        .select('id, name, category, currency, total_allocated, total_distributed, is_active')
        .eq('category', 'referral')
        .order('name', { ascending: true })
        .limit(100),
      supabaseAdmin
        .from('referral_relationships')
        .select('referrer_id')
        .eq('is_validated', true)
        .then((result) => {
          if (result.error || !result.data) return { data: [] as { referrer_id: string; count: number }[] };
          const counts = new Map<string, number>();
          for (const row of result.data) counts.set(row.referrer_id, (counts.get(row.referrer_id) ?? 0) + 1);
          return {
            data: [...counts.entries()]
              .map(([referrer_id, count]) => ({ referrer_id, count }))
              .sort((left, right) => right.count - left.count)
              .slice(0, 20),
          };
        }),
    ]);

    for (const result of [milestones, pools]) {
      if (result.error) return jsonResponse({ error: result.error.message, code: 'list_failed' }, 400);
    }

    return jsonResponse({
      milestones: milestones.data ?? [],
      pools: pools.data ?? [],
      topReferrers: topReferrers.data ?? [],
    });
  }

  if (body.mode === 'upsert_milestone') {
    if (!permissions.manage) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);

    const milestone = body.milestone as Record<string, unknown> | undefined;
    if (!milestone || typeof milestone.id !== 'string' || typeof milestone.rewardPoolId !== 'string') {
      return jsonResponse({ error: 'A configured milestone and reward pool are required.', code: 'missing_fields' }, 400);
    }

    const { data: configured, error: configurationError } = await supabaseAdmin
      .from('referral_milestone_config')
      .select('id, milestone_count, reward_config_id, program_key, reward_config:reward_config!referral_milestone_config_reward_config_id_fkey(type, currency_type)')
      .eq('id', milestone.id)
      .eq('program_key', 'referral_v2')
      .maybeSingle();

    if (configurationError) return jsonResponse({ error: configurationError.message, code: 'configuration_lookup_failed' }, 400);
    if (!configured || configured.reward_config?.type !== 'currency' || !isSupportedCurrency(configured.reward_config.currency_type)) {
      return jsonResponse({ error: 'Only configured Program v2 currency milestones may receive a pool mapping.', code: 'immutable_milestone' }, 400);
    }

    const { data: pool, error: poolError } = await supabaseAdmin
      .from('reward_pools')
      .select('id, name, category, currency, total_allocated, total_distributed, is_active')
      .eq('id', milestone.rewardPoolId)
      .eq('category', 'referral')
      .eq('currency', configured.reward_config.currency_type)
      .eq('is_active', true)
      .maybeSingle();

    if (poolError) return jsonResponse({ error: poolError.message, code: 'pool_lookup_failed' }, 400);
    if (!pool) {
      return jsonResponse({ error: `Select an active referral pool funded in ${configured.reward_config.currency_type.toUpperCase()}.`, code: 'invalid_reward_pool' }, 400);
    }

    const { data, error } = await supabaseAdmin
      .from('referral_milestone_config')
      .update({ reward_pool_id: pool.id })
      .eq('id', configured.id)
      .select('id, milestone_count, program_key, reward_pool_id')
      .single();

    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);
    await auditLog('referral_v2_milestone.pool_mapped', {
      milestoneCount: data.milestone_count,
      programKey: data.program_key,
      rewardPoolId: data.reward_pool_id,
      poolName: pool.name,
      poolCurrency: pool.currency,
    });
    return jsonResponse({ milestone: data });
  }

  if (body.mode === 'upsert_commission') {
    return jsonResponse({ error: 'Referral commissions are retired in Program v2 and cannot be edited.', code: 'commission_retired' }, 403);
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
