/**
 * PAXI visual philosophy: compact Telegram-native surfaces should remain calm and legible
 * when backend data is unavailable; normalize numeric display values at the shared boundary.
 */

export function toFiniteNumber(value: unknown, fallback = 0): number {
  const numeric = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function formatWholeNumber(value: unknown, fallback = '0'): string {
  const numeric = toFiniteNumber(value, Number.NaN);
  return Number.isFinite(numeric) ? numeric.toLocaleString() : fallback;
}

export function formatCurrency(value: unknown, decimals = 2, fallback = '0.00'): string {
  const numeric = toFiniteNumber(value, Number.NaN);
  return Number.isFinite(numeric) ? numeric.toFixed(decimals) : fallback;
}
