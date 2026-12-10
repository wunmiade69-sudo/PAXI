import { callAdminFunction } from './adminFunctionClient';

export interface AdminLuckyDrawPrize {
  id: string | null;
  rank: number;
  rewardConfigId: string;
  rewardPoolId: string | null;
  quantityAvailable: number;
  isActive: boolean;
}

export interface AdminLuckyDrawEvent {
  id: string | null;
  name: string;
  entryCostAmount: number;
  entryCurrency: 'points' | 'tokens' | 'usdt';
  maxEntriesPerUser: number | null;
  startsAt: string;
  endsAt: string;
  status: 'upcoming' | 'active' | 'completed' | 'cancelled';
  prizes: AdminLuckyDrawPrize[];
}

export interface AdminTicketBundle {
  id: string | null;
  quantity: number;
  priceAmount: number;
  priceCurrency: 'points' | 'tokens' | 'usdt';
  isActive: boolean;
  sortOrder: number;
}

export interface AdminRewardConfigOption {
  id: string;
  label: string;
  type: string;
  currencyType: 'points' | 'tokens' | 'usdt' | null;
  amount: number | null;
  itemQuantity: number | null;
  xpAmount: number | null;
}

export interface AdminRewardPoolOption {
  id: string;
  name: string;
  currency: 'points' | 'tokens' | 'usdt';
  totalAllocated: number;
  totalDistributed: number;
  isActive: boolean;
}

export interface LuckyDrawSettlementPreview {
  event: {
    id: string;
    name: string;
    status: string;
    entryCurrency: 'points' | 'tokens' | 'usdt';
    endsAt: string;
  };
  totalEntries: number;
  prizeCount: number;
  winnerSlots: number;
  poolRequirements: Array<{ poolId: string; name: string; currency: string; required: number; available: number }>;
  ready: boolean;
  reasons: string[];
  canSettle: boolean;
  confirmationText: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-lucky-draw', body);
}

function mapPrize(row: any): AdminLuckyDrawPrize {
  return {
    id: row.id ?? null,
    rank: Number(row.rank),
    rewardConfigId: row.reward_config_id,
    rewardPoolId: row.reward_pool_id ?? null,
    quantityAvailable: Number(row.quantity_available),
    isActive: row.is_active !== false,
  };
}

function mapEvent(row: any): AdminLuckyDrawEvent {
  return {
    id: row.id,
    name: row.name,
    entryCostAmount: parseFloat(row.entry_cost_amount),
    entryCurrency: row.entry_currency,
    maxEntriesPerUser: row.max_entries_per_user,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    prizes: (row.lucky_draw_prizes ?? []).map(mapPrize),
  };
}

function mapBundle(row: any): AdminTicketBundle {
  return {
    id: row.id,
    quantity: row.quantity,
    priceAmount: parseFloat(row.price_amount),
    priceCurrency: row.price_currency,
    isActive: row.is_active,
    sortOrder: row.sort_order ?? 0,
  };
}

function mapRewardConfig(row: any): AdminRewardConfigOption {
  return {
    id: row.id,
    label: row.label,
    type: row.type,
    currencyType: row.currency_type ?? null,
    amount: row.amount == null ? null : Number(row.amount),
    itemQuantity: row.item_quantity == null ? null : Number(row.item_quantity),
    xpAmount: row.xp_amount == null ? null : Number(row.xp_amount),
  };
}

function mapRewardPool(row: any): AdminRewardPoolOption {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency,
    totalAllocated: Number(row.total_allocated ?? 0),
    totalDistributed: Number(row.total_distributed ?? 0),
    isActive: row.is_active !== false,
  };
}

export async function listLuckyDrawEvents(sessionToken: string): Promise<AdminLuckyDrawEvent[]> {
  const data = await callFunction({ sessionToken, mode: 'list_events' });
  return (data.events ?? []).map(mapEvent);
}

export async function saveLuckyDrawEvent(
  sessionToken: string,
  event: AdminLuckyDrawEvent,
): Promise<AdminLuckyDrawEvent> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert_event',
    event: {
      id: event.id ?? undefined,
      name: event.name,
      entryCostAmount: event.entryCostAmount,
      entryCurrency: event.entryCurrency,
      maxEntriesPerUser: event.maxEntriesPerUser,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      status: event.status,
    },
  });
  return mapEvent(data.event);
}

export async function listTicketBundles(sessionToken: string): Promise<AdminTicketBundle[]> {
  const data = await callFunction({ sessionToken, mode: 'list_bundles' });
  return (data.bundles ?? []).map(mapBundle);
}

export async function saveTicketBundles(
  sessionToken: string,
  bundles: AdminTicketBundle[],
): Promise<AdminTicketBundle[]> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert_bundles',
    bundles: bundles.map((bundle) => ({
      id: bundle.id ?? undefined,
      quantity: bundle.quantity,
      priceAmount: bundle.priceAmount,
      priceCurrency: bundle.priceCurrency,
      isActive: bundle.isActive,
      sortOrder: bundle.sortOrder,
    })),
  });
  return (data.bundles ?? []).map(mapBundle);
}

export async function listLuckyDrawPrizeOptions(sessionToken: string): Promise<{
  rewardConfigs: AdminRewardConfigOption[];
  rewardPools: AdminRewardPoolOption[];
  canSettle: boolean;
}> {
  const data = await callFunction({ sessionToken, mode: 'list_prize_options' });
  return {
    rewardConfigs: (data.rewardConfigs ?? []).map(mapRewardConfig),
    rewardPools: (data.rewardPools ?? []).map(mapRewardPool),
    canSettle: data.canSettle === true,
  };
}

export async function saveLuckyDrawPrizes(
  sessionToken: string,
  eventId: string,
  prizes: AdminLuckyDrawPrize[],
): Promise<AdminLuckyDrawPrize[]> {
  const data = await callFunction({
    sessionToken,
    mode: 'upsert_prizes',
    eventId,
    prizes: prizes.map((prize) => ({
      id: prize.id ?? undefined,
      rank: prize.rank,
      rewardConfigId: prize.rewardConfigId,
      rewardPoolId: prize.rewardPoolId ?? undefined,
      quantityAvailable: prize.quantityAvailable,
      isActive: prize.isActive,
    })),
  });
  return (data.prizes ?? []).map(mapPrize);
}

export async function getLuckyDrawSettlementPreview(
  sessionToken: string,
  eventId: string,
): Promise<LuckyDrawSettlementPreview> {
  const data = await callFunction({ sessionToken, mode: 'settlement_preview', eventId });
  const preview = data.preview;
  return {
    event: {
      id: preview.event.id,
      name: preview.event.name,
      status: preview.event.status,
      entryCurrency: preview.event.entry_currency,
      endsAt: preview.event.ends_at,
    },
    totalEntries: Number(preview.totalEntries ?? 0),
    prizeCount: Number(preview.prizeCount ?? 0),
    winnerSlots: Number(preview.winnerSlots ?? 0),
    poolRequirements: preview.poolRequirements ?? [],
    ready: preview.ready === true,
    reasons: preview.reasons ?? [],
    canSettle: preview.canSettle === true,
    confirmationText: preview.confirmationText,
  };
}

export async function settleLuckyDraw(
  sessionToken: string,
  eventId: string,
  confirmation: string,
): Promise<{ winnerCount: number }> {
  const data = await callFunction({ sessionToken, mode: 'settle_draw', eventId, confirmation });
  return { winnerCount: Array.isArray(data.winners) ? data.winners.length : 0 };
}
