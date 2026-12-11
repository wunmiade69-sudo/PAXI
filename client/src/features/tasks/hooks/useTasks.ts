import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimTaskReward, getTasksByFrequency, submitSocialTaskEvidence, verifyTelegramTask } from '../services/taskService';
import type { TaskFrequency } from '../types/task.types';
import { useAuthStore } from '@stores/authStore';

const taskKeys = {
  list: (frequency: TaskFrequency) => ['tasks', frequency] as const,
};

export function useTasksByFrequency(frequency: TaskFrequency) {
  const ownerId = useAuthStore(state => state.bootstrap?.profile.id);
  const status = useAuthStore(state => state.status);
  return useQuery({
    queryKey: [...taskKeys.list(frequency), ownerId],
    queryFn: () => getTasksByFrequency(frequency, ownerId),
    enabled: status === 'authenticated' && Boolean(ownerId),
    retry: false,
    // Manual-review tasks can change state while the player is waiting.
    // Refresh the one-time community list in the foreground so approval or
    // rejection appears without requiring a full app restart.
    refetchInterval: frequency === 'one_time' ? 20_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

export function useClaimTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (taskId: string) => claimTaskReward(taskId),
    onSuccess: async () => {
      // A claimed task may itself have been the one that completed a
      // 'tasks_completed' meta-challenge, so both lists are refreshed
      // together rather than just the frequency the claim came from.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.list('daily') }),
        queryClient.invalidateQueries({ queryKey: taskKeys.list('weekly') }),
        queryClient.invalidateQueries({ queryKey: taskKeys.list('one_time') }),
        useAuthStore.getState().refreshBootstrap(),
      ]);
    },
  });
}

export function useVerifyTelegramTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => verifyTelegramTask(taskId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskKeys.list('one_time') }),
        queryClient.invalidateQueries({ queryKey: taskKeys.list('daily') }),
        queryClient.invalidateQueries({ queryKey: taskKeys.list('weekly') }),
      ]);
    },
  });
}

export function useSubmitSocialTaskEvidence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, file }: { taskId: string; file: File }) => submitSocialTaskEvidence(taskId, file),
    onSuccess: async () => {
      await Promise.all(['daily', 'weekly', 'one_time'].map(frequency =>
        queryClient.invalidateQueries({ queryKey: taskKeys.list(frequency as TaskFrequency) })
      ));
    },
  });
}
