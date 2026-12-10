// PAXI - POST /functions/v1/admin-marketplace-pricing
//
// Request (list):   { sessionToken, mode: 'list' }
// Request (upsert): { sessionToken, mode: 'upsert', items: [{ marketplaceItemId,
//                      priceAmount, priceCurrency, stockQuantity,
//                      purchaseLimitPerUser, isActive }] }
// Response: { items: Array<marketplace_items + items info> }
//
// This is the real pricing surface for spin tickets, mystery box keys,
// mystery boxes themselves, and cosmetics - buy_marketplace_item()
// reads price_amount/price_currency straight from marketplace_items.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { validateAdminSession } from '../_shared/adminSession.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ItemUpdate {
  marketplaceItemId: string;
  priceAmount: number;
  priceCurrency: string;
  stockQuantity?: number | null;
  purchaseLimitPerUser?: number | null;
  isActive?: boolean;
}

interface RequestBody {
  sessionToken?: string;
  mode?: 'list' | 'upsert';
  items?: ItemUpdate[];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const supabaseAdmin = createSupabaseAdminClient();

  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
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
    if (!canView) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    const { data, error } = await supabaseAdmin
      .from('marketplace_items')
      .select(
        `id, price_amount, price_currency, stock_quantity, purchase_limit_per_user, is_active,
         item:item_id ( id, category, code, name, rarity )`,
      )
      .order('created_at', { ascending: true });

    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ items: data ?? [] });
  }

  if (mode === 'list_purchases') {
    if (!canView) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    const { data, error } = await supabaseAdmin
      .from('marketplace_purchases')
      .select('id, quantity, unit_price, total_price, currency, purchased_at, user_id, marketplace_items(item:item_id(name, code))')
      .order('purchased_at', { ascending: false })
      .limit(100);

    if (error) return jsonResponse({ error: error.message, code: 'list_failed' }, 400);
    return jsonResponse({ purchases: data ?? [] });
  }

  if (mode === 'upsert') {
    if (!canEdit) {
      return jsonResponse({ error: 'Permission denied', code: 'permission_denied' }, 403);
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return jsonResponse({ error: 'items array is required', code: 'missing_items' }, 400);
    }

    const results = [];
    for (const item of body.items) {
      const { data, error } = await supabaseAdmin
        .from('marketplace_items')
        .update({
          price_amount: item.priceAmount,
          price_currency: item.priceCurrency,
          stock_quantity: item.stockQuantity ?? null,
          purchase_limit_per_user: item.purchaseLimitPerUser ?? null,
          is_active: item.isActive ?? true,
        })
        .eq('id', item.marketplaceItemId)
        .select(
          `id, price_amount, price_currency, stock_quantity, purchase_limit_per_user, is_active,
           item:item_id ( id, category, code, name, rarity )`,
        )
        .single();

      if (error) return jsonResponse({ error: error.message, code: 'upsert_failed' }, 400);
      results.push(data);
    }

    await supabaseAdmin.from('audit_logs').insert({
      actor_type: 'admin',
      actor_id: adminSession.admin_user_id,
      action: 'marketplace_items.price_update',
      entity_type: 'marketplace_items',
      after_data: { items: body.items },
      ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      user_agent: req.headers.get('user-agent') ?? null,
    });

    return jsonResponse({ items: results });
  }

  return jsonResponse({ error: 'Unknown mode', code: 'unknown_mode' }, 400);
});
