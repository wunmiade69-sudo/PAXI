// PAXI - POST /functions/v1/admin-points-conversion
// Request: { sessionToken, mode: 'get'|'update', ratePointsPerPaxi?, minPointsPerConversion? }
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

  let body: { sessionToken?: string; mode?: string; ratePointsPerPaxi?: number; minPointsPerConversion?: number };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body', code: 'invalid_body' }, 400);
  }

  const { sessionToken, mode } = body;
  if (!sessionToken || !mode) {
    return jsonResponse({ error: 'sessionToken and mode are required', code: 'missing_fields' }, 400);
  }

  const { data: adminSession, error: sessionError } = await validateAdminSession(supabaseAdmin, sessionToken);

  if (sessionError || !adminSession) {
    return jsonResponse({ error: 'Invalid or expired admin session', code: 'invalid_session' }, 401);
  }

  const permissions = adminSession.admin_users.admin_roles.permissions?.settings ?? {};

  if (mode === 'get') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('points_conversion_config')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return jsonResponse({ error: error.message, code: 'get_failed' }, 400);
    return jsonResponse({ config: data });
  }

  if (mode === 'update') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!body.ratePointsPerPaxi || body.ratePointsPerPaxi <= 0) {
      return jsonResponse({ error: 'ratePointsPerPaxi must be positive', code: 'invalid_rate' }, 400);
    }

    // Do not mistake a failed lookup for an empty configuration. In particular,
    // maybeSingle must see duplicate active rows instead of hiding them with a limit.
    const { data: current, error: lookupError } = await supabaseAdmin
      .from('points_conversion_config')
      .select('id')
      .eq('is_active', true)
      .maybeSingle();
    if (lookupError) return jsonResponse({ error: lookupError.message, code: 'lookup_failed' }, 400);

    let result;
    if (current) {
      const { data, error } = await supabaseAdmin
        .from('points_conversion_config')
        .update({
          rate_points_per_paxi: body.ratePointsPerPaxi,
          min_points_per_conversion: body.minPointsPerConversion ?? body.ratePointsPerPaxi,
        })
        .eq('id', current.id)
        .select('*')
        .single();
      if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
      result = data;
    } else {
      const { data, error } = await supabaseAdmin
        .from('points_conversion_config')
        .insert({
          rate_points_per_paxi: body.ratePointsPerPaxi,
          min_points_per_conversion: body.minPointsPerConversion ?? body.ratePointsPerPaxi,
          is_active: true,
        })
        .select('*')
        .single();
      if (error) return jsonResponse({ error: error.message, code: 'update_failed' }, 400);
      result = data;
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'points_conversion.update',
      entity_type: 'points_conversion_config',
      entity_id: result.id,
      after_data: result,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ config: result });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
