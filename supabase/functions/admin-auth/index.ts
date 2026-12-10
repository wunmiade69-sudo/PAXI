import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { validateTelegramInitData } from '../_shared/telegramValidation.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

const DEFAULT_MAX_AGE_SECONDS = 86400; // 24 hours

interface AdminAuthRequestBody {
  initData?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN is not configured');
    return jsonResponse({ error: 'Server misconfigured', code: 'server_misconfigured' }, 500);
  }

  const configuredMaxAge = Number.parseInt(
    Deno.env.get('TELEGRAM_INITDATA_MAX_AGE_SECONDS') ?? '',
    10,
  );
  const maxAgeSeconds = Number.isFinite(configuredMaxAge) && configuredMaxAge > 0
    ? configuredMaxAge
    : DEFAULT_MAX_AGE_SECONDS;

  let body: AdminAuthRequestBody;
  try {
    body = (await req.json()) as AdminAuthRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  if (!body.initData) {
    return jsonResponse({ error: 'initData is required', code: 'missing_init_data' }, 400);
  }

  const validation = await validateTelegramInitData(body.initData, botToken, maxAgeSeconds);
  if (!validation.valid || !validation.user) {
    return jsonResponse(
      { error: 'Invalid Telegram authentication data', code: validation.reason ?? 'invalid' },
      401,
    );
  }

  const telegramUser = validation.user;
  const supabaseAdmin = createSupabaseAdminClient();

  // admin_users.user_id references users.id (an internal UUID), not the
  // Telegram numeric id, so we have to resolve that first.
  const { data: userRow, error: userLookupError } = await supabaseAdmin
    .from('users')
    .select('id')
    .eq('telegram_id', telegramUser.id)
    .single();

  if (userLookupError || !userRow) {
    console.warn(`Unknown user ${telegramUser.id} attempted admin login`);
    return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 403);
  }

  // Check if the user is an admin
  const { data: adminUser, error: adminUserError } = await supabaseAdmin
    .from('admin_users')
    .select('id, user_id, role_id, is_active, admin_roles(name, permissions)')
    .eq('user_id', userRow.id)
    .eq('is_active', true)
    .single();

  if (adminUserError || !adminUser) {
    console.warn(`Non-admin user ${telegramUser.id} attempted admin login`);
    return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 403);
  }

  // Update last_login_at for the admin user
  const { error: updateError } = await supabaseAdmin
    .from('admin_users')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', adminUser.id);

  if (updateError) {
    console.error('Failed to update admin last_login_at');
  }

  // Create a one-hour bearer session; never include its value in diagnostics.
  const sessionToken = crypto.randomUUID(); // Generate a unique session token
  const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString(); // 1 hour expiration

  const { data: session, error: sessionError } = await supabaseAdmin
    .from('admin_sessions')
    .insert({
      admin_user_id: adminUser.id,
      session_token: sessionToken,
      expires_at: expiresAt,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    })
    .select('id')
    .single();

  if (sessionError || !session) {
    console.error('Failed to create admin session');
    return jsonResponse({ error: 'Failed to create admin session', code: 'session_creation_failed' }, 500);
  }

  // Deactivation or role changes may have happened during Telegram login.
  // Re-read current authorization after insertion, not just before issuance.
  const { data: currentSession } = await validateAdminSession(supabaseAdmin, sessionToken);
  if (!currentSession) {
    try {
      const { error: cleanupError } = await supabaseAdmin.from('admin_sessions').delete().eq('id', session.id);
      if (cleanupError) console.error('Failed to revoke rejected admin session');
    } catch {
      console.error('Failed to revoke rejected admin session');
    }
    return jsonResponse({ error: 'Admin access is no longer available', code: 'invalid_session' }, 401);
  }

  // Log admin login action
  const { error: auditError } = await supabaseAdmin.from('audit_logs').insert({
    actor_type: 'admin',
    actor_id: adminUser.id,
    action: 'admin.login',
    entity_type: 'admin_users',
    entity_id: adminUser.id,
    ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    user_agent: req.headers.get('user-agent') ?? null,
  });
  if (auditError) {
    console.error('Failed to write admin login audit log');
  }

  return jsonResponse({
    isAdmin: true,
    adminUserId: adminUser.id,
    role: adminUser.admin_roles.name,
    permissions: currentSession.admin_users.admin_roles.permissions,
    sessionToken: sessionToken,
    sessionId: session.id,
    expiresAt: expiresAt,
  });
});
