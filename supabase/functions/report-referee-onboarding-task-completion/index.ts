// Referral qualification is server-recorded only. The former bridge accepted a
// browser-provided task code and was therefore retired in Referral Program v2.
// Canonical database triggers now record daily-check-in and mining-claim events
// transactionally after their underlying server-authoritative actions succeed.
import { corsHeaders } from '../_shared/cors.ts';

function jsonResponse(body: Record<string, string>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve((req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  return jsonResponse(
    {
      error: 'Referral qualification is recorded only after a successful daily check-in or mining claim.',
      code: 'server_recorded_qualification_required',
    },
    403,
  );
});
