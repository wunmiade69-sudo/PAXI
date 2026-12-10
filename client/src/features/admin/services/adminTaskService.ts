import { useAdminStore } from '@stores/adminStore';
import { callAdminFunction } from './adminFunctionClient';
import type { ManualTaskProvider } from '@/features/tasks/types/task.types';

export interface AdminTaskRecord {
  id: string;
  code: string;
  title: string;
  description: string | null;
  frequency: 'daily' | 'weekly' | 'one_time';
  requirement_type: 'daily_checkin' | 'mining_claim' | 'telegram_membership' | 'manual_social_evidence';
  requirement_value: number;
  reward_config_id: string;
  reward_pool_id: string | null;
  season_id: string | null;
  is_active: boolean;
  sort_order: number;
  reward_config?: AdminRewardConfig | null;
  reward_pool?: AdminRewardPool | null;
  season?: { id: string; name: string; is_active: boolean } | null;
  telegram_target?: Array<{ chat_id: string; chat_label: string; join_url: string }> | null;
  manual_social_target?: Array<{ provider: ManualTaskProvider; target_identifier: string; target_label: string; target_url: string; instructions: string | null }> | null;
}

export interface AdminRewardConfig {
  id: string;
  code: string | null;
  label: string;
  type: 'currency' | 'item' | 'xp';
  currency_type: 'points' | 'tokens' | 'usdt' | null;
  amount: number | null;
  item_id: string | null;
  item_quantity: number | null;
  xp_amount: number | null;
  is_active: boolean;
}

export interface AdminRewardPool {
  id: string;
  name: string;
  category: string;
  currency: 'points' | 'tokens' | 'usdt';
  season_id: string | null;
  is_active: boolean;
}

export interface AdminSeason {
  id: string;
  name: string;
  status: string;
  is_active: boolean;
  starts_at: string;
  ends_at: string | null;
}

export interface TaskDraft {
  id?: string;
  code: string;
  title: string;
  description: string;
  frequency: 'daily' | 'weekly' | 'one_time';
  requirementType: 'daily_checkin' | 'mining_claim' | 'telegram_membership' | 'manual_social_evidence';
  requirementValue: number;
  rewardConfigId: string;
  rewardPoolId: string;
  seasonId: string;
  sortOrder: number;
  isActive: boolean;
  telegramTarget?: { chatId: string; chatLabel: string; joinUrl: string };
  manualSocialTarget?: { provider: ManualTaskProvider; targetIdentifier: string; targetLabel: string; targetUrl: string; instructions: string };
}

export interface AdminTaskAnalytics {
  task_id: string;
  task_title: string;
  provider: string;
  views: number;
  attempts: number;
  evidence_submissions: number;
  approvals: number;
  rejections: number;
  completions: number;
  rewards_claimed: number;
  unique_viewers: number;
  unique_attempting_users: number;
}

export interface AdminSocialEvidence {
  id: string;
  task_id: string;
  user_id: string;
  previewUrl: string | null;
  mime_type: string;
  byte_size: number;
  status: 'pending';
  submitted_at: string;
  task?: {
    id: string;
    title: string;
    code: string;
    social_target?: Array<{ provider: ManualTaskProvider; target_identifier: string; target_label: string; target_url: string }> | null;
  } | null;
}

function sessionToken(action: 'view' | 'edit'): string {
  const state = useAdminStore.getState();
  const token = state.sessionToken;
  if (!token) throw new Error('Administrator session is missing or expired. Reopen PAXI through Telegram and try again.');
  // UI guard only; the server independently checks the current role on every request.
  if (!state.hasPermission('tasks', 'view') || (action === 'edit' && !state.hasPermission('tasks', 'edit'))) {
    throw new Error('Permission denied.');
  }
  return token;
}

