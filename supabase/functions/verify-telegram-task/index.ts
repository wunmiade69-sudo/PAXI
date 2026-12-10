// Telegram-native verified task endpoint. The client may open a supplied t.me
// link, but only this server function checks membership and completes the exact
// configured task. It has no browser-supplied user, chat, reward, or increment.
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { getAuthenticatedUser } from '../_shared/getAuthenticatedUser.ts';
import { corsHeaders } from '../_shared/cors.ts';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

type TelegramChatMember = { ok?: boolean; result?: { status?: string; is_member?: boolean }; description?: string };
type TelegramBotIdentity = { ok?: boolean; result?: { id?: number }; description?: string };

function verifiedMember(member: TelegramChatMember['result']): boolean {
  if (!member?.status) return false;
  if (member.status === 'creator' || member.status === 'administrator' || member.status === 'member') return true;
  return member.status === 'restricted' && member.is_member === true;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);

  const user = await getAuthenticatedUser(req);
  if (!user) return response({ error: 'Authenticate with Telegram before verifying a task.', code: 'unauthorized' }, 401);

  let body: { taskId?: unknown };
  try { body = await req.json(); } catch { return response({ error: 'Invalid request body', code: 'invalid_body' }, 400); }
  const taskId = typeof body.taskId === 'string' ? body.taskId : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(taskId)) return response({ error: 'A valid task ID is required.', code: 'invalid_task_id' }, 400);

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) return response({ error: 'Telegram verification is not configured yet.', code: 'telegram_not_configured' }, 503);

  const supabaseAdmin = createSupabaseAdminClient();
  const [{ data: task, error: taskError }, { data: profile, error: profileError }] = await Promise.all([
    supabaseAdmin.from('tasks').select('id, title, frequency, requirement_type, is_active, telegram_target:telegram_task_targets(chat_id, chat_label, join_url)').eq('id', taskId).single(),
    supabaseAdmin.from('users').select('telegram_id').eq('id', user.id).single(),
  ]);
  if (taskError || !task || !task.is_active || task.frequency !== 'one_time' || task.requirement_type !== 'telegram_membership') {
    return response({ error: 'This Telegram task is unavailable.', code: 'task_unavailable' }, 404);
  }
  const targets = Array.isArray(task.telegram_target) ? task.telegram_target : task.telegram_target ? [task.telegram_target] : [];
  const target = targets[0];
  const telegramUserId = Number(profile?.telegram_id);
  if (profileError || !Number.isSafeInteger(telegramUserId) || telegramUserId <= 0 || !target?.chat_id || targets.length !== 1) {
    return response({ error: 'Telegram identity or task target is not configured.', code: 'telegram_identity_unavailable' }, 409);
  }

  let botResponse: Response;
  try {
    botResponse = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, { signal: AbortSignal.timeout(8_000) });
  } catch {
    return response({ error: 'Telegram verification is temporarily unavailable. Please try again.', code: 'telegram_unavailable' }, 503);
  }
  const bot = await botResponse.json().catch(() => ({})) as TelegramBotIdentity;
  const botId = Number(bot.result?.id);
  if (!botResponse.ok || !bot.ok || !Number.isSafeInteger(botId) || botId <= 0) {
    console.error('Telegram bot identity check failed', { taskId, status: botResponse.status });
    return response({ error: 'Telegram verification is not configured correctly.', code: 'telegram_bot_invalid' }, 503);
  }

  let botMembershipResponse: Response;
  let memberResponse: Response;
  try {
    [botMembershipResponse, memberResponse] = await Promise.all([
      fetch(`https://api.telegram.org/bot${botToken}/getChatMember`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: String(target.chat_id), user_id: botId }), signal: AbortSignal.timeout(8_000) }),
      fetch(`https://api.telegram.org/bot${botToken}/getChatMember`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: String(target.chat_id), user_id: telegramUserId }), signal: AbortSignal.timeout(8_000) }),
    ]);
  } catch {
    return response({ error: 'Telegram verification is temporarily unavailable. Please try again.', code: 'telegram_unavailable' }, 503);
  }
  const botMembership = await botMembershipResponse.json().catch(() => ({})) as TelegramChatMember;
  const member = await memberResponse.json().catch(() => ({})) as TelegramChatMember;
  if (!botMembershipResponse.ok || !botMembership.ok || !['creator', 'administrator'].includes(botMembership.result?.status ?? '')) {
    console.error('Telegram bot lacks target administrator access', { taskId, status: botMembershipResponse.status });
    return response({ error: 'This task cannot be verified until the PAXI bot is an administrator in the configured chat.', code: 'bot_not_administrator' }, 409);
  }
  if (!memberResponse.ok || !member.ok) {
    console.error('Telegram membership check failed', { taskId, status: memberResponse.status });
    return response({ error: 'Membership could not be verified. Please join the configured chat and try again; the PAXI bot must be an administrator there.', code: 'membership_check_failed' }, 409);
  }
  if (!verifiedMember(member.result)) {
    return response({ error: 'Join the configured Telegram chat first, then verify again.', code: 'not_a_member', joinUrl: target.join_url }, 409);
  }

  const { data: progress, error: completionError } = await supabaseAdmin.rpc('complete_telegram_membership_task', { p_user_id: user.id, p_task_id: taskId });
  if (completionError || !progress) {
    console.error('Telegram task completion failed', { taskId, userId: user.id, error: completionError?.message });
    return response({ error: 'Membership was confirmed but task completion could not be recorded. Please try again.', code: 'completion_failed' }, 500);
  }

  return response({ progress, task: { id: task.id, title: task.title } });
});
