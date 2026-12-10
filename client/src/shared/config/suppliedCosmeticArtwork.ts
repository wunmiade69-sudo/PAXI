/**
 * PAXI catalog visual system: user-supplied art is a narrow presentation
 * fallback for the five verified avatar-frame cosmetics. Server metadata
 * remains the preferred source whenever it is available.
 */
export const SUPPLIED_COSMETIC_ARTWORK_BY_CODE: Readonly<Record<string, string>> = {
  'live_space_panda': '/manus-storage/paxi-moonwalker_94c6ab3e.png',
  'cyber_panda': '/manus-storage/paxi-portrait-06_f5253f3b.png',
  'neon_panda': '/manus-storage/paxi-innovator_a438a8f9.png',
  'samurai_panda': '/manus-storage/paxi-portrait-07_1ac55b2e.png',
  'galaxy_panda': '/manus-storage/paxi-portrait-08_02324aa5.png',
};

export function getSuppliedCosmeticArtwork(code: string | null | undefined, category: string): string | null {
  if (category !== 'cosmetic' || !code) return null;
  return SUPPLIED_COSMETIC_ARTWORK_BY_CODE[code.trim().toLowerCase()] ?? null;
}