function normalizeError(error: unknown, action: 'view' | 'edit'): Error {
  const message = error instanceof Error ? error.message : 'Administrator task request failed.';
  if (/session.*(missing|expired)|invalid.*session/i.test(message)) {
    return new Error('Administrator session unavailable. Close and reopen PAXI through Telegram, then try again.');
  }
  if (/permission denied/i.test(message)) {
    return new Error(`Task access is not enabled for this role. Ask a Super Admin to grant Tasks → ${action === 'view' ? 'View' : 'Edit'}, then reopen the admin panel.`);
  }
  return new Error(message);
}

export const adminTaskService = {
  async getCatalogue(): Promise<{ tasks: AdminTaskRecord[]; rewards: AdminRewardConfig[]; pools: AdminRewardPool[]; seasons: AdminSeason[]; manualEvidenceProviders: ManualTaskProvider[] }> {
    try {
      const data = await callAdminFunction<{ tasks?: AdminTaskRecord[]; rewards?: AdminRewardConfig[]; pools?: AdminRewardPool[]; seasons?: AdminSeason[]; manualEvidenceProviders?: ManualTaskProvider[] }>('admin-tasks', { sessionToken: sessionToken('view'), mode: 'list' });
      return { tasks: data.tasks ?? [], rewards: data.rewards ?? [], pools: data.pools ?? [], seasons: data.seasons ?? [], manualEvidenceProviders: Array.isArray(data.manualEvidenceProviders) ? data.manualEvidenceProviders.filter(provider => ['x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube'].includes(provider)) : ['x', 'reddit'] };
    } catch (error) {
      throw normalizeError(error, 'view');
    }
  },
  async getTaskAnalytics(): Promise<AdminTaskAnalytics[]> {
    try {
      const data = await callAdminFunction<{ analytics?: AdminTaskAnalytics[] }>(
        'admin-tasks',
        { sessionToken: sessionToken('view'), mode: 'analytics' }
      );
      return (data.analytics ?? []).map(row => ({
        ...row,
        views: Number(row.views ?? 0),
        attempts: Number(row.attempts ?? 0),
        evidence_submissions: Number(row.evidence_submissions ?? 0),
        approvals: Number(row.approvals ?? 0),
        rejections: Number(row.rejections ?? 0),
        completions: Number(row.completions ?? 0),
        rewards_claimed: Number(row.rewards_claimed ?? 0),
        unique_viewers: Number(row.unique_viewers ?? 0),
        unique_attempting_users: Number(row.unique_attempting_users ?? 0),
      }));
    } catch (error) {
      throw normalizeError(error, 'view');
    }
  },
  async upsertTask(task: TaskDraft): Promise<AdminTaskRecord> {
    try {
      const data = await callAdminFunction<{ task: AdminTaskRecord }>('admin-tasks', { sessionToken: sessionToken('edit'), mode: 'upsert', task });
      return data.task;
    } catch (error) {
      throw normalizeError(error, 'edit');
    }
  },
  async setActive(taskId: string, isActive: boolean): Promise<AdminTaskRecord> {
    try {
      const data = await callAdminFunction<{ task: AdminTaskRecord }>('admin-tasks', { sessionToken: sessionToken('edit'), mode: 'set_active', taskId, isActive });
      return data.task;
    } catch (error) {
      throw normalizeError(error, 'edit');
    }
  },
  async getSocialEvidence(): Promise<AdminSocialEvidence[]> {
    try {
      const data = await callAdminFunction<{ evidence?: AdminSocialEvidence[] }>('admin-social-task-evidence', { sessionToken: sessionToken('view'), mode: 'list' });
      return data.evidence ?? [];
    } catch (error) {
      throw normalizeError(error, 'view');
    }
  },
  async reviewSocialEvidence(evidenceId: string, action: 'approved' | 'rejected', reviewNote: string): Promise<void> {
    try {
      await callAdminFunction('admin-social-task-evidence', { sessionToken: sessionToken('edit'), mode: 'review', evidenceId, action, reviewNote });
    } catch (error) {
      throw normalizeError(error, 'edit');
    }
  },
};
