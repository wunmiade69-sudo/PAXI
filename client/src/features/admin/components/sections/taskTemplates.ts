import type { TaskDraft } from '../../services/adminTaskService';
import { taskCodeForTitle } from './taskDraft';

const MANUAL_REVIEW_DESCRIPTION = 'Complete the stated research or content-feedback mission and submit a non-sensitive screenshot for manual admin review. PAXI does not reward artificial likes, follows, subscriptions, comments or views.';

export const TASK_TEMPLATES = [
  { id: 'daily_checkin', requirementType: 'daily_checkin', label: 'Daily check-in', title: 'Claim your daily check-in', description: 'Open Check-in and claim today’s reward to complete this task.', frequency: 'daily', provider: null },
  { id: 'mining_claim', requirementType: 'mining_claim', label: 'Mining claim', title: 'Claim a completed mining session', description: 'Open Mining and claim a completed in-app reward session. Starting a session alone does not complete this task.', frequency: 'daily', provider: null },
  { id: 'telegram_membership', requirementType: 'telegram_membership', label: 'Telegram community', title: 'Join our Telegram community', description: 'Join the linked channel or group, return to Tasks, then verify your membership.', frequency: 'one_time', provider: null },
  { id: 'manual_social_evidence', requirementType: 'manual_social_evidence', label: 'X / Reddit review', title: 'Complete a community research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'x', instructions: 'Complete the stated public-information or research prompt. Do not reward follows, likes, reposts, comments or coordinated engagement.' },
  { id: 'telegram_bot_review', requirementType: 'manual_social_evidence', label: 'Telegram bot', title: 'Complete a Telegram bot mission', description: 'Open the linked bot and complete the stated in-bot information or support mission. Submit a non-sensitive screenshot for manual admin review; opening the link alone does not complete this task.', frequency: 'one_time', provider: 'telegram_bot', instructions: 'Complete only the stated legitimate bot information or support action. Never provide Telegram passwords, OTPs, recovery codes, wallet seed phrases or payment details.' },
  { id: 'website_review', requirementType: 'manual_social_evidence', label: 'Website', title: 'Complete a website mission', description: 'Visit the linked website and complete the stated research, information or feedback mission. Submit a non-sensitive screenshot for manual admin review. Never share passwords, seed phrases or payment details.', frequency: 'one_time', provider: 'website', instructions: 'Find the information requested in the task on the linked public website and submit a screenshot showing only the relevant public information. Never submit passwords, OTPs, private account pages, payment details or recovery phrases.' },
  { id: 'linkedin_review', requirementType: 'manual_social_evidence', label: 'LinkedIn', title: 'Complete a LinkedIn research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'linkedin', instructions: 'Use the linked public profile or company information to complete the research prompt. Do not require or reward connection requests, follows, endorsements, recommendations, likes, reactions, comments or coordinated engagement.' },
  { id: 'facebook_review', requirementType: 'manual_social_evidence', label: 'Facebook', title: 'Complete a Facebook content mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'facebook', instructions: 'Use only the linked public information to answer the research prompt. Do not require or reward Page likes, follows, posts, shares, comments, check-ins, group joins or other Facebook engagement.' },
  { id: 'tiktok_review', requirementType: 'manual_social_evidence', label: 'TikTok', title: 'Complete a TikTok research mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'tiktok', instructions: 'Use public profile or content details to complete the research prompt. Do not require or reward views, watch time, likes, follows, comments, shares, favorites or engagement exchanges.' },
  { id: 'youtube_review', requirementType: 'manual_social_evidence', label: 'YouTube', title: 'Complete a YouTube learning mission', description: MANUAL_REVIEW_DESCRIPTION, frequency: 'one_time', provider: 'youtube', instructions: 'Use public channel information to complete the research prompt. Do not reward subscribers, views, watch time, likes, comments, shares or sub-for-sub activity.' },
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
