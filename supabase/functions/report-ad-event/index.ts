// PAXI - retired client-side ad credit endpoint.
// Monetag rewards now require a provider-verified postback matched to a
// server-created tracking session. Keeping this endpoint non-crediting closes
// the former client-triggered wallet-credit path.
import { corsHeaders } from '../_shared/cors.ts';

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

  return jsonResponse({
    error: 'Ad rewards require verified provider confirmation',
    code: 'provider_verification_required',
  }, 410);
});
