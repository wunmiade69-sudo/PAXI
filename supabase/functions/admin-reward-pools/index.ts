// PAXI - POST /functions/v1/admin-reward-pools
// Request: { sessionToken, mode: 'list'|'create'|'top_up'|'list_ledger' }
// create body: { pool: { name, category, currency, totalAllocated } }
// top_up body: { poolId, amount }
// list_ledger body: { poolId, page?, pageSize?, filters?: { startDate?, endDate?, direction?, recipient? } }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';
import { validPoolAmount, validPoolDefinition } from '../_shared/rewardPoolInput.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function utcMidnightTimestamp(date: string): number | null {
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date
    ? timestamp
    : null;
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

  if (!body || typeof body !== 'object' || Array.isArray(body)) return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  const { sessionToken, mode } = body;
  if (!sessionToken || !mode) {
    return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions?.reward_pools ?? {};
  const auditLog = async (action: string, entityId: string | null, afterData: unknown) => {
    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action,
      entity_type: 'reward_pools',
      entity_id: entityId,
      after_data: afterData,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });
  };

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('reward_pools')
      .select('*')
      .order('category', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ pools: data ?? [] });
  }

  if (mode === 'list_ledger') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (typeof body.poolId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.poolId)) {
      return jsonResponse({ error: 'A valid poolId is required', code: 'invalid_pool_id' }, 400);
    }

    const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};
    const direction = filters.direction === 'credit' || filters.direction === 'debit' ? filters.direction : null;
    if (filters.direction !== undefined && direction === null) {
      return jsonResponse({ error: 'Direction must be credit or debit', code: 'invalid_direction' }, 400);
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const startDate = typeof filters.startDate === 'string' && filters.startDate ? filters.startDate : null;
    const endDate = typeof filters.endDate === 'string' && filters.endDate ? filters.endDate : null;
    if ((startDate && !datePattern.test(startDate)) || (endDate && !datePattern.test(endDate))) {
      return jsonResponse({ error: 'Dates must use YYYY-MM-DD', code: 'invalid_date' }, 400);
    }
    const startTimestamp = startDate ? utcMidnightTimestamp(startDate) : null;
    const endTimestamp = endDate ? utcMidnightTimestamp(endDate) : null;
    if ((startDate && startTimestamp === null) || (endDate && endTimestamp === null)) {
      return jsonResponse({ error: 'Dates must be valid calendar dates', code: 'invalid_date' }, 400);
    }
    if (startDate && endDate && startDate > endDate) {
      return jsonResponse({ error: 'End date must not precede start date', code: 'invalid_date_range' }, 400);
    }

    const recipientInput = typeof filters.recipient === 'string' ? filters.recipient.trim() : '';
    const recipient = recipientInput.startsWith('@') ? recipientInput.slice(1).trim() : recipientInput;
    if (recipient.length > 120) {
      return jsonResponse({ error: 'Recipient search must be 120 characters or fewer', code: 'invalid_recipient_filter' }, 400);
    }

    const page = Number.isInteger(body.page) && body.page >= 0 ? body.page : 0;
    const pageSize = Number.isInteger(body.pageSize) ? Math.min(Math.max(body.pageSize, 1), 500) : 250;
    const from = page * pageSize;

    const { data: pool, error: poolError } = await supabaseAdmin
      .from('reward_pools')
      .select('id, name, currency')
      .eq('id', body.poolId)
      .single();
    if (poolError || !pool) return jsonResponse({ error: 'Reward pool not found', code: 'not_found' }, 404);

    const endExclusive = endTimestamp === null ? null : new Date(endTimestamp + 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabaseAdmin.rpc('admin_list_reward_pool_ledger', {
      p_pool_id: body.poolId,
      p_direction: direction,
      p_date_from: startTimestamp === null ? null : new Date(startTimestamp).toISOString(),
      p_date_to: endExclusive,
      p_recipient_search: recipient || null,
      p_offset: from,
      p_limit: pageSize,
    });
    if (error) return jsonResponse({ error: error.message, code: 'ledger_list_failed' }, 400);

    const total = Number(data?.[0]?.total_count ?? 0);

    await auditLog('reward_pools.ledger_export_read', body.poolId, {
      page,
      page_size: pageSize,
      rows_returned: data?.length ?? 0,
      filter_summary: {
        date_from: startDate,
        date_to: endDate,
        direction,
        recipient_filter_applied: Boolean(recipient),
      },
    });
    return jsonResponse({ pool, transactions: data ?? [], total, page, pageSize });
  }

  if (mode === 'create') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const p = body.pool;
    if (!validPoolDefinition(p)) {
      return jsonResponse({ error: 'Provide a pool name, category, supported currency and finite non-negative allocation.', code: 'invalid_pool' }, 400);
    }
    const { data, error } = await supabaseAdmin
      .from('reward_pools')
      .insert({
        name: p.name.trim(),
        category: p.category,
        currency: p.currency,
        total_allocated: p.totalAllocated ?? 0,
        total_distributed: 0,
      })
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'create_failed' }, 400);
    await auditLog('reward_pools.create', data.id, data);
    return jsonResponse({ pool: data });
  }

  if (mode === 'top_up') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (typeof body.poolId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.poolId) || !validPoolAmount(body.amount, false)) {
      return jsonResponse({ error: 'A valid pool ID and finite positive amount are required.', code: 'invalid_top_up' }, 400);
    }
    const { data: pool, error: fetchError } = await supabaseAdmin
      .from('reward_pools')
      .select('total_allocated')
      .eq('id', body.poolId)
      .single();
    if (fetchError || !pool) return jsonResponse({ error: fetchError?.message ?? 'Pool not found', code: 'not_found' }, 404);
    const nextAllocation = Number(pool.total_allocated) + body.amount;
    if (!validPoolAmount(nextAllocation, true)) return jsonResponse({ error: 'Resulting allocation is outside the supported numeric range.', code: 'invalid_top_up' }, 400);

    const { data, error } = await supabaseAdmin
      .from('reward_pools')
      .update({ total_allocated: nextAllocation })
      .eq('id', body.poolId)
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'top_up_failed' }, 400);

    await supabaseAdmin.from('reward_pool_transactions').insert({
      pool_id: body.poolId,
      direction: 'credit',
      amount: body.amount,
      reference_type: 'admin_top_up',
    });

    await auditLog('reward_pools.top_up', body.poolId, { amount: body.amount });
    return jsonResponse({ pool: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
