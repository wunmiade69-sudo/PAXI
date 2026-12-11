import type { TaskDraft } from '../../services/adminTaskService';
import { taskCodeForTitle } from './taskDraft';

const MANUAL_REVIEW_DESCRIPTION = 'Complete the task using the linked public information and submit a screenshot for review.';

export const TASK_TEMPLATES = [
  { id: 'daily_checkin', requirementType: 'daily_checkin', label: 'Daily check-in', title: 'Claim your daily check-in', description: 'Open Check-in and claim today’s reward to complete this task.', frequency: 'daily', provider: null },
  { id: 'mining_claim', requirementType: 'mining_claim', label: 'Mining claim', title: 'Claim a completed mining session', description: 'Open Mining and claim a completed in-app reward session. Starting a session alone does not complete this task.', frequency: 'daily', provider: null },
  { id: 'telegram_membership', requirementType: 'telegram_membership', label: 'Telegram community', title: 'Join our Telegram community', description: 'Join the linked channel or group, return to Tasks, then verify your membership.', frequency: 'one_time', provider: null },
  { id: 'manual_social_evidence', requirementType: 'manual_social_evidence', label: 'X / Reddit review', title: 'Complete a community research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'x', instructions: 'Use the linked public information to complete the research prompt.' },
  { id: 'telegram_bot_review', requirementType: 'manual_social_evidence', label: 'Telegram bot', title: 'Complete a Telegram bot mission', description: 'Open the linked bot, complete the requested activity and submit a screenshot for review.', frequency: 'one_time', provider: 'telegram_bot', instructions: 'Complete the activity requested by the bot and capture the result.' },
  { id: 'website_review', requirementType: 'manual_social_evidence', label: 'Website', title: 'Complete a website mission', description: 'Visit the linked website, complete the requested research or feedback activity and submit a screenshot for review.', frequency: 'one_time', provider: 'website', instructions: 'Use the linked public page to complete the task prompt and capture the relevant result.' },
  { id: 'linkedin_review', requirementType: 'manual_social_evidence', label: 'LinkedIn', title: 'Complete a LinkedIn research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'linkedin', instructions: 'Review the linked public profile or company information and answer the research prompt.' },
  { id: 'facebook_review', requirementType: 'manual_social_evidence', label: 'Facebook', title: 'Complete a Facebook content mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'facebook', instructions: 'Review the linked public information and answer the task prompt.' },
  { id: 'tiktok_review', requirementType: 'manual_social_evidence', label: 'TikTok', title: 'Complete a TikTok research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'tiktok', instructions: 'Review the linked public content and complete the research prompt.' },
  { id: 'youtube_review', requirementType: 'manual_social_evidence', label: 'YouTube', title: 'Complete a YouTube learning mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'youtube', instructions: 'Review the linked public channel information and complete the learning prompt.' },
] as const;

export function applyTaskTemplate(draft: TaskDraft, requirement: typeof TASK_TEMPLATES[number]['id']): TaskDraft {
  if (draft.id) return draft; // Editing never changes an existing task's identity.
  const template = TASK_TEMPLATES.find((item) => item.id === requirement);
  if (!template) return draft;
  const title = draft.title.trim() || template.title;
  return { ...draft, title, code: draft.code && draft.code !== 'task_new' ? draft.code : taskCodeForTitle(title),
    description: draft.description.trim() || template.description, requirementType: template.requirementType,
    requirementValue: 1, frequency: template.frequency, isActive: false,
    manualSocialTarget: template.provider ? draft.manualSocialTarget?.provider === template.provider ? draft.manualSocialTarget : { provider: template.provider, targetIdentifier: '', targetLabel: '', targetUrl: '', instructions: template.instructions ?? '' } : draft.manualSocialTarget };
}
