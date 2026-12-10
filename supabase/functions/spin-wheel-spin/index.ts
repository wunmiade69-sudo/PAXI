import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.10.0';
import { corsHeaders } from '../_shared/cors.ts';
import { getAuthenticatedUser } from '../_shared/getAuthenticatedUser.ts';

const allowedWheelTypes = new Set(['normal', 'vip', 'seasonal']);

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  // This is needed for OPTIONS requests, which are sent by the browser for CORS preflight.
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);
    }

    const { wheelType, idempotencyKey } = await req.json();

    if (typeof wheelType !== 'string' || !allowedWheelTypes.has(wheelType)) {
      return jsonResponse({ error: 'Invalid wheel type', code: 'invalid_wheel_type' }, 400);
    }
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 12 || idempotencyKey.length > 160) {
      return jsonResponse({ error: 'A valid idempotency key is required', code: 'invalid_idempotency_key' }, 400);
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // The database RPC is intentionally service-role only, so all player
    // access arrives through this function. Enforce VIP eligibility here
    // from the verified internal PAXI user, never from a client flag.
    if (wheelType === 'vip') {
      const { data: membership, error: membershipError } = await supabaseAdmin
        .from('vip_memberships')
        .select('id')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .limit(1)
        .maybeSingle();

      if (membershipError) {
        console.error('Unable to verify VIP Spin eligibility:', membershipError);
        return jsonResponse({ error: 'Unable to verify VIP membership', code: 'vip_verification_failed' }, 500);
      }
      if (!membership) {
        return jsonResponse({ error: 'An active VIP membership is required', code: 'vip_required' }, 403);
      }
    }

    const { data, error } = await supabaseAdmin.rpc('spin_wheel_spin', {
      p_user_id: user.id,
      p_wheel_type: wheelType,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      console.error('Error spinning wheel:', error);
      return jsonResponse({ error: error.message, code: 'spin_failed' }, 400);
    }

    return jsonResponse(data, 200);
  } catch (error) {
    console.error('Unhandled error:', error);
    return jsonResponse({ error: 'Internal server error', code: 'internal_error' }, 500);
  }
});
