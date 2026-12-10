// Numeric input validation only; does not make pool/ledger writes atomic.
export function validPoolAmount(value: unknown, allowZero: boolean): value is number {
  return typeof value === 'number' && Number.isFinite(value)
    && value <= Number.MAX_SAFE_INTEGER && (allowZero ? value >= 0 : value > 0);
}
export function validPoolDefinition(value: unknown): value is { name: string; category: string; currency: string; totalAllocated?: number } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const pool = value as Record<string, unknown>;
  return typeof pool.name === 'string' && pool.name.trim().length > 0 && pool.name.trim().length <= 120
    && typeof pool.category === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(pool.category)
    && ['points', 'tokens', 'usdt'].includes(String(pool.currency))
    && (pool.totalAllocated === undefined || validPoolAmount(pool.totalAllocated, true));
}
