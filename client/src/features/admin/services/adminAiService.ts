import { env } from '@config/env';

export const PUBLIC_HELP_TOPICS = [
  ['general_navigation', 'General navigation'], ['mining_help', 'Mining help'],
  ['checkin_help', 'Check-in help'], ['task_help', 'Task help'],
  ['guild_help', 'Guild help'], ['support_help', 'General support'],
] as const;
export type PublicHelpTopic = typeof PUBLIC_HELP_TOPICS[number][0];
export type PublicHelpAction = 'explain' | 'draft_template';
export type PublicHelpStatus = 'disabled' | 'configuration_required' | 'ready';
export interface PublicHelpResult {
  text: string;
  advisory: true;
  manualReviewRequired: true;
  sourceVersion: string;
  source: string;
  generatedAt: string;
}

const messages: Record<string, string> = {
  invalid_session: 'Administrator session expired or unavailable. Sign in again.',
  permission_denied: 'Both AI assistant view and ask permissions are required.',
  feature_disabled: 'Public help is disabled on the server.',
  configuration_required: 'Owner configuration and eligibility acknowledgments are required.',
  quota_unavailable: 'Durable quota controls are unavailable. Generation is blocked.',
  quota_exceeded: 'A request, daily or concurrency limit was reached. No automatic retry will occur.',
  provider_timeout: 'Generation timed out. No automatic retry will occur.',
  provider_unavailable: 'The provider did not return usable help. No automatic retry will occur.',
  request_cancelled: 'Generation was cancelled. No automatic retry will occur.',
};

export class PublicHelpError extends Error {
  constructor(public readonly code: string) {
    super(messages[code] ?? 'Public help is unavailable. No automatic retry will occur.');
    this.name = 'PublicHelpError';
  }
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const sourceVersion = (value: unknown): value is string => typeof value === 'string' && /^public-ui-help-\d{4}-\d{2}-\d{2}-v\d+$/.test(value);

async function requestPublicHelp(sessionToken: string, selection: { action: 'status' } | { action: PublicHelpAction; topic: PublicHelpTopic }, signal: AbortSignal): Promise<Record<string, unknown>> {
  if (typeof sessionToken !== 'string' || !sessionToken.trim() || sessionToken.length > 512) throw new PublicHelpError('invalid_session');
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) controller.abort();
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 18_000);
  try {
    if (controller.signal.aborted) throw new PublicHelpError('request_cancelled');
    // Fixed endpoint, fixed body; no arbitrary function/URL/context passthrough.
    const response = await fetch(`${env.VITE_API_BASE_URL.replace(/\/$/, '')}/admin-ai-public-help`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ sessionToken, ...selection }), signal: controller.signal,
      redirect: 'error', credentials: 'omit', cache: 'no-store',
    });
    if (!response.body) throw new PublicHelpError('invalid_response');
    const reader = response.body.getReader();
    const cancelBody = () => { void reader.cancel().catch(() => undefined); };
    controller.signal.addEventListener('abort', cancelBody, { once: true });
    if (controller.signal.aborted) cancelBody();
    let text = '';
    let size = 0;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    try {
      for (;;) {
        const chunk = await reader.read();
        if (controller.signal.aborted) throw new PublicHelpError('request_cancelled');
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 20_480) throw new PublicHelpError('invalid_response');
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } catch {
      cancelBody();
      throw new PublicHelpError('invalid_response');
    } finally { controller.signal.removeEventListener('abort', cancelBody); reader.releaseLock(); }
    if (controller.signal.aborted) throw new PublicHelpError('request_cancelled');
    const data: unknown = JSON.parse(text);
    if (!response.ok) throw new PublicHelpError(record(data) && typeof data.code === 'string' && Object.hasOwn(messages, data.code) ? data.code : 'service_unavailable');
    if (!record(data)) throw new PublicHelpError('invalid_response');
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new PublicHelpError(timedOut ? 'provider_timeout' : 'request_cancelled');
    if (error instanceof PublicHelpError) throw error;
    throw new PublicHelpError('service_unavailable');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function getPublicHelpStatus(sessionToken: string, signal: AbortSignal): Promise<PublicHelpStatus> {
  const data = await requestPublicHelp(sessionToken, { action: 'status' }, signal);
  if ((data.status !== 'disabled' && data.status !== 'configuration_required' && data.status !== 'ready') || data.publicOnly !== true || !sourceVersion(data.sourceVersion)) throw new PublicHelpError('invalid_response');
  return data.status;
}

export async function generatePublicHelp(sessionToken: string, action: PublicHelpAction, topic: PublicHelpTopic, signal: AbortSignal): Promise<PublicHelpResult> {
  if ((action !== 'explain' && action !== 'draft_template') || !PUBLIC_HELP_TOPICS.some(([value]) => value === topic)) throw new PublicHelpError('invalid_request');
  const data = await requestPublicHelp(sessionToken, { action, topic }, signal);
  if (
    typeof data.text !== 'string' || !data.text.trim() || data.text.length > 4_000 || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data.text) || /https?:|www\.|mailto:|\]\s*\(/i.test(data.text) ||
    data.advisory !== true || data.manualReviewRequired !== true || !sourceVersion(data.sourceVersion) ||
    typeof data.source !== 'string' || data.source !== 'Static public-interface editorial help; not live account or operational data' ||
    typeof data.generatedAt !== 'string' || !Number.isFinite(Date.parse(data.generatedAt))
  ) throw new PublicHelpError('invalid_response');
  return { text: data.text, advisory: true, manualReviewRequired: true, sourceVersion: data.sourceVersion, source: data.source, generatedAt: data.generatedAt };
}
