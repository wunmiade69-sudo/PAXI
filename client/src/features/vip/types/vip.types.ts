export interface VipStatus {
  isActive: boolean;
  tierCode: string | null;
  tierName: string | null;
  expiresAt: string | null;
  miningMultiplier: string | null;
  xpMultiplier: string | null;
}

export interface VipTier {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  priceUsdt: number | null;
  durationDays: number | null;
  miningMultiplier: number | null;
  xpMultiplier: number | null;
  perks: Record<string, unknown>;
}
