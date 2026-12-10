// PAXI - Shared CORS headers for Supabase Edge Functions.
// ALLOWED_ORIGIN should be set to the Mini App's exact deployed origin
// in production. Local Supabase CLI runs should set ALLOWED_ORIGIN explicitly.
const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? 'https://paxilaunch-lpegalf7.manus.space';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
