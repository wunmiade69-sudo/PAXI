import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getActiveMiningSession,
  getAvailableMiningTiers,
  getMiningHistory,
  startMiningSession,
  claimMiningSession,
} from '../services/miningService';
import { useAuthStore } from '@stores/authStore';

const miningKeys = {
  activeSession: ['mining', 'active-session'] as const,
  history: ['mining', 'history'] as const,
  tiers: ['mining', 'tiers'] as const,
};

export function useActiveMiningSession() {
  return useQuery({
    queryKey: miningKeys.activeSession,
    queryFn: getActiveMiningSession,
  });
}

export function useMiningHistory() {
  return useQuery({
    queryKey: miningKeys.history,
    queryFn: () => getMiningHistory(),
  });
}

export function useAvailableMiningTiers() {
  return useQuery({
    queryKey: miningKeys.tiers,
    queryFn: getAvailableMiningTiers,
    staleTime: 5 * 60_000, // tier config changes rarely
  });
}

export function useStartMining() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: startMiningSession,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: miningKeys.activeSession });
    },
  });
}

export function useClaimMining() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sessionId: string) => claimMiningSession(sessionId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: miningKeys.activeSession }),
        queryClient.invalidateQueries({ queryKey: miningKeys.history }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        useAuthStore.getState().refreshBootstrap(),
      ]);
    },
  });
}
