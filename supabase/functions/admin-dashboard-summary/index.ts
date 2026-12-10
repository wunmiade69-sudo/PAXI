import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function countRows(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  table: string,
  apply?: (query: any) => any,
): Promise<number> {
  // Count rows without assuming every table has a standalone `id` column.
  // `guild_members`, for example, has the composite primary key
  // `(guild_id, user_id)`. The head-only query preserves the same exact
  // count behavior while remaining valid for that canonical table shape.
  let query = supabaseAdmin.from(table).select('*', { count: 'exact', head: true });
  if (apply) query = apply(query);
  const { count, error } = await query;
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  let body: { sessionToken?: string };
  try {
    body = (await req.json()) as { sessionToken?: string };
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  if (!body.sessionToken) {
    return jsonResponse({ error: 'Missing admin session token', code: 'missing_session' }, 401);
  }

  const supabaseAdmin = createSupabaseAdminClient();
  const { data: session, error: sessionError } = await validateAdminSession(supabaseAdmin, body.sessionToken);

  if (sessionError || !session) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = session.admin_users?.admin_roles?.permissions ?? {};
  if (permissions.dashboard?.view !== true) {
    return jsonResponse({ error: 'Dashboard permission is required', code: 'permission_denied' }, 403);
  }

  try {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const [totalUsers, activeUsers, dailyActiveUsers, vipUsers, totalWallets, totalGuilds, totalGuildMembers, activeGuildWars, pendingBroadcasts, auditEvents] = await Promise.all([
      countRows(supabaseAdmin, 'users'),
      countRows(supabaseAdmin, 'users', (query) => query.eq('is_banned', false)),
      countRows(supabaseAdmin, 'users', (query) => query.gte('last_login_at', dayAgo)),
      countRows(supabaseAdmin, 'vip_memberships', (query) => query.eq('is_active', true).gt('expires_at', now.toISOString())),
      countRows(supabaseAdmin, 'wallets'),
      countRows(supabaseAdmin, 'guilds', (query) => query.neq('status', 'closed')),
      countRows(supabaseAdmin, 'guild_members'),
      countRows(supabaseAdmin, 'guild_wars', (query) => query.eq('status', 'active')),
      countRows(supabaseAdmin, 'admin_broadcasts', (query) => query.in('status', ['draft', 'scheduled', 'pending'])),
      countRows(supabaseAdmin, 'audit_logs'),
    ]);

    return jsonResponse({
      summary: {
        totalUsers,
        activeUsers,
        dailyActiveUsers,
        vipUsers,
        totalWallets,
        totalGuilds,
        totalGuildMembers,
        activeGuildWars,
        pendingBroadcasts,
        auditEvents,
        generatedAt: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to build admin dashboard summary', error);
    return jsonResponse({ error: 'Live dashboard data is temporarily unavailable', code: 'summary_failed' }, 500);
  }
});
