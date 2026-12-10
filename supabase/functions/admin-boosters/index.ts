// PAXI - POST /functions/v1/admin-boosters
// Request (list):   { sessionToken, mode: 'list' }
// Request (upsert): { sessionToken, mode: 'upsert', boosters: [{ id?, code, name,
//                      description, imageUrl, effectType, effectValue,
//                      durationMinutes, priceAmount, priceCurrency, isActive,
//                      isFeatured, promoStartsAt, promoEndsAt, sortOrder }] }
// Response: { boosters: boosters[] }
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface BoosterInput {
  id?: string;
  code: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  effectType: string;
  effectValue: number;
  durationMinutes?: number | null;
  priceAmount: number;
  priceCurrency: string;
  isActive?: boolean;
  isFeatured?: boolean;
  promoStartsAt?: string | null;
  promoEndsAt?: string | null;
  sortOrder?: number;
}

interface RequestBody {
  sessionToken?: string;
  mode?: 'list' | 'upsert';
  boosters?: BoosterInput[];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const supabaseAdmin = createSupabaseAdminClient();

  let body: RequestBody;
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

  const permissions = adminSession.admin_users.admin_roles.permissions;
  const canView = permissions?.marketplace?.view === true || permissions?.marketplace?.edit === true;
  const canEdit = permissions?.marketplace?.edit === true;

  if (mode === 'list') {
    if (!canView) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('boosters')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ boosters: data ?? [] });
  }

  if (mode === 'upsert') {
    if (!canEdit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    if (!Array.isArray(body.boosters) || body.boosters.length === 0) {
      return jsonResponse({ error: 'boosters array is required', code: 'missing_boosters' }, 400);
    }

    const rows = body.boosters.map((b) => ({
      ...(b.id ? { id: b.id } : {}),
      code: b.code,
      name: b.name,
      description: b.description ?? null,
      image_url: b.imageUrl ?? null,
      effect_type: b.effectType,
      effect_value: b.effectValue,
      duration_minutes: b.durationMinutes ?? null,
      price_amount: b.priceAmount,
      price_currency: b.priceCurrency,
      is_active: b.isActive ?? true,
      is_featured: b.isFeatured ?? false,
      promo_starts_at: b.promoStartsAt ?? null,
      promo_ends_at: b.promoEndsAt ?? null,
      sort_order: b.sortOrder ?? 0,
    }));

    const { data, error } = await supabaseAdmin
      .from('boosters')
      .upsert(rows, { onConflict: 'code' })
      .select('*');

    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'boosters.upsert',
      entity_type: 'boosters',
      after_data: { boosters: rows },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ boosters: data ?? [] });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
