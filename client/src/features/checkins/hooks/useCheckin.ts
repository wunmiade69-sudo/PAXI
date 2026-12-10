import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  claimCheckin,
  getCheckinHistory,
  getCheckinRewardTable,
  getTodayCheckin,
} from '../services/checkinService';
import { useAuthStore } from '@stores/authStore';
import { useUtcDay } from './useUtcDay';

const checkinKeys = {
  today: ['checkins', 'today'] as const,
  history: ['checkins', 'history'] as const,
  rewardTable: ['checkins', 'reward-table'] as const,
};

export function useTodayCheckin() {
  const utcDay = useUtcDay();
  return useQuery({
    queryKey: [...checkinKeys.today, utcDay],
    queryFn: getTodayCheckin,
  });
}

export function useCheckinHistory() {
  return useQuery({
    queryKey: checkinKeys.history,
    queryFn: () => getCheckinHistory(),
  });
}

export function useCheckinRewardTable() {
  return useQuery({
    queryKey: checkinKeys.rewardTable,
    queryFn: getCheckinRewardTable,
    staleTime: 5 * 60_000, // config changes rarely
  });
}

export function useClaimCheckin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: claimCheckin,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: checkinKeys.today }),
        queryClient.invalidateQueries({ queryKey: checkinKeys.history }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        useAuthStore.getState().refreshBootstrap(),
      ]);
    },
  });
}
