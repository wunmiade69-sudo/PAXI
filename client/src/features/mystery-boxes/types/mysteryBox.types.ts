/**
 * PAXI - Mystery Box Types
 */

export type MysteryBoxRarity = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface MysteryBoxConfig {
  id: string;
  boxItemId: string;
  keyItemId: string | null;
  name: string;
  description: string;
  isActive: boolean;
}

export interface UserMysteryBox {
  id: string;
  configId: string;
  rarity: MysteryBoxRarity;
  name: string;
  icon: string;
  quantity: number;
  isOpened: boolean;
  requiresKey: boolean;
  hasKey: boolean;
  reward?: {
    label: string;
    amount: number;
    type: string;
  };
}

export interface MysteryBoxReward {
  label: string;
  type: string;
  currencyType: string | null;
  amount: number;
  itemId: string | null;
  itemQuantity: number;
  xpAmount: number;
}
