// Only a tutorial visibility preference. Never used as task/achievement evidence.
const hiddenForSession = new Set<string>();
const unsavedForSession = new Set<string>();
export const guidePreferenceKey = (ownerId: string) => `paxi:guide:v1:${ownerId}`;

export function readGuidePreference(ownerId: string): { hidden: boolean; persistent: boolean } {
  try {
    const saved = window.localStorage.getItem(guidePreferenceKey(ownerId));
    return { hidden: hiddenForSession.has(ownerId) || saved === 'hidden', persistent: saved === 'hidden' || !unsavedForSession.has(ownerId) };
  } catch { return { hidden: hiddenForSession.has(ownerId), persistent: false }; }
}

export function hideGuide(ownerId: string): boolean {
  hiddenForSession.add(ownerId);
  try { window.localStorage.setItem(guidePreferenceKey(ownerId), 'hidden'); unsavedForSession.delete(ownerId); return true; }
  catch { unsavedForSession.add(ownerId); return false; }
}
