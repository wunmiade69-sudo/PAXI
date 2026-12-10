/**
 * PAXI Luminous Ledger: compact wallet formatting keeps empty balances calm
 * and avoids padded technical zero values across mobile account surfaces.
 */
export function formatBalance(value: number | string | null | undefined, maximumFractionDigits = 8): string {
  const numericValue = typeof value === 'number' ? value : Number(value ?? 0);
  const normalizedValue = Number.isFinite(numericValue) ? numericValue : 0;

  if (normalizedValue === 0) return '0';

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(normalizedValue);
}

export function formatUsd(value: number | string | null | undefined): string {
  return `$${formatBalance(value, 2)}`;
}
