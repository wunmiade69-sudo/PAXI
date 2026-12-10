import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const audit = async (db: ReturnType<typeof createSupabaseAdminClient>, actor: string, action: string, entity: string, id: string | null, after: unknown, req: Request) => {
  const { error } = await db.from('audit_logs').insert({
    actor_type: 'admin', actor_id: actor, action, entity_type: entity, entity_id: id,
    after_data: after,
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });
  if (error) console.error('Admin operations audit write failed', action);
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  let body: Record<string, unknown>;
  try { const parsed = await req.json(); if (!record(parsed)) throw new Error(); body = parsed; }
  catch { return response({ error: 'Invalid request body', code: 'invalid_body' }, 400); }

  const db = createSupabaseAdminClient();
  const { data: session } = await validateAdminSession(db, body.sessionToken);
  if (!session) return response({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  const adminId = session.admin_user_id;
  const perms = session.admin_users.admin_roles.permissions ?? {};
  const allowed = (section: string, action: string) => perms[section]?.[action] === true;
  const mode = body.mode;

  if (mode === 'overview') {
    if (!allowed('service_controls', 'view') && !allowed('economy_reports', 'view')) return response({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const result: Record<string, unknown> = {};
    if (allowed('service_controls', 'view')) {
      const { data, error } = await db.from('feature_flags').select('id,key,name,description,is_enabled,is_public,rollout_percentage,updated_at').order('name');
      if (error) return response({ error: 'Could not load service controls', code: 'service_load_failed' }, 500);
      result.flags = data ?? [];
      const { data: approvals, error: approvalError } = await db.from('admin_action_approvals')
        .select('id,action_type,payload,reason,status,requested_by,reviewed_by,reviewed_at,created_at')
        .in('status', ['pending','executed','rejected','failed']).order('created_at', { ascending: false }).limit(50);
      if (approvalError) return response({ error: 'Could not load approval queue', code: 'approval_load_failed' }, 500);
      result.approvals = approvals ?? [];
    }
    if (allowed('economy_reports', 'view')) {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const [wallet, pools, points, balances] = await Promise.all([
        db.from('wallet_transactions').select('currency,direction,amount,status,created_at').gte('created_at', since).limit(10000),
        db.from('reward_pool_transactions').select('direction,amount,created_at').gte('created_at', since).limit(10000),
        db.from('airdrop_points_ledger').select('points,source_type,created_at').gte('created_at', since).limit(10000),
        db.from('wallets').select('balance_points,balance_tokens,balance_usdt'),
      ]);
      if (wallet.error || pools.error || points.error || balances.error) return response({ error: 'Economy report query failed', code: 'economy_report_failed' }, 500);
      const sumBy = (rows: any[], key: string, value: string) => rows.reduce((acc: Record<string, number>, row) => {
        const k = String(row[key] ?? 'unknown'); acc[k] = (acc[k] ?? 0) + Number(row[value] ?? 0); return acc;
      }, {});
      const tx = wallet.data ?? [];
      result.economy = {
        period: '30d',
        walletTransactions: { count: tx.length, byCurrency: sumBy(tx, 'currency', 'amount'), byDirection: sumBy(tx, 'direction', 'amount') },
        rewardPoolTransactions: { count: (pools.data ?? []).length, byDirection: sumBy(pools.data ?? [], 'direction', 'amount') },
        pointsIssued: (points.data ?? []).reduce((n: number, row: any) => n + Number(row.points ?? 0), 0),
        pointsBySource: sumBy(points.data ?? [], 'source_type', 'points'),
        walletBalances: (balances.data ?? []).reduce((a: any, row: any) => ({
          points: a.points + Number(row.balance_points ?? 0),
          tokens: a.tokens + Number(row.balance_tokens ?? 0),
          usdt: a.usdt + Number(row.balance_usdt ?? 0),
        }), { points: 0, tokens: 0, usdt: 0 }),
        note: 'Ledger totals are operational aggregates, not audited revenue or profit. Wallet transaction rows are capped at 10,000 per report.',
      };
    }
    return response(result);
  }

  if (mode === 'request_flag_change') {
    if (!allowed('service_controls', 'request_change') || !allowed('admin_approvals', 'request')) return response({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!uuid(body.flagId) || typeof body.isEnabled !== 'boolean' || typeof body.reason !== 'string' || body.reason.trim().length < 8 || body.reason.trim().length > 1000)
      return response({ error: 'A valid flag, state and reason (8–1000 characters) are required', code: 'invalid_request' }, 400);
    const { data: flag, error: flagError } = await db.from('feature_flags').select('id,key,name,is_enabled').eq('id', body.flagId).maybeSingle();
    if (flagError || !flag) return response({ error: 'Feature flag not found', code: 'flag_not_found' }, 404);
    if (flag.is_enabled === body.isEnabled) return response({ error: 'Service already has the requested state', code: 'no_change' }, 409);
    const { data, error } = await db.from('admin_action_approvals').insert({
      action_type: 'set_feature_flag',
      payload: { flagId: flag.id, key: flag.key, isEnabled: body.isEnabled },
      reason: body.reason.trim(), requested_by: adminId,
    }).select('id,status,created_at').single();
    if (error || !data) return response({ error: 'Could not create approval request', code: 'request_failed' }, 500);
    await audit(db, adminId, 'admin.approval.requested', 'admin_action_approvals', data.id, { flag: flag.key, isEnabled: body.isEnabled, reason: body.reason.trim() }, req);
    return response({ approval: data }, 201);
  }

  if (mode === 'review') {
    if (!allowed('service_controls', 'approve_change') || !allowed('admin_approvals', 'approve')) return response({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!uuid(body.approvalId) || !['approve','reject'].includes(String(body.decision)) || typeof body.reason !== 'string' || body.reason.trim().length < 4 || body.reason.trim().length > 1000)
      return response({ error: 'Valid approval ID, decision and review reason are required', code: 'invalid_review' }, 400);
    const { data: item, error: itemError } = await db.from('admin_action_approvals').select('id,status,requested_by,action_type').eq('id', body.approvalId).maybeSingle();
    if (itemError || !item) return response({ error: 'Approval not found', code: 'approval_not_found' }, 404);
    if (item.status !== 'pending') return response({ error: 'This request is no longer pending', code: 'approval_not_pending' }, 409);
    if (item.requested_by === adminId) return response({ error: 'A different administrator must review this request', code: 'separation_of_duties_violation' }, 403);
    if (body.decision === 'reject') {
      const { data, error } = await db.from('admin_action_approvals').update({ status: 'rejected', reviewed_by: adminId, reviewed_at: new Date().toISOString(), execution_error: String(body.reason).trim(), updated_at: new Date().toISOString() }).eq('id', item.id).eq('status','pending').select('id,status').maybeSingle();
      if (error || !data) return response({ error: 'Request changed before rejection; refresh the queue', code: 'review_conflict' }, 409);
      await audit(db, adminId, 'admin.approval.rejected', 'admin_action_approvals', item.id, { reason: String(body.reason).trim() }, req);
      return response({ approval: data });
    }
    const { data, error } = await db.rpc('admin_execute_feature_flag_approval', {
      p_approval_id: item.id, p_approver_admin_user_id: adminId,
      p_ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      p_user_agent: req.headers.get('user-agent') ?? null,
    });
    if (error) return response({ error: error.message.includes('separation_of_duties') ? 'A different administrator must review this request' : 'Approval could not be executed; refresh and inspect the request', code: 'execution_failed' }, 409);
    await audit(db, adminId, 'admin.approval.review_note', 'admin_action_approvals', item.id, { decision: 'approve', reason: String(body.reason).trim() }, req);
    return response({ result: data });
  }
  return response({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
