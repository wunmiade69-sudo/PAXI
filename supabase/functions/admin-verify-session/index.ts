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

  if (typeof sessionToken !== 'string' || !sessionToken.trim()) {
    return jsonResponse({ error: 'Missing sessionToken', code: 'missing_params' }, 400);
  }

  const { data: session, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !session) {
    return jsonResponse({ error: 'Invalid or expired session', code: 'invalid_session' }, 401);
  }

  return jsonResponse({
    valid: true,
    sessionId: session.id,
    adminUserId: session.admin_user_id,
    permissions: session.admin_users.admin_roles.permissions,
    expiresAt: session.expires_at,
  });
});
