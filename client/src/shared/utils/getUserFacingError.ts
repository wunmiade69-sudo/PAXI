// PAXI Design: keep backend failures calm, concise, and actionable without exposing raw provider errors in the reward-console UI.

function extractMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
}

/** Converts transport/provider errors into short copy suitable for a player-facing alert. */
export function getUserFacingError(error: unknown, fallback: string): string {
  const message = extractMessage(error).trim();
  const normalized = message.toLowerCase();

  if (!message || normalized.includes('non-2xx') || normalized.includes('edge function')) {
    return fallback;
  }

  if (
    normalized.includes('insufficient') ||
    normalized.includes('not enough') ||
    normalized.includes('insufficient balance')
  ) {
    return 'Insufficient balance for this action.';
  }

  if (normalized.includes('not authenticated') || normalized.includes('unauthorized')) {
    return 'Your session has expired. Please reopen the Mini App and try again.';
  }

  return message.length > 140 ? fallback : message;
}
