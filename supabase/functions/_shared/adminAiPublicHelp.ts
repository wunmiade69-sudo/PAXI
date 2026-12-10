// Public editorial material only. Never append request fields, database rows,
// identifiers, session metadata or operational information to these prompts.
export const PUBLIC_HELP_SOURCE_VERSION = 'public-ui-help-2026-12-03-v1';
export const PUBLIC_HELP_MODEL = 'gemini-3.5-flash-lite';
export const PROVIDER_DEADLINE_MS = 12_000;
export const MAX_OUTPUT_CHARS = 4_000;

export const PUBLIC_HELP_TOPICS = Object.freeze({
  general_navigation: 'The public PAXI interface has Dashboard, Mining, Check-in, Tasks and Guilds screens. Explain navigation by screen name only. Availability and account state must be checked in the actual interface.',
  mining_help: 'Mining is an in-app timed rewards feature, not blockchain block mining. The Mining screen shows session controls and status. Follow only the controls currently available there; this help cannot start, inspect or claim a session.',
  checkin_help: 'The Check-in screen shows daily check-in information and available controls. Consult that screen for current availability. This help cannot check account eligibility, restore a streak or claim anything.',
  task_help: 'The Tasks screen groups tasks into Daily, Weekly and Community areas. Read the displayed task requirements and status before using the available controls. This help cannot verify evidence or confirm task completion or rewards.',
  guild_help: 'The Guilds screen is the place to view guild information and available community controls. Guild chat is human conversation, not this assistant. This help cannot read chats, join guilds or moderate members.',
  support_help: 'A generic support reply may direct someone to the relevant public screen and ask them to review the message shown there. Do not solicit personal details, passwords, session tokens, wallet information, evidence, logs or attachments. Do not promise recovery, eligibility, timelines or outcomes.',
});

export type PublicHelpTopic = keyof typeof PUBLIC_HELP_TOPICS;
export type PublicHelpAction = 'explain' | 'draft_template';

const ACTION_INSTRUCTIONS = Object.freeze({
  explain: 'Write a short general help explanation for the selected public topic.',
  draft_template: 'Write a short generic support reply template for the selected public topic. Include no individualized details or fill-in fields. It is an unsaved draft for manual review.',
});

const SYSTEM_INSTRUCTION = 'You write public-information help for PAXI. Use only the supplied static editorial facts. They describe interface concepts, not accepted live functionality. Write concise English plain text, with no links, HTML, code, tools or follow-up requests for data. Never invent live facts, account status, rewards, rates, fees, payouts, dates, guarantees, recovery instructions or internal/admin/security details. You cannot access accounts or perform actions. If the facts are insufficient, say to consult the relevant public screen. Every response is advisory and requires human review.';

/** No caller text is ever interpolated; even the enums expand to static strings. */
export function buildPublicHelpRequest(action: PublicHelpAction, topic: PublicHelpTopic) {
  return {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [{ role: 'user', parts: [{ text: `${ACTION_INSTRUCTIONS[action]}\n\nPublic editorial facts:\n${PUBLIC_HELP_TOPICS[topic]}` }] }],
    generationConfig: { candidateCount: 1, maxOutputTokens: 512, responseMimeType: 'text/plain' },
  };
}

export function publicHelpConfiguration(get: (name: string) => string | undefined): 'disabled' | 'configuration_required' | 'ready' {
  if (get('PAXI_ADMIN_AI_ENABLED') !== 'true') return 'disabled';
  // Owner attestations only. These cannot verify Google billing, audience,
  // age, business use or regional legality. An admin-only panel is NOT proof.
  // Audience ACK covers the actual API client: NOT directed toward or likely
  // accessed by under-18s, and professional/business use. Region ACK covers all
  // client availability; Paid-Services-only EEA/CH/UK is incompatible with this
  // billing-disabled free-tier configuration. Neither ACK proves compliance.
  const acknowledgments = [
    'PAXI_ADMIN_AI_ACK_FREE_TIER_DATA_USE',
    'PAXI_ADMIN_AI_ACK_BILLING_DISABLED',
    'PAXI_ADMIN_AI_ACK_CLIENT_AUDIENCE_18_PLUS_BUSINESS',
    'PAXI_ADMIN_AI_ACK_CLIENT_REGIONS_FREE_TIER_ELIGIBLE',
  ];
  const key = get('PAXI_ADMIN_AI_API_KEY');
  if (!key?.trim() || key.length > 512 || /\s/.test(key) || acknowledgments.some((name) => get(name) !== 'true')) return 'configuration_required';
  return 'ready';
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Byte limit is enforced while streaming, not after unbounded .json()/.text(). */
export async function readBoundedText(body: ReadableStream<Uint8Array> | null, maxBytes: number, signal?: AbortSignal): Promise<string> {
  if (!body || signal?.aborted) throw new Error('invalid_body');
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal?.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (signal?.aborted) throw new Error('invalid_body');
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) throw new Error('body_limit');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } catch {
    // Do not wait indefinitely for an underlying stream's cancellation hook.
    cancel();
    throw new Error('invalid_body');
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

export function parsePublicHelpOutput(value: unknown): string {
  if (!isRecord(value) || !Array.isArray(value.candidates) || value.candidates.length !== 1) throw new Error('invalid_output');
  if (isRecord(value.promptFeedback) && value.promptFeedback.blockReason && value.promptFeedback.blockReason !== 'BLOCK_REASON_UNSPECIFIED') throw new Error('invalid_output');
  const candidate = value.candidates[0];
  if (!isRecord(candidate) || candidate.finishReason !== 'STOP' || candidate.groundingMetadata || candidate.citationMetadata) throw new Error('invalid_output');
  if (Array.isArray(candidate.safetyRatings) && candidate.safetyRatings.some((rating: unknown) => isRecord(rating) && rating.blocked === true)) throw new Error('invalid_output');
  if (!isRecord(candidate.content) || !Array.isArray(candidate.content.parts) || candidate.content.parts.length < 1 || candidate.content.parts.length > 8) throw new Error('invalid_output');
  const parts = candidate.content.parts;
  if (parts.some((part: unknown) => !isRecord(part) || Object.keys(part).some((key) => key !== 'text') || typeof part.text !== 'string')) throw new Error('invalid_output');
  const text = parts.map((part: { text: string }) => part.text).join('').trim();
  if (!text || text.length > MAX_OUTPUT_CHARS || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) || /https?:|www\.|mailto:|\]\s*\(/i.test(text)) throw new Error('invalid_output');
  return text;
}
