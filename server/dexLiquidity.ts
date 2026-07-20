/**
 * Checks a token's real on-chain liquidity via DexScreener's public API
 * (same source client/src/lib/wallet/dexAnalytics.ts uses) - used to
 * decide whether a community listing can skip manual admin review and go
 * straight to verified. A token nobody can actually trade with real
 * liquidity is exactly the kind of thing admin review exists to catch;
 * one that already has a healthy pool has already proven itself real in a
 * way that's harder to fake than just paying the listing fee.
 */
const DEXSCREENER_API = "https://api.dexscreener.com/latest/dex";

// Mirrors client/src/lib/wallet/dexAnalytics.ts's mapping - keep in sync.
const DEXSCREENER_CHAIN_ID: Record<string, string> = {
  ethereum: "ethereum",
  bsc: "bsc",
  solana: "solana",
};

/** Minimum USD liquidity (in the single deepest pair) to auto-verify without admin review. */
export const AUTO_VERIFY_LIQUIDITY_USD = 1000;

export async function getTokenLiquidityUsd(network: string, contractAddress: string): Promise<number> {
  const chainSlug = DEXSCREENER_CHAIN_ID[network];
  if (!chainSlug) return 0;

  try {
    const res = await fetch(`${DEXSCREENER_API}/tokens/${contractAddress}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return 0;
    const data = await res.json();
    const pairs: any[] = data.pairs ?? [];
    const matching = pairs.filter((p) => p.chainId === chainSlug);
    if (matching.length === 0) return 0;
    // Deepest single pair, not summed across pairs - a more honest signal
    // than adding up several thin/duplicate pools to look bigger than any one really is.
    return Math.max(...matching.map((p) => Number(p.liquidity?.usd ?? 0)));
  } catch {
    return 0; // DexScreener hiccup shouldn't block a listing - falls back to manual review
  }
}
