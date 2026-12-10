// PAXI - POST /functions/v1/admin-users
// Request modes: list, ban, unban, grant_catalog, grant_wallet_reward.
// Currency rewards are issued through the funded reward-pool ledger only.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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

  const allPermissions = adminSession.admin_users.admin_roles.permissions ?? {};
  const permissions = allPermissions.users ?? {};
  const rewardPoolPermissions = allPermissions.reward_pools ?? {};

  const auditLog = async (action: string, entityId: string, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'users',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    let query = supabaseAdmin
      .from('users')
      .select('id, telegram_id, telegram_username, first_name, last_name, is_banned, banned_reason, banned_at, last_login_at, created_at')
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(100, Number.isInteger(Number(body.limit)) ? Number(body.limit) : 50)));

    if (body.search) {
      const term = String(body.search).trim();
      if (!term || term.length > 120 || !/^[\p{L}\p{N}_@. -]+$/u.test(term)) {
        return jsonResponse({ error: 'Search using a Telegram ID, PAXI account ID, username, or name.', code: 'invalid_search' }, 400);
      }
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(term)) {
        query = query.eq('id', term);
      } else if (/^\d+$/.test(term)) {
        query = query.eq('telegram_id', term);
      } else {
        const usernameTerm = term.replace(/^@/, '');
        query = query.or(`telegram_username.ilike.%${usernameTerm}%,first_name.ilike.%${usernameTerm}%,last_name.ilike.%${usernameTerm}%`);
      }
    }

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    const users = data ?? [];
    const userIds = users.map((user: any) => user.id).filter((id: unknown): id is string => typeof id === 'string');
    const walletMap = new Map<string, any>();
    if (userIds.length) {
      const { data: wallets, error: walletsError } = await supabaseAdmin
        .from('wallets')
        .select('user_id, balance_points, balance_tokens, balance_usdt')
        .in('user_id', userIds);
      if (walletsError) return jsonResponse({ error: 'Account balances could not be loaded.', code: 'wallet_read_failed' }, 500);
      for (const wallet of wallets ?? []) walletMap.set(wallet.user_id, wallet);
    }
    return jsonResponse({ users: users.map((user: any) => ({ ...user, wallet: walletMap.get(user.id) ?? null })) });
  }


  if (mode === 'grant_catalog') {
    if (permissions.view !== true || rewardPoolPermissions.edit !== true) {
      return jsonResponse({ error: 'Both users.view and reward_pools.edit permissions are required.', code: 'permission_denied' }, 403);
    }
    const { data, error } = await supabaseAdmin
      .from('reward_pools')
      .select('id, name, category, currency, total_allocated, total_distributed, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true });
    if (error) return jsonResponse({ error: 'Reward sources could not be loaded.', code: 'grant_catalog_failed' }, 500);
    const pools = (data ?? []).map((pool: any) => ({
      ...pool,
      available_amount: Math.max(0, Number(pool.total_allocated) - Number(pool.total_distributed)),
    })).filter((pool: any) => pool.available_amount > 0);
    return jsonResponse({ pools });
  }

  if (mode === 'grant_wallet_reward') {
    if (permissions.view !== true || rewardPoolPermissions.edit !== true) {
      return jsonResponse({ error: 'Both users.view and reward_pools.edit permissions are required.', code: 'permission_denied' }, 403);
    }
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const userId = typeof body.userId === 'string' ? body.userId : '';
    const poolId = typeof body.poolId === 'string' ? body.poolId : '';
    const currency = body.currency;
    const amountText = typeof body.amount === 'string' ? body.amount.trim() : String(body.amount ?? '');
    const amountMatch = /^(?:0|[1-9]\d*)(?:\.(\d+))?$/.exec(amountText);
    const amount = amountMatch ? Number(amountText) : Number.NaN;
    const meaningfulDecimalPlaces = (amountMatch?.[1] ?? '').replace(/0+$/, '').length;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';
    if (!UUID.test(userId) || !UUID.test(poolId) || !UUID.test(idempotencyKey)) {
      return jsonResponse({ error: 'A valid PAXI account, reward pool, and request ID are required.', code: 'invalid_grant_input' }, 400);
    }
    if (!['points', 'tokens', 'usdt'].includes(String(currency)) || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return jsonResponse({ error: 'Choose a supported reward asset and a positive amount within the allowed range.', code: 'invalid_grant_amount' }, 400);
    }
    if (reason.length < 3 || reason.length > 120) {
      return jsonResponse({ error: 'Enter an allocation reason between 3 and 120 characters.', code: 'invalid_grant_reason' }, 400);
    }
    if (currency === 'points' && meaningfulDecimalPlaces > 0) {
      return jsonResponse({ error: 'PTS allocations must be whole numbers.', code: 'invalid_grant_precision' }, 400);
    }
    if (currency === 'usdt' && meaningfulDecimalPlaces > 2) {
      return jsonResponse({ error: 'USDT supports a maximum of two decimal places.', code: 'invalid_grant_precision' }, 400);
    }
    if (currency === 'tokens' && meaningfulDecimalPlaces > 8) {
      return jsonResponse({ error: 'PAXI reward tokens support a maximum of eight decimal places.', code: 'invalid_grant_precision' }, 400);
    }

    const { data, error } = await supabaseAdmin.rpc('admin_grant_user_wallet_reward', {
      p_admin_user_id: adminSession.admin_user_id,
      p_user_id: userId,
      p_currency: currency,
      p_amount: amount,
      p_reward_pool_id: poolId,
      p_reason: reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error || !data) {
      const message = error?.message ?? 'The reward ledger did not confirm the allocation.';
      const status = /not found/i.test(message) ? 404 : /not authorized|permission/i.test(message) ? 403 : 400;
      return jsonResponse({ error: message, code: 'wallet_reward_grant_failed' }, status);
    }
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'users.wallet_reward_grant',
      entity_type: 'wallets',
      entity_id: data.rewardClaimId ?? null,
      after_data: {
        recipient_user_id: userId,
        reward_pool_id: poolId,
        reward_claim_id: data.rewardClaimId ?? null,
        currency,
        amount,
        reason,
        replayed: data.replayed === true,
      },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
    return jsonResponse({ grant: data });
  }

  if (mode === 'ban' || mode === 'unban') {
    if (!permissions.ban) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.userId) return jsonResponse({ error: 'userId is required', code: 'missing_fields' }, 400);

    const update = mode === 'ban'
      ? { is_banned: true, banned_reason: body.reason ?? 'Banned by admin', banned_at: new Date().toISOString() }
      : { is_banned: false, banned_reason: null, banned_at: null };

    const { error } = await supabaseAdmin.from('users').update(update).eq('id', body.userId);
    if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);

    await auditLog(`users.${mode}`, body.userId, update);
    return jsonResponse({ success: true });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
