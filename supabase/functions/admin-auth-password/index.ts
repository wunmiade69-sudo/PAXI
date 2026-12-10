// PAXI - retired password fallback endpoint.
// Administrator sessions are now created only after signed Telegram init-data
// validation and a server-side active admin_users role lookup in admin-auth.
import { corsHeaders } from '../_shared/cors.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  return jsonResponse({
    error: 'Password-based administrator login has been retired. Open the PAXI Mini App in Telegram.',
    code: 'telegram_verification_required',
  }, 410);
});
