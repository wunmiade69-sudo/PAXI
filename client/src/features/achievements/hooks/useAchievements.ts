import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimAchievementReward, collectStageBadge, getAchievements, getAchievementBoard } from '../services/achievementService';
import { useAuthStore } from '@stores/authStore';

const achievementKeys = {
  list: (ownerId?: string) => ['achievements', ownerId] as const,
};

export function useAchievements() {
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);
  return useQuery({
    queryKey: [...achievementKeys.list(ownerId), 'legacy'],
    queryFn: () => getAchievements(ownerId),
    enabled: Boolean(ownerId),
  });
}

export function useAchievementBoard() {
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);
  const status = useAuthStore(state => state.status);
  return useQuery({
    queryKey: [...achievementKeys.list(ownerId), 'board'],
    queryFn: () => getAchievementBoard(ownerId!),
    enabled: status === 'authenticated' && Boolean(ownerId),
    staleTime: 60_000,
    retry: 2,
    retryDelay: (attempt: number) => Math.min(1_000 * (attempt + 1), 4_000),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useClaimAchievement() {
  const queryClient = useQueryClient();
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);

  return useMutation({
    mutationFn: (achievementId: string) => {
      if (!ownerId || useAuthStore.getState().bootstrap?.profile.id !== ownerId) {
        throw new Error('Your account changed. Reload achievements before collecting.');
      }
      return claimAchievementReward(achievementId);
    },
    onSuccess: async () => {
      if (useAuthStore.getState().bootstrap?.profile.id !== ownerId) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: achievementKeys.list(ownerId) }),
        useAuthStore.getState().refreshBootstrap(),
      ]);
    },
  });
}

export function useCollectStageBadge() {
  const queryClient = useQueryClient();
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);
  return useMutation({
    mutationFn: (achievementId: string) => {
      if (!ownerId || useAuthStore.getState().bootstrap?.profile.id !== ownerId) {
        throw new Error('Your account changed. Reload achievements before collecting.');
      }
      return collectStageBadge(achievementId, ownerId);
    },
    onSuccess: async () => {
      if (useAuthStore.getState().bootstrap?.profile.id !== ownerId) return;
      await queryClient.invalidateQueries({ queryKey: achievementKeys.list(ownerId) });
    },
  });
}
