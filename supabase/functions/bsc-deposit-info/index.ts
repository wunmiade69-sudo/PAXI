// BSC-only public display endpoint. It returns non-secret address metadata
// after validating the Telegram-backed Supabase session; it never accepts or
// persists browser deposit configuration.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { readBscDepositConfiguration } from '../_shared/bscDepositConfig.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function createSupabaseAdminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) throw new Error('Missing Supabase environment variables');
  return createClient(url, serviceRoleKey, { auth: { persistSession: false } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const accessToken = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);

  try {
    const supabaseAdmin = createSupabaseAdminClient();
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
    if (authError || !authData.user) return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);

    const { data: player, error: playerError } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();
    if (playerError || !player) return jsonResponse({ error: 'PAXI account not found', code: 'account_not_found' }, 403);

    const configuration = readBscDepositConfiguration();
    if (!configuration) {
      console.error('BSC deposit configuration is incomplete');
      return jsonResponse({ error: 'BSC deposits are temporarily unavailable', code: 'server_misconfigured' }, 503);
    }

    return jsonResponse({
      network: 'BSC',
      chainId: configuration.chainId,
      asset: 'USDT',
      recipient: configuration.depositAddress,
      confirmationsRequired: configuration.confirmationsRequired,
    });
  } catch (error) {
    console.error('Failed to load BSC deposit information', error);
    return jsonResponse({ error: 'BSC deposits are temporarily unavailable', code: 'verification_unavailable' }, 503);
  }
});
