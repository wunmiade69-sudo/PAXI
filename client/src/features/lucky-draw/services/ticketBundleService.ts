import { supabase } from '@lib/supabase/supabaseClient';
import { toFiniteNumber } from '@/shared/utils/numberUtils';

export interface TicketBundle {
  id: string;
  quantity: number;
  priceAmount: number;
  priceCurrency: 'points' | 'tokens' | 'usdt';
}

function mapRow(row: any): TicketBundle {
  return {
    id: row.id,
    quantity: row.quantity,
    priceAmount: toFiniteNumber(row.price_amount),
    priceCurrency: row.price_currency,
  };
}

export async function getTicketBundles(): Promise<TicketBundle[]> {
  const { data, error } = await supabase
    .from('lucky_draw_ticket_bundles')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapRow);
}

export async function getMyTicketBalance(): Promise<number> {
  // PAXI style: server-authoritative Lucky Draw reads, preserving the existing
  // player-only UI while providing the canonical PAXI profile ID to the
  // caller-bound RPC. The browser cannot choose another player's ticket ledger.
  const { data: profile, error: profileError } = await supabase.from('users').select('id').single();
  if (profileError || !profile) {
    throw new Error(profileError?.message ?? 'Failed to resolve your PAXI profile');
  }

  const { data, error } = await supabase.rpc('get_lucky_draw_ticket_balance', {
    p_user_id: profile.id,
  });
  if (error) throw new Error(error.message);
  return data ?? 0;
}

export async function purchaseTicketBundle(bundleId: string): Promise<void> {
  const idempotencyKey =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `tb-${Date.now()}-${Math.random()}`;

  const { data, error } = await supabase.functions.invoke('purchase-ticket-bundle', {
    body: { bundleId, idempotencyKey },
  });
  if (error) throw new Error(error.message ?? 'Failed to purchase ticket bundle');
  if (data?.error) throw new Error(data.error);
}
