import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { readBscDepositConfiguration } from '../_shared/bscDepositConfig.ts';

const REQUESTED_AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/;
const USDT_DECIMALS = 18;
const CLAIM_TTL_MS = 30 * 60 * 1000;

type ClaimRecord = {
  id: string;
  requested_amount: string | number;
  expected_amount: string | number;
  status: 'open' | 'matched' | 'expired' | 'cancelled';
  issued_at: string;
  expires_at: string;
  matched_tx_hash: string | null;
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function createSupabaseAdminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) throw new Error('Missing Supabase environment variables for BSC claims');
  return createClient(url, serviceRoleKey, { auth: { persistSession: false } });
}

function formatUnits(value: bigint): string {
  const base = 10n ** BigInt(USDT_DECIMALS);
  const whole = value / base;
  const remainder = value % base;
  if (remainder === 0n) return whole.toString();
  return `${whole}.${remainder.toString().padStart(USDT_DECIMALS, '0').replace(/0+$/, '')}`;
}

function parseRequestedAmount(value: unknown): { requested: string; atomic: bigint } | null {
  const requested = typeof value === 'string' ? value.trim() : '';
  if (!REQUESTED_AMOUNT_PATTERN.test(requested)) return null;
  const [whole, fraction = ''] = requested.split('.');
  const cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  if (cents <= 0n || cents > 100000000n) return null;
  return { requested: formatUnits(cents * 10n ** 16n), atomic: cents * 10n ** 16n };
}

function presentClaim(claim: ClaimRecord) {
  return {
    id: claim.id,
    requestedAmount: String(claim.requested_amount),
    expectedAmount: String(claim.expected_amount),
    status: claim.status,
    issuedAt: claim.issued_at,
    expiresAt: claim.expires_at,
    matchedTxHash: claim.matched_tx_hash,
  };
}

async function getAuthenticatedPlayer(supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>, accessToken: string) {
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  if (authError || !authData.user) return null;
  const { data: player, error: playerError } = await supabaseAdmin
    .from('users')
    .select('id')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();
  return playerError || !player ? null : player;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const accessToken = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);

  const configuration = readBscDepositConfiguration();
  if (!configuration) return jsonResponse({ error: 'BSC deposit claims are temporarily unavailable', code: 'server_misconfigured' }, 503);

  const supabaseAdmin = createSupabaseAdminClient();
  const player = await getAuthenticatedPlayer(supabaseAdmin, accessToken);
  if (!player) return jsonResponse({ error: 'PAXI account not found', code: 'account_not_found' }, 403);

  let body: { action?: unknown; requestedAmount?: unknown };
  try { body = (await req.json()) as { action?: unknown; requestedAmount?: unknown }; } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  if (action === 'get') {
    const { data, error } = await supabaseAdmin
      .from('bsc_deposit_claims')
      .select('id, requested_amount, expected_amount, status, issued_at, expires_at, matched_tx_hash')
      .eq('user_id', player.id)
      .in('status', ['open', 'matched'])
      .order('issued_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error('Could not load BSC deposit claim:', error);
      return jsonResponse({ error: 'BSC deposit claim is temporarily unavailable', code: 'claim_unavailable' }, 503);
    }
    if (!data) return jsonResponse({ claim: null });
    if (data.status === 'open' && new Date(data.expires_at).getTime() <= Date.now()) {
      await supabaseAdmin.from('bsc_deposit_claims').update({ status: 'expired' }).eq('id', data.id).eq('status', 'open');
      return jsonResponse({ claim: null });
    }
    return jsonResponse({ claim: presentClaim(data as ClaimRecord) });
  }

  if (action !== 'create') return jsonResponse({ error: 'Invalid claim action', code: 'invalid_claim_action' }, 400);
  const requested = parseRequestedAmount(body.requestedAmount);
  if (!requested) {
    return jsonResponse({ error: 'Enter a positive USDT amount with no more than two decimal places.', code: 'invalid_requested_amount' }, 400);
  }

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('bsc_deposit_claims')
    .select('id, requested_amount, expected_amount, status, issued_at, expires_at, matched_tx_hash')
    .eq('user_id', player.id)
    .eq('status', 'open')
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (existingError) {
    console.error('Could not check existing BSC deposit claim:', existingError);
    return jsonResponse({ error: 'BSC deposit claim is temporarily unavailable', code: 'claim_unavailable' }, 503);
  }
  if (existing) return jsonResponse({ claim: presentClaim(existing as ClaimRecord), reused: true });

  const expiresAt = new Date(Date.now() + CLAIM_TTL_MS).toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const markerAtomic = BigInt(1 + crypto.getRandomValues(new Uint32Array(1))[0] % 9999) * 10n ** 12n;
    const expectedAmount = formatUnits(requested.atomic + markerAtomic);
    const { data, error } = await supabaseAdmin.rpc('create_bsc_deposit_claim', {
      p_user_id: player.id,
      p_requested_amount: requested.requested,
      p_expected_amount: expectedAmount,
      p_expires_at: expiresAt,
    });
    if (!error && data) return jsonResponse({ claim: presentClaim(data as ClaimRecord), reused: false });
    if (error?.code !== '23505') {
      console.error('Could not create BSC deposit claim:', error);
      return jsonResponse({ error: 'BSC deposit claim could not be issued', code: 'claim_unavailable' }, 503);
    }
  }

  return jsonResponse({ error: 'Could not reserve an exact BSC amount. Please try again.', code: 'claim_collision' }, 503);
});
