import { callAdminFunction } from './adminFunctionClient';

export type ReferralRewardType = 'currency' | 'item' | 'vip_trial' | 'none';

export interface AdminReferralMilestone {
  id: string | null;
  milestoneCount: number;
  label: string;
  rewardType: ReferralRewardType;
  currency: 'points' | 'tokens' | 'usdt' | null;
  amount: number;
  rewardConfigId: string | null;
  rewardPoolId: string | null;
  rewardPoolName: string;
  rewardPoolAvailable: number | null;
  itemId: string | null;
  itemQuantity: number;
  itemName: string;
  itemCode: string;
  vipTrialTierId: string | null;
  vipTrialTierName: string;
  vipTrialDays: number | null;
  bonusRewardConfigId: string | null;
  bonusRewardType: 'currency' | 'item' | 'none';
  bonusCurrency: 'points' | 'tokens' | 'usdt' | null;
  bonusAmount: number;
  bonusItemId: string | null;
  bonusItemQuantity: number;
  bonusItemName: string;
  bonusItemCode: string;
  isActive: boolean;
}

export interface AdminReferralCatalogItem {
  id: string;
  code: string;
  name: string;
  category: string;
  rarity: string | null;
}

export interface AdminReferralVipTier {
  id: string;
  code: string;
  name: string;
  sort_order: number;
}

export interface AdminReferralRewardPool {
  id: string;
  name: string;
  currency: 'points' | 'tokens' | 'usdt';
  totalAllocated: number;
  totalDistributed: number;
  available: number;
  isActive: boolean;
}

export interface AdminReferralCommission {
  id: string | null;
  eventType: string;
  commissionPercentage: number;
  isActive: boolean;
}

export interface AdminTopReferrer {
  referrerId: string;
  count: number;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-referrals', body);
}

function relatedRow(value: any): any {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function mapReward(reward: any): {
  type: 'currency' | 'item' | 'none';
  currency: 'points' | 'tokens' | 'usdt' | null;
  amount: number;
  itemId: string | null;
  itemQuantity: number;
  itemName: string;
  itemCode: string;
} {
  const item = relatedRow(reward?.items);
  return {
    type: reward?.type === 'item' || reward?.type === 'currency' ? reward.type : 'none',
    currency: reward?.currency_type ?? null,
    amount: reward?.amount !== undefined && reward?.amount !== null ? Number(reward.amount) : 0,
    itemId: reward?.item_id ?? null,
    itemQuantity: reward?.item_quantity !== undefined && reward?.item_quantity !== null ? Number(reward.item_quantity) : 0,
    itemName: item?.name ?? '',
    itemCode: item?.code ?? '',
  };
}

function mapMilestone(row: any): AdminReferralMilestone {
  const reward = mapReward(row.reward_config);
  const bonus = mapReward(row.bonus_reward_config);
  const vipTier = relatedRow(row.vip_tier);
  const rewardPool = relatedRow(row.reward_pool);
  const rewardType: ReferralRewardType = row.vip_trial_tier_id ? 'vip_trial' : reward.type;
  return {
    id: row.id,
    milestoneCount: Number(row.milestone_count),
    label: row.reward_config?.label ?? (row.vip_trial_tier_id ? `VIP trial (${row.vip_trial_days ?? 7} days)` : ''),
    rewardType,
    currency: reward.currency,
    amount: reward.amount,
    rewardConfigId: row.reward_config_id ?? null,
    rewardPoolId: row.reward_pool_id ?? null,
    rewardPoolName: rewardPool?.name ?? '',
    rewardPoolAvailable: rewardPool?.total_allocated !== undefined && rewardPool?.total_distributed !== undefined
      ? Number(rewardPool.total_allocated) - Number(rewardPool.total_distributed)
      : null,
    itemId: reward.itemId,
    itemQuantity: reward.itemQuantity,
    itemName: reward.itemName,
    itemCode: reward.itemCode,
    vipTrialTierId: row.vip_trial_tier_id ?? null,
    vipTrialTierName: vipTier?.name ?? '',
    vipTrialDays: row.vip_trial_days ?? null,
    bonusRewardConfigId: row.bonus_reward_config_id ?? null,
    bonusRewardType: bonus.type,
    bonusCurrency: bonus.currency,
    bonusAmount: bonus.amount,
    bonusItemId: bonus.itemId,
    bonusItemQuantity: bonus.itemQuantity,
    bonusItemName: bonus.itemName,
    bonusItemCode: bonus.itemCode,
    isActive: row.is_active,
  };
}

function mapCommission(row: any): AdminReferralCommission {
  return {
    id: row.id,
    eventType: row.event_type,
    commissionPercentage: Number(row.commission_percentage),
    isActive: row.is_active,
  };
}

export async function listReferralData(sessionToken: string): Promise<{
  milestones: AdminReferralMilestone[];
  commissions: AdminReferralCommission[];
  topReferrers: AdminTopReferrer[];
  items: AdminReferralCatalogItem[];
  vipTiers: AdminReferralVipTier[];
  pools: AdminReferralRewardPool[];
}> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return {
    milestones: (data.milestones ?? []).map(mapMilestone),
    commissions: (data.commissions ?? []).map(mapCommission),
    topReferrers: (data.topReferrers ?? []).map((r: any) => ({ referrerId: r.referrer_id, count: r.count })),
    items: data.items ?? [],
    vipTiers: data.vipTiers ?? [],
    pools: (data.pools ?? []).map((pool: any) => ({
      id: pool.id,
      name: pool.name,
      currency: pool.currency,
      totalAllocated: Number(pool.total_allocated),
      totalDistributed: Number(pool.total_distributed),
      available: Number(pool.total_allocated) - Number(pool.total_distributed),
      isActive: Boolean(pool.is_active),
    })),
  };
}

export async function saveMilestone(sessionToken: string, milestone: AdminReferralMilestone): Promise<void> {
  await callFunction({
    sessionToken,
    mode: 'upsert_milestone',
    milestone: {
      id: milestone.id ?? undefined,
      milestoneCount: milestone.milestoneCount,
      label: milestone.label,
      rewardType: milestone.rewardType,
      currency: milestone.currency,
      amount: milestone.amount,
      rewardConfigId: milestone.rewardConfigId ?? undefined,
      rewardPoolId: milestone.rewardPoolId ?? undefined,
      itemId: milestone.itemId ?? undefined,
      itemQuantity: milestone.itemQuantity,
      vipTrialTierId: milestone.vipTrialTierId ?? undefined,
      vipTrialDays: milestone.vipTrialDays ?? undefined,
      bonusRewardConfigId: milestone.bonusRewardConfigId ?? undefined,
      bonusRewardType: milestone.bonusRewardType,
      bonusCurrency: milestone.bonusCurrency,
      bonusAmount: milestone.bonusAmount,
      bonusItemId: milestone.bonusItemId ?? undefined,
      bonusItemQuantity: milestone.bonusItemQuantity,
      isActive: milestone.isActive,
    },
  });
}

export async function saveCommission(sessionToken: string, commission: AdminReferralCommission): Promise<void> {
  await callFunction({
    sessionToken,
    mode: 'upsert_commission',
    commission: {
      id: commission.id ?? undefined,
      eventType: commission.eventType,
      commissionPercentage: commission.commissionPercentage,
      isActive: commission.isActive,
    },
  });
}
