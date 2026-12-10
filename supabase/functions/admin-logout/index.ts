import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { logoutAdminSession } from '../_shared/adminSessionLifecycle.ts';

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

  const supabaseAdmin = createSupabaseAdminClient();

  let body: { sessionToken?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const sessionToken = body?.sessionToken;

  if (typeof sessionToken !== 'string' || !sessionToken.trim() || sessionToken.length > 512) {
    return jsonResponse({ error: 'Missing sessionToken', code: 'missing_params' }, 400);
  }

  const result = await logoutAdminSession(supabaseAdmin, sessionToken, {
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    userAgent: req.headers.get('user-agent') ?? null,
  });
  if (!result.success) {
    console.error('Failed to revoke admin session');
    return jsonResponse({ error: 'Failed to logout', code: 'logout_failed' }, 500);
  }
  return jsonResponse({ success: true, message: 'Logged out successfully', auditLogged: result.auditLogged });
});
