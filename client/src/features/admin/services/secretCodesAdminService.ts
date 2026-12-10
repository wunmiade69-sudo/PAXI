import { callAdminFunction } from './adminFunctionClient';

export interface AdminRewardItem {
  id: string;
  code: string;
  name: string;
  category: string;
  rarity: string | null;
}

export interface AdminSecretCode {
  id: string;
  code: string;
  label: string;
  rewardType: 'currency' | 'item' | 'xp' | '';
  currency: string;
  amount: number;
  itemId: string | null;
  itemQuantity: number;
  itemName: string;
  itemCode: string;
  xpAmount: number;
  maxClaims: number | null;
  claimsCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-secret-codes', body);
}

function mapRow(row: any): AdminSecretCode {
  const reward = row.reward_config ?? {};
  const item = Array.isArray(reward.items) ? reward.items[0] : reward.items;
  return {
    id: row.id,
    code: row.code,
    label: reward.label ?? '',
    rewardType: reward.type ?? '',
    currency: reward.currency_type ?? '',
    amount: reward.amount !== undefined && reward.amount !== null ? Number(reward.amount) : 0,
    itemId: reward.item_id ?? null,
    itemQuantity: reward.item_quantity !== undefined && reward.item_quantity !== null ? Number(reward.item_quantity) : 0,
    itemName: item?.name ?? '',
    itemCode: item?.code ?? '',
    xpAmount: reward.xp_amount !== undefined && reward.xp_amount !== null ? Number(reward.xp_amount) : 0,
    maxClaims: row.max_claims,
    claimsCount: row.claims_count,
    expiresAt: row.expires_at,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function listSecretCodeCatalog(sessionToken: string): Promise<{
  codes: AdminSecretCode[];
  items: AdminRewardItem[];
}> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return {
    codes: (data.codes ?? []).map(mapRow),
    items: data.items ?? [],
  };
}

export async function listSecretCodes(sessionToken: string): Promise<AdminSecretCode[]> {
  return (await listSecretCodeCatalog(sessionToken)).codes;
}

export async function createSecretCode(
  sessionToken: string,
  params: {
    code: string;
    rewardType: 'currency' | 'item';
    currency?: string;
    amount?: number;
    itemId?: string;
    itemQuantity?: number;
    maxClaims: number | null;
    expiresAt: string | null;
  },
): Promise<void> {
  await callFunction({ sessionToken, mode: 'create', code: params });
}

export async function setSecretCodeActive(sessionToken: string, codeId: string, isActive: boolean): Promise<void> {
  await callFunction({ sessionToken, mode: 'set_active', codeId, isActive });
}
