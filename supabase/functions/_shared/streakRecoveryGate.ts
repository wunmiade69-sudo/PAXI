// Release gate only. No setting claims that a valued show proves full duration.
export function streakRecoveryAvailable(get: (name: string) => string | undefined): boolean {
  return get('STREAK_RECOVERY_VERIFICATION_ENABLED') === 'true'
    && (get('MONETAG_POSTBACK_TOKEN')?.length ?? 0) >= 32;
}
