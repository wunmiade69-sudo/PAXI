// PAXI - POST /functions/v1/admin-airdrop
// Request: { sessionToken, mode: 'summary'|'finalize', seasonId? }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isConfirmedNumber(value: unknown): boolean {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
    Number.isFinite(Number(value)) && Number(value) >= 0;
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.settings ?? {};

  if (mode === 'summary') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);

    const { data: season, error: seasonError } = await supabaseAdmin
      .from('seasons')
      .select('id, name, status, starts_at, ends_at, airdrop_finalized_at')
      .order('starts_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (seasonError) return jsonResponse({ error: 'Could not load airdrop season', code: 'summary_failed' }, 500);

    let totalPoints = 0;
    let userCount = 0;
    let topEarners: Array<{ user_id: string; points: number }> = [];

    if (season) {
      const totals = new Map<string, number>();
      // PostgREST caps individual reads. Never present the first page as the
      // whole season; require a complete, stable-count read or report failure.
      let offset = 0;
      let expectedCount: number | null = null;
      do {
        const { data: ledger, error: ledgerError, count } = await supabaseAdmin
          .from('airdrop_points_ledger')
          .select('user_id, points', { count: 'exact' })
          .eq('season_id', season.id)
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (ledgerError || !ledger || count === null || !Number.isSafeInteger(count) ||
            (expectedCount !== null && expectedCount !== count) ||
            (ledger.length === 0 && offset < count)) {
          return jsonResponse({ error: 'Could not load complete airdrop totals. Retry after season activity settles.', code: 'summary_failed' }, 500);
        }
        expectedCount = count;
        for (const row of ledger) {
          const points = Number(row.points);
          if (!Number.isFinite(points) || typeof row.user_id !== 'string') {
            return jsonResponse({ error: 'Airdrop ledger contains invalid totals', code: 'summary_failed' }, 500);
          }
          totals.set(row.user_id, (totals.get(row.user_id) ?? 0) + points);
        }
        offset += ledger.length;
      } while (offset < expectedCount);
      if (offset !== expectedCount) {
        return jsonResponse({ error: 'Airdrop ledger changed during loading. Please retry.', code: 'summary_failed' }, 500);
      }
      totalPoints = [...totals.values()].reduce((a, b) => a + b, 0);
      userCount = totals.size;
      topEarners = [...totals.entries()]
        .map(([user_id, points]) => ({ user_id, points }))
        .sort((a, b) => b.points - a.points)
        .slice(0, 20);
    }

    const { data: conversionConfig, error: conversionError } = await supabaseAdmin
      .from('points_conversion_config')
      .select('is_unlocked, rate_points_per_paxi')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (conversionError) return jsonResponse({ error: 'Could not load swap status', code: 'summary_failed' }, 500);

    return jsonResponse({ season, totalPoints, userCount, topEarners, conversionConfig });
  }

  if (mode === 'finalize') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.seasonId) return jsonResponse({ error: 'seasonId is required', code: 'missing_fields' }, 400);

    const { data, error } = await supabaseAdmin
      .rpc('finalize_season_airdrop', { p_season_id: body.seasonId, p_admin_user_id: adminSession.admin_user_id })
      .single();

    if (error) {
      console.error('finalize_season_airdrop failed', error);
      return jsonResponse({ error: error.message, code: 'finalize_failed' }, 400);
    }
    if (!data || !isConfirmedNumber(data.users_credited) || !Number.isSafeInteger(Number(data.users_credited)) ||
        !isConfirmedNumber(data.total_points_credited)) {
      return jsonResponse({ error: 'Finalization returned no confirmed credit result. Verify season status before retrying.', code: 'invalid_finalize_result' }, 500);
    }

    return jsonResponse({ result: data });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
