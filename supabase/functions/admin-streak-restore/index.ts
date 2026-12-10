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
  let body: { sessionToken?: unknown; userId?: unknown; streakCount?: unknown; reason?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const sessionToken = typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '';
  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const streakCount = typeof body.streakCount === 'number' ? body.streakCount : Number(body.streakCount);
  if (!sessionToken || !userId || !Number.isInteger(streakCount) || !reason) {
    return jsonResponse({ error: 'sessionToken, userId, integer streakCount and reason are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);
  if (sessionError || !adminSession?.admin_user_id) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  // Arbitrary manual restoration bypasses the fixed three-ad recovery policy.
  // Keep session validation and historical records, but retire this mutation.
  return jsonResponse({ error: 'Streak recovery requires exactly three verified ads.', code: 'verified_ads_required' }, 410);
});
