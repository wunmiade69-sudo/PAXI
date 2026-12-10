import type { MiningSession } from '../types/mining.types';

const CURRENCY_LABELS = {
  points: 'PTS',
  tokens: 'PAXI',
  usdt: 'USDT',
} as const;

export type MiningCurrencyLabel = typeof CURRENCY_LABELS[MiningSession['currencySnapshot']];

/** Display labels only; mining amounts and claim eligibility remain server-owned. */
export function getMiningCurrencyLabel(currency: MiningSession['currencySnapshot']): MiningCurrencyLabel {
  return CURRENCY_LABELS[currency];
}
