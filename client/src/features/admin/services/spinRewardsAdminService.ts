import { callAdminFunction } from './adminFunctionClient';
export interface AdminSpinReward {
  id: string;
  wheelType: 'normal' | 'vip' | 'seasonal';
  label: string;
  rewardType: string;
  currencyType: string | null;
  amount: number | null;
  weight: number;
  color: string;
  icon: string;
  isActive: boolean;
  boosterName: string | null;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-spin-rewards', body);
}

function mapRow(row: any): AdminSpinReward {
  return {
    id: row.id,
    wheelType: row.wheel_type,
    label: row.reward_config?.label ?? 'Reward',
    rewardType: row.reward_config?.type ?? 'currency',
    currencyType: row.reward_config?.currency_type ?? null,
    amount: row.reward_config?.amount !== undefined && row.reward_config?.amount !== null ? parseFloat(row.reward_config.amount) : null,
    weight: parseFloat(row.probability_weight),
    color: row.color,
    icon: row.icon,
    isActive: row.is_active,
    boosterName: row.boosters?.name ?? null,
  };
}

export async function listSpinRewards(sessionToken: string, wheelType?: string): Promise<AdminSpinReward[]> {
  const data = await callFunction({ sessionToken, mode: 'list', wheelType });
  return (data.rewards ?? []).map(mapRow);
}

export async function updateSpinRewardWeight(sessionToken: string, spinRewardId: string, weight: number): Promise<void> {
  await callFunction({ sessionToken, mode: 'update_weight', spinRewardId, weight });
}

export async function setSpinRewardActive(sessionToken: string, spinRewardId: string, isActive: boolean): Promise<void> {
  await callFunction({ sessionToken, mode: 'set_active', spinRewardId, isActive });
}
