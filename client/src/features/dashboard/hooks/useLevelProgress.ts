import { useQuery } from '@tanstack/react-query';
import { getLevelProgress, getLevelUpHistory } from '../services/xpService';

const xpKeys = {
  levelProgress: ['xp', 'level-progress'] as const,
  levelUpHistory: ['xp', 'level-up-history'] as const,
};

export function useLevelProgress() {
  return useQuery({
    queryKey: xpKeys.levelProgress,
    queryFn: getLevelProgress,
  });
}

export function useLevelUpHistory() {
  return useQuery({
    queryKey: xpKeys.levelUpHistory,
    queryFn: () => getLevelUpHistory(),
  });
}
