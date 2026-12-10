/** Display units only. PTS and in-app token balances are not chain confirmations. */
export function rewardCurrencyLabel(currency: string | null | undefined): string {
  if (currency === 'points') return 'PTS';
  if (currency === 'tokens') return 'PAXI';
  return currency?.toUpperCase() ?? 'Reward';
}
