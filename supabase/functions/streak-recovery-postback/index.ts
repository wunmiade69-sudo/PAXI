// Retired unsupported HMAC adapter. Even a formerly valid signature must never
// become an alternate qualification route. Use authenticated monetag-postback.
Deno.serve(() => new Response('Retired: use the configured provider postback.', { status: 410 }));
