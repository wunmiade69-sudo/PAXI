import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-bot-api-secret-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function webhookSecretIsValid(req: Request): boolean {
  const expectedSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
  if (!expectedSecret) {
    console.error('TELEGRAM_WEBHOOK_SECRET is not configured');
    return false;
  }

  const receivedSecret = req.headers.get('x-telegram-bot-api-secret-token');
  return Boolean(receivedSecret && receivedSecret === expectedSecret);
}

function createSupabaseAdminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables');
  }
  return createClient(url, serviceRoleKey, { auth: { persistSession: false } });
}

async function sendTelegramMessage(botToken: string, chatId: number, text: string, replyMarkup?: any): Promise<void> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      reply_markup: replyMarkup,
    }),
  });
  if (!response.ok) {
    console.error('Failed to send Telegram message:', await response.text());
  }
}

async function answerCallbackQuery(botToken: string, callbackQueryId: string, text?: string): Promise<void> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  });

  if (!response.ok) {
    console.error('Failed to answer Telegram callback query:', await response.text());
  }
}

function getWebAppUrl(path = '/'): string {
  const configuredUrl = Deno.env.get('VITE_APP_URL') ?? 'https://paxilaunch-lpegalf7.manus.space';
  return new URL(path, configuredUrl).toString();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (!webhookSecretIsValid(req)) {
    return new Response(JSON.stringify({ error: 'Unauthorized webhook request' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) {
    return new Response(JSON.stringify({ error: 'Telegram bot token not configured' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const update = await req.json();
    const callbackQuery = update.callback_query;
    const message = update.message;

    // New buttons open routes with `web_app`, but this preserves a useful path
    // for buttons sent before that change. Callback updates do not contain the
    // user's command text; treating the original bot message as a user message
    // was the source of the duplicate generic replies seen in Telegram.
    if (callbackQuery) {
      const callbackMessage = callbackQuery.message;
      const chatId = callbackMessage?.chat?.id;
      const destinations: Record<string, { label: string; path: string }> = {
        guilds: { label: '🏆 Open Guild Board', path: '/guilds' },
        wallet: { label: '💰 Open Wallet & VIP', path: '/wallet' },
      };
      const destination = destinations[callbackQuery.data ?? ''];

      await answerCallbackQuery(
        botToken,
        callbackQuery.id,
        destination ? 'Opening PAXI Mini App…' : 'This action is no longer available.',
      );

      if (destination && chatId) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `Open *${destination.label.replace(/^[^A-Za-z]+/, '')}* in the PAXI Mini App.`,
          {
            inline_keyboard: [[{
              text: destination.label,
              web_app: { url: getWebAppUrl(destination.path) },
            }]],
          },
        );
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!message) {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const chatId = message.chat.id;
    const text = message.text || '';
    const user = message.from;
    // Telegram sends deep-linked bot starts as `/start <payload>` (also
    // `/start@bot <payload>` in group contexts). Keep the payload opaque and
    // bounded; only the referral-shaped `a_XXXXXXXX` form is forwarded to the
    // signed Main Mini App launch link. It is not credited here.
    const startMatch = text.match(/^\/start(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/i);
    const startPayload = startMatch?.[1] ?? null;
    const referralPayload = startPayload && /^a_[A-Za-z0-9]{8}$/i.test(startPayload)
      ? startPayload.toUpperCase()
      : null;
    let launchButton: Record<string, unknown> = {
      text: '⚡ Launch PAXI Mini App',
      web_app: { url: getWebAppUrl('/') },
    };
    if (referralPayload) {
      // Main Mini App startapp is the documented way to deliver start_param
      // into signed Mini App initData. Resolve the configured bot identity via
      // Telegram rather than accepting a client-controlled bot username.
      try {
        const meResponse = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, { signal: AbortSignal.timeout(8000) });
        const me = await meResponse.json().catch(() => ({})) as { ok?: boolean; result?: { username?: string } };
        const username = me.ok && typeof me.result?.username === 'string' ? me.result.username : null;
        if (meResponse.ok && username && /^[A-Za-z0-9_]{5,32}$/.test(username)) {
          launchButton = {
            text: '⚡ Continue with invite',
            url: `https://t.me/${username}?startapp=${encodeURIComponent(referralPayload)}`,
          };
        }
      } catch (error) {
        console.warn('Unable to resolve Telegram bot username for startapp handoff', error);
      }
    }

    if (text.startsWith('/start') || text.startsWith('/app') || text.startsWith('/menu')) {
      const startNotice = referralPayload
        ? '\n\nYour invite link was detected. Continue using the button below so Telegram can securely pass the invite code to PAXI.'
        : startPayload
          ? '\n\nThis start link contains an unrecognized code. Open PAXI normally; no referral or reward has been applied.'
          : '';
      await sendTelegramMessage(
        botToken,
        chatId,
        `🚀 *Welcome to PAXI*\n\nOpen your Telegram Mini App to earn in-app mining rewards, collect PTS, explore PAXI rewards, complete tasks and join Guild Wars.\n\nManage your account balances and supported USDT deposits in Wallet. Deposits require network confirmation and PAXI verification; credit is not instant. PTS are in-app points, not cryptocurrency. In-app mining and reward credits are not on-chain transactions.\n\nPAXI is a product of Adegoke Technologies Limited.${startNotice}`,
        {
          inline_keyboard: [
            [
              launchButton,
            ],
            [
              { text: '🏆 Guild Board', web_app: { url: getWebAppUrl('/guilds') } },
              { text: '💰 Wallet & VIP', web_app: { url: getWebAppUrl('/wallet') } },
            ],
          ],
        },
      );
    } else if (text.startsWith('/help')) {
      await sendTelegramMessage(
        botToken,
        chatId,
        `🤖 *PAXI Bot Help*\n\n• */start* or */app* — Launch the PAXI Telegram Mini App\n• */balance* — Check your account summary\n• */mining* — View active mining status\n\nNeed support? Contact our official channel or admin team.`,
      );
    } else if (text.startsWith('/mining')) {
      await sendTelegramMessage(
        botToken,
        chatId,
        `⛏️ Open Mining to view your in-app reward session, reward asset and claim window. This is a timed PAXI reward feature, not blockchain validation or proof-of-work mining.`,
        {
          inline_keyboard: [[{
            text: '⛏️ Open Mining',
            web_app: { url: getWebAppUrl('/mining') },
          }]],
        },
      );
    } else if (text.startsWith('/balance')) {
      const supabaseAdmin = createSupabaseAdminClient();
      const { data: userRow, error: userError } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('telegram_id', user.id)
        .maybeSingle();

      if (userError) throw userError;

      if (!userRow) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `⚠️ No PAXI account found for your Telegram ID. Launch the Mini App first to register!`,
        );
      } else {
        // Wallets and VIP memberships are the canonical economic records.
        // Do not read the obsolete balance columns that may remain on users.
        const [walletResult, membershipResult] = await Promise.all([
          supabaseAdmin
            .from('wallets')
            .select('balance_points, balance_tokens, balance_usdt')
            .eq('user_id', userRow.id)
            .maybeSingle(),
          supabaseAdmin
            .from('vip_memberships')
            .select('expires_at, vip_tiers(name, code)')
            .eq('user_id', userRow.id)
            .eq('is_active', true)
            .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        if (walletResult.error) throw walletResult.error;
        if (membershipResult.error) throw membershipResult.error;

        const tierRelation = membershipResult.data?.vip_tiers as
          | { name?: string; code?: string }
          | Array<{ name?: string; code?: string }>
          | null
          | undefined;
        const tier = Array.isArray(tierRelation) ? tierRelation[0] : tierRelation;
        const vipLabel = tier?.name ?? tier?.code ?? 'Free';
        const expiresSuffix = membershipResult.data?.expires_at
          ? `\n• *VIP Expires*: ${new Date(membershipResult.data.expires_at).toLocaleDateString('en-GB', {
            day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
          })}`
          : '';

        await sendTelegramMessage(
          botToken,
          chatId,
          `📊 *Your PAXI Account Balance*\n\n• *In-app points*: ${walletResult.data?.balance_points ?? 0} PTS\n• *PAXI balance*: ${walletResult.data?.balance_tokens ?? 0} PAXI\n• *USDT balance*: ${walletResult.data?.balance_usdt ?? 0} USDT\n• *VIP Tier*: ${vipLabel}${expiresSuffix}\n\nThese are PAXI account records, not a connected wallet’s on-chain balances. Open Wallet for supported networks, deposit verification and withdrawal eligibility.`,
        );
      }
    } else {
      await sendTelegramMessage(
        botToken,
        chatId,
        `🤖 Command received! Open the PAXI Mini App using the menu or /start to play.`,
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    console.error('Webhook handling error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
