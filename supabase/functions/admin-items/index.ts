// PAXI - POST /functions/v1/admin-items
// Request: { sessionToken, mode: 'list'|'upsert', item?: { id?, category,
//   code, name, description, rarity, isTradeable, isActive, cosmeticSlot, artworkUrl } }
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

  let body: any;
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

  const permissions = adminSession.admin_users.admin_roles.permissions?.inventory ?? {};

  if (mode === 'list') {
    if (!permissions.view) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const { data, error } = await supabaseAdmin
      .from('items')
      .select('*, marketplace_items(id, price_amount, price_currency, is_active)')
      .order('category', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ items: data ?? [] });
  }

  if (mode === 'upsert') {
    if (!permissions.edit) return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    const i = body.item;
    if (!i || !i.category || !i.code || !i.name) {
      return jsonResponse({ error: 'category, code and name are required', code: 'missing_fields' }, 400);
    }

    const artworkUrl = typeof i.artworkUrl === 'string' ? i.artworkUrl.trim() : '';
    if (
      artworkUrl &&
      !artworkUrl.startsWith('https://') &&
      !artworkUrl.startsWith('http://') &&
      !artworkUrl.startsWith('/manus-storage/')
    ) {
      return jsonResponse({ error: 'Artwork URL must use https://, http://, or /manus-storage/.', code: 'invalid_artwork_url' }, 400);
    }

    const metadata: Record<string, unknown> = {};
    if (i.category === 'cosmetic' && i.cosmeticSlot) metadata.cosmetic_slot = i.cosmeticSlot;
    if (artworkUrl) metadata.artwork_url = artworkUrl;

    const row = {
      ...(i.id ? { id: i.id } : {}),
      category: i.category,
      code: i.code,
      name: i.name,
      description: i.description ?? null,
      rarity: i.rarity ?? null,
      is_tradeable: i.isTradeable ?? false,
      is_active: i.isActive ?? true,
      metadata,
    };

    const { data: itemRow, error } = await supabaseAdmin
      .from('items')
      .upsert(row, { onConflict: 'code' })
      .select('*')
      .single();
    if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);

    // Auto-create a marketplace_items pricing row (defaulted, admin edits
    // the actual price from the Pricing tab) so it's immediately visible
    // there instead of needing a second manual step.
    if (!i.id) {
      const { data: existingListing } = await supabaseAdmin
        .from('marketplace_items')
        .select('id')
        .eq('item_id', itemRow.id)
        .maybeSingle();

      if (!existingListing) {
        await supabaseAdmin.from('marketplace_items').insert({
          item_id: itemRow.id,
          price_amount: 0,
          price_currency: 'points',
          is_active: false, // inactive until admin sets a real price
        });
      }
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'items.upsert',
      entity_type: 'items',
      entity_id: itemRow.id,
      after_data: row,
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ item: itemRow });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
