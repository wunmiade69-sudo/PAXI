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

  // The active dashboard uses dedicated administrator functions with
  // action-specific validation. This legacy generic endpoint was never wired
  // to an action implementation and previously returned a false success while
  // accepting arbitrary payloads. Keep a clear, non-mutating response rather
  // than pretending a privileged operation completed.
  return jsonResponse(
    {
      error: 'This legacy endpoint is retired. Use the dedicated administrator function for the requested action.',
      code: 'endpoint_retired',
    },
    410,
  );
});
