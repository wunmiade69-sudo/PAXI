// PAXI - POST /functions/v1/admin-lucky-draw
// Request: { sessionToken, mode: 'list_events'|'upsert_event'|'list_bundles'|'upsert_bundles'|
//   'list_prize_options'|'upsert_prizes'|'settlement_preview'|'settle_draw', ... }
//
// mode 'upsert_event' body: { event: { id?, name, entryCostAmount,
//   entryCurrency, maxEntriesPerUser, startsAt, endsAt, status } }
// mode 'upsert_bundles' body: { bundles: [{ id?, quantity, priceAmount,
//   priceCurrency, isActive, sortOrder }] }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function safePositiveInt(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 1000 ? parsed : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { sessionToken, mode } = body;
  if (!sessionToken || !mode) {
    return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions;
  const canView = permissions?.lucky_draw?.view === true || permissions?.lucky_draw?.manage === true;
  const canEdit = permissions?.lucky_draw?.manage === true;
  // Settlement remains scoped to the existing Lucky Draw manage permission and
  // still requires the server preflight, an ended event, funded pools, and an
  // exact confirmation string. No client-side flag can bypass those checks.
  const canSettle = canEdit;

  const auditLog = async (action: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'lucky_draw',
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list_events') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('lucky_draw_events')
      .select('*, lucky_draw_prizes(*, reward_config(id, label, type, currency_type, amount, item_quantity, xp_amount, is_active), reward_pools(id, name, currency, total_allocated, total_distributed, is_active))')
      .order('starts_at', { ascending: false })
      .limit(100);
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ events: data ?? [], canSettle });
  }

  if (mode === 'upsert_event') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const e = body.event;
    if (!e || !e.name || e.entryCostAmount === undefined || !e.entryCurrency || !e.startsAt || !e.endsAt) {
      return jsonResponse({ error: 'name, entryCostAmount, entryCurrency, startsAt, endsAt are required', code: 'missing_fields' }, 400);
    }
    if (!['upcoming', 'active', 'cancelled'].includes(e.status ?? 'upcoming')) {
      return jsonResponse({ error: 'Completed draws can only be produced by the protected settlement action', code: 'invalid_event_status' }, 400);
    }
    if (!Number.isFinite(Number(e.entryCostAmount)) || Number(e.entryCostAmount) < 0) {
      return jsonResponse({ error: 'Entry cost must be a non-negative number', code: 'invalid_entry_cost' }, 400);
    }
    if (new Date(e.endsAt).getTime() <= new Date(e.startsAt).getTime()) {
      return jsonResponse({ error: 'Draw end time must be after start time', code: 'invalid_event_schedule' }, 400);
    }
    const row = {
      ...(e.id ? { id: e.id } : {}),
      name: e.name,
      entry_cost_amount: e.entryCostAmount,
      entry_currency: e.entryCurrency,
      max_entries_per_user: e.maxEntriesPerUser ?? null,
      starts_at: e.startsAt,
      ends_at: e.endsAt,
      status: e.status ?? 'upcoming',
    };
    const { data, error } = await supabaseAdmin.from('lucky_draw_events').upsert(row).select('*').single();
    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);
    await auditLog('lucky_draw_events.upsert', row);
    return jsonResponse({ event: data });
  }

  if (mode === 'list_bundles') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('lucky_draw_ticket_bundles')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ bundles: data ?? [] });
  }

  if (mode === 'upsert_bundles') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!Array.isArray(body.bundles) || body.bundles.length === 0) {
      return jsonResponse({ error: 'bundles array is required', code: 'missing_bundles' }, 400);
    }
    const rows = body.bundles.map((b: any) => ({
      ...(b.id ? { id: b.id } : {}),
      quantity: b.quantity,
      price_amount: b.priceAmount,
      price_currency: b.priceCurrency ?? 'usdt',
      is_active: b.isActive ?? true,
      sort_order: b.sortOrder ?? 0,
    }));
    const { data, error } = await supabaseAdmin.from('lucky_draw_ticket_bundles').upsert(rows).select('*');
    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);
    await auditLog('lucky_draw_ticket_bundles.upsert', rows);
    return jsonResponse({ bundles: data ?? [] });
  }

  if (mode === 'list_prize_options') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const [rewardsResult, poolsResult] = await Promise.all([
      supabaseAdmin
        .from('reward_config')
        .select('id, label, type, currency_type, amount, item_quantity, xp_amount, is_active')
        .eq('is_active', true)
        .order('label', { ascending: true })
        .limit(250),
      supabaseAdmin
        .from('reward_pools')
        .select('id, name, currency, total_allocated, total_distributed, is_active')
        .eq('is_active', true)
        .order('name', { ascending: true })
        .limit(250),
    ]);
    if (rewardsResult.error || poolsResult.error) {
      return jsonResponse({ error: rewardsResult.error?.message ?? poolsResult.error?.message ?? 'Could not load prize options', code: 'list_prize_options_failed' }, 400);
    }
    return jsonResponse({ rewardConfigs: rewardsResult.data ?? [], rewardPools: poolsResult.data ?? [], canSettle });
  }

  if (mode === 'upsert_prizes') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!validUuid(body.eventId) || !Array.isArray(body.prizes) || body.prizes.length === 0 || body.prizes.length > 50) {
      return jsonResponse({ error: 'A valid eventId and 1–50 prizes are required', code: 'invalid_prize_payload' }, 400);
    }

    const { data: event, error: eventError } = await supabaseAdmin
      .from('lucky_draw_events')
      .select('id, status, entry_currency, ends_at')
      .eq('id', body.eventId)
      .single();
    if (eventError || !event) return jsonResponse({ error: 'Lucky Draw event not found', code: 'event_not_found' }, 404);
    if (event.status === 'completed' || event.status === 'cancelled') {
      return jsonResponse({ error: 'Prizes cannot be changed after a draw is completed or cancelled', code: 'event_locked' }, 409);
    }

    const existingIds = body.prizes.map((prize: any) => prize?.id).filter(validUuid);
    if (existingIds.length > 0) {
      const { data: existing, error: existingError } = await supabaseAdmin
        .from('lucky_draw_prizes')
        .select('id, event_id')
        .in('id', existingIds);
      if (existingError || (existing ?? []).some((prize) => prize.event_id !== body.eventId) || (existing ?? []).length !== existingIds.length) {
        return jsonResponse({ error: 'One or more prize records do not belong to this draw', code: 'invalid_prize_reference' }, 400);
      }
    }

    const parsedPrizes = body.prizes.map((prize: any) => ({
      id: validUuid(prize?.id) ? prize.id : null,
      rank: safePositiveInt(prize?.rank),
      rewardConfigId: validUuid(prize?.rewardConfigId) ? prize.rewardConfigId : null,
      rewardPoolId: validUuid(prize?.rewardPoolId) ? prize.rewardPoolId : null,
      quantityAvailable: safePositiveInt(prize?.quantityAvailable),
      isActive: prize?.isActive !== false,
    }));
    if (parsedPrizes.some((prize) => !prize.rank || !prize.rewardConfigId || !prize.quantityAvailable)) {
      return jsonResponse({ error: 'Every prize requires a positive rank, active reward, and positive quantity', code: 'invalid_prize_values' }, 400);
    }
    if (new Set(parsedPrizes.map((prize) => prize.rank)).size !== parsedPrizes.length) {
      return jsonResponse({ error: 'Prize ranks must be unique within a draw', code: 'duplicate_prize_rank' }, 400);
    }

    const rewardIds = [...new Set(parsedPrizes.map((prize) => prize.rewardConfigId!))];
    const { data: rewards, error: rewardError } = await supabaseAdmin
      .from('reward_config')
      .select('id, type, currency_type, is_active')
      .in('id', rewardIds);
    if (rewardError || (rewards ?? []).length !== rewardIds.length) {
      return jsonResponse({ error: 'One or more selected reward configurations are unavailable', code: 'invalid_reward_config' }, 400);
    }
    const rewardById = new Map((rewards ?? []).map((reward) => [reward.id, reward]));

    const poolIds = [...new Set(parsedPrizes.map((prize) => prize.rewardPoolId).filter((poolId): poolId is string => Boolean(poolId)))];
    const { data: pools, error: poolError } = poolIds.length > 0
      ? await supabaseAdmin.from('reward_pools').select('id, currency, is_active').in('id', poolIds)
      : { data: [], error: null };
    if (poolError || (pools ?? []).length !== poolIds.length) {
      return jsonResponse({ error: 'One or more selected reward pools are unavailable', code: 'invalid_reward_pool' }, 400);
    }
    const poolById = new Map((pools ?? []).map((pool) => [pool.id, pool]));

    for (const prize of parsedPrizes) {
      const reward = rewardById.get(prize.rewardConfigId!);
      if (!reward?.is_active) return jsonResponse({ error: 'Selected reward is inactive', code: 'inactive_reward_config' }, 400);
      if (reward.type === 'currency') {
        const pool = prize.rewardPoolId ? poolById.get(prize.rewardPoolId) : null;
        if (!pool?.is_active || pool.currency !== reward.currency_type || reward.currency_type !== event.entry_currency) {
          return jsonResponse({ error: 'Currency prizes require an active pool with the same currency as the draw', code: 'invalid_currency_prize_pool' }, 400);
        }
      } else if (prize.rewardPoolId !== null) {
        return jsonResponse({ error: 'Only currency prizes may use a reward pool', code: 'unexpected_reward_pool' }, 400);
      }
    }

    const rows = parsedPrizes.map((prize) => ({
      ...(prize.id ? { id: prize.id } : {}),
      event_id: body.eventId,
      rank: prize.rank,
      reward_config_id: prize.rewardConfigId,
      reward_pool_id: prize.rewardPoolId,
      quantity_available: prize.quantityAvailable,
      is_active: prize.isActive,
    }));
    const { data, error } = await supabaseAdmin.from('lucky_draw_prizes').upsert(rows).select('*');
    if (error) return jsonResponse({ error: error.message, code: 'upsert_prizes_failed' }, 400);
    await auditLog('lucky_draw_prizes.upsert', { event_id: body.eventId, prize_count: rows.length });
    return jsonResponse({ prizes: data ?? [] });
  }

  if (mode === 'settlement_preview') {
    if (!canView || !validUuid(body.eventId)) return jsonResponse({ error: 'Permission denied or invalid event', code: 'invalid_preview_request' }, 403);
    const { data: event, error: eventError } = await supabaseAdmin
      .from('lucky_draw_events')
      .select('id, name, status, entry_currency, ends_at')
      .eq('id', body.eventId)
      .single();
    if (eventError || !event) return jsonResponse({ error: 'Lucky Draw event not found', code: 'event_not_found' }, 404);

    const [{ data: entryRows, error: entriesError }, { data: prizes, error: prizesError }] = await Promise.all([
      supabaseAdmin.from('lucky_draw_entries').select('entry_count').eq('event_id', body.eventId),
      supabaseAdmin
        .from('lucky_draw_prizes')
        .select('id, rank, quantity_available, is_active, reward_pool_id, reward_config(id, label, type, currency_type, amount, is_active), reward_pools(id, name, currency, total_allocated, total_distributed, is_active)')
        .eq('event_id', body.eventId)
        .eq('is_active', true)
        .order('rank', { ascending: true }),
    ]);
    if (entriesError || prizesError) return jsonResponse({ error: entriesError?.message ?? prizesError?.message ?? 'Could not prepare settlement preview', code: 'preview_failed' }, 400);

    const reasons: string[] = [];
    const totalEntries = (entryRows ?? []).reduce((sum, row) => sum + Number(row.entry_count || 0), 0);
    if (event.status !== 'active') reasons.push('The draw is not active.');
    if (new Date(event.ends_at).getTime() > Date.now()) reasons.push('The draw has not ended yet.');
    if (totalEntries <= 0) reasons.push('The draw has no confirmed entries.');
    if ((prizes ?? []).length === 0) reasons.push('No active prize tiers are configured.');

    const poolRequirements = new Map<string, { pool: any; required: number }>();
    for (const prize of prizes ?? []) {
      const reward: any = prize.reward_config;
      const pool: any = prize.reward_pools;
      if (!reward?.is_active) reasons.push(`Prize rank ${prize.rank} has an inactive reward.`);
      if (reward?.type === 'currency') {
        if (!pool?.is_active || !prize.reward_pool_id) reasons.push(`Prize rank ${prize.rank} has no active reward pool.`);
        else if (pool.currency !== reward.currency_type || reward.currency_type !== event.entry_currency) reasons.push(`Prize rank ${prize.rank} has a currency mismatch.`);
        else {
          const current = poolRequirements.get(pool.id) ?? { pool, required: 0 };
          current.required += Number(reward.amount || 0) * Number(prize.quantity_available || 0);
          poolRequirements.set(pool.id, current);
        }
      }
    }
    for (const { pool, required } of poolRequirements.values()) {
      const available = Number(pool.total_allocated || 0) - Number(pool.total_distributed || 0);
      if (available < required) reasons.push(`Pool ${pool.name} needs ${required} ${pool.currency} but has ${available} available.`);
    }

    const preview = {
      event,
      totalEntries,
      prizeCount: (prizes ?? []).length,
      winnerSlots: (prizes ?? []).reduce((sum, prize) => sum + Number(prize.quantity_available || 0), 0),
      poolRequirements: [...poolRequirements.values()].map(({ pool, required }) => ({
        poolId: pool.id,
        name: pool.name,
        currency: pool.currency,
        required,
        available: Number(pool.total_allocated || 0) - Number(pool.total_distributed || 0),
      })),
      ready: reasons.length === 0,
      reasons,
      canSettle,
      confirmationText: `SETTLE ${event.id}`,
    };
    await auditLog('lucky_draw.settlement_preview_read', { event_id: body.eventId, ready: preview.ready, reason_count: reasons.length });
    return jsonResponse({ preview });
  }

  if (mode === 'settle_draw') {
    if (!canSettle || !validUuid(body.eventId)) return jsonResponse({ error: 'A Lucky Draw settlement administrator permission is required', code: 'settlement_permission_denied' }, 403);
    const expectedConfirmation = `SETTLE ${body.eventId}`;
    if (body.confirmation !== expectedConfirmation) {
      return jsonResponse({ error: 'Exact settlement confirmation is required', code: 'invalid_settlement_confirmation' }, 400);
    }

    const idempotencyKey = crypto.randomUUID();
    const { data: winners, error } = await supabaseAdmin.rpc('select_lucky_draw_winners', {
      p_event_id: body.eventId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) return jsonResponse({ error: error.message, code: 'settlement_failed' }, 400);
    await auditLog('lucky_draw.settle', { event_id: body.eventId, idempotency_key: idempotencyKey, winner_count: Array.isArray(winners) ? winners.length : 0 });
    return jsonResponse({ winners: winners ?? [] });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
