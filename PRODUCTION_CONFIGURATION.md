# PAXI Production Configuration Guide

## Project

| Setting | Value |
|---|---|
| Supabase project | `Paxi season 0` |
| Supabase ref | `adgfjjrcsutmezzlovad` |
| Supabase URL | `https://adgfjjrcsutmezzlovad.supabase.co` |
| Mini App domain | `https://paxilaunch-lpegalf7.manus.space` |
| Alert worker | `https://adgfjjrcsutmezzlovad.supabase.co/functions/v1/paxi-alerts` |
| Telegram bot | `@PaxiWeb3Bot` |
| Admin Telegram ID | `7416266174` |

## Browser-safe frontend variables

These variables may be used by the Vite frontend. They must not contain service-role keys, bot tokens, BscScan keys, postback secrets, private alert keys, or any other credential.

```dotenv
VITE_SUPABASE_URL=https://adgfjjrcsutmezzlovad.supabase.co
VITE_SUPABASE_ANON_KEY=<current Supabase publishable/anon key>
VITE_API_BASE_URL=https://adgfjjrcsutmezzlovad.supabase.co/functions/v1
VITE_APP_URL=https://paxilaunch-lpegalf7.manus.space
VITE_TELEGRAM_BOT_USERNAME=PaxiWeb3Bot
VITE_TREASURY_ADDRESS=<public treasury address>
```

Feature flags and display defaults may also be present as `VITE_*` variables, but the authoritative reward rates, balances, limits, fees, probabilities, supply caps, and **BSC deposit verification values** must remain in server-side functions and trusted configuration. Frontend variables are not a security boundary. In particular, do not define a browser BSC RPC URL, BSC chain ID, USDT contract, confirmation depth, or deposit recipient; Wallet requests its public recipient display from the authenticated `bsc-deposit-info` function.

## Server-only Supabase Edge Function secrets

Set these in Supabase Dashboard → Project Settings → Edge Functions → Secrets, or through the Supabase CLI. Do not put them in `client/.env`, `VITE_*`, `client/public`, or committed files.

```dotenv
SUPABASE_URL=https://adgfjjrcsutmezzlovad.supabase.co
SUPABASE_ANON_KEY=<Supabase anon key if a function needs it>
SUPABASE_SERVICE_ROLE_KEY=<rotated service-role key>
TELEGRAM_BOT_TOKEN=<rotated bot token>
TELEGRAM_WEBHOOK_SECRET=<long random secret sent by Telegram in the webhook header>
PAXI_INTERNAL_SECURITY_KEY=<long random secret for trusted internal suspicious-activity calls>
BSCSCAN_API_KEY=<rotated BscScan API key>
BSC_RPC_URL=<server-side BSC RPC endpoint>
BSC_CHAIN_ID=56
BSC_USDT_CONTRACT=<configured BSC BEP-20 USDT contract address>
BSC_DEPOSIT_ADDRESS=<fixed public BSC receiving address>
BSC_CONFIRMATIONS_REQUIRED=<integer from 1 to 250>
MONETAG_ZONE_ID=11044682
MONETAG_POSTBACK_TOKEN=<provider postback/verification token, if enabled>
SESSION_IP_HASH_SECRET=<long random secret>
ALLOWED_ORIGIN=https://paxilaunch-lpegalf7.manus.space
TELEGRAM_INITDATA_MAX_AGE_SECONDS=86400
```

`MONETAG_ZONE_ID` is a server-side verification setting. The browser SDK may also need the same public zone identifier according to Monetag’s integration instructions, but the postback/verification token remains server-only. An Adsgram block ID is not currently listed among the active function environment reads in this repository; add it only after the current Adsgram integration contract is confirmed.

## Telegram webhook registration

The Telegram webhook is currently registered to the Supabase endpoint and requires `TELEGRAM_WEBHOOK_SECRET` through Telegram's `X-Telegram-Bot-Api-Secret-Token` header. If the bot token or webhook secret is rotated, re-register the webhook with the replacement secret before accepting production updates.

```bash
curl -sS -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  --data-urlencode "url=https://adgfjjrcsutmezzlovad.supabase.co/functions/v1/telegram-webhook" \
  --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
  --data-urlencode "allowed_updates=[\"message\",\"callback_query\"]"

curl -sS "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```

The `getWebhookInfo` response should show the Supabase Edge Function URL and no persistent `last_error_message`. Do not put the token in a public repository, frontend bundle, screenshot, or support ticket.

## Supabase CLI migration workflow

From the repository root, authenticate with the Supabase CLI, link the project, review the migration list, and apply migrations. A migration must be reviewed before applying because database data and schema are production resources.

```bash
supabase login
supabase link --project-ref adgfjjrcsutmezzlovad
supabase db push
supabase functions deploy paxi-alerts --no-verify-jwt
supabase functions deploy admin-secret-codes --no-verify-jwt
supabase functions deploy admin-referrals --no-verify-jwt
supabase functions deploy flag-suspicious-activity --no-verify-jwt
supabase functions deploy telegram-webhook --no-verify-jwt
supabase functions deploy spin-wheel-spin
```

The current project already has an active Supabase cron job named `paxi-telegram-alerts` with schedule `*/15 * * * *`. The job invokes `public.invoke_paxi_telegram_alerts()`, which reads its private endpoint and alert key from `private.paxi_alert_config`. Do not create a second job with a different name unless the first one is intentionally removed.

## Retired and inactive integration surfaces

`admin-action` is a retired legacy endpoint and intentionally returns HTTP 410. It is not an administrator integration point and must not be reintroduced into browser code; use the dedicated administrator endpoints and their role checks instead. The automatic Monetag interstitial helpers are server-side only and are not currently imported by the live rewarded-ad interface. If they are activated later, begin the eligibility window using the server status path and complete a real provider test before treating the flow as release-ready.

## BSC deposit configuration and manual-review checks

The fixed-recipient BSC flow accepts **BSC mainnet only** and is a pending-only manual-review process. `BSC_RPC_URL`, `BSCSCAN_API_KEY`, `BSC_CHAIN_ID`, `BSC_USDT_CONTRACT`, `BSC_DEPOSIT_ADDRESS`, and `BSC_CONFIRMATIONS_REQUIRED` are the exact deployed-function inputs. Do not substitute `PAXI_USDT_DEPOSIT_ADDRESS`, a Vite variable, or `global_config.wallet_usdt_address`; historic global configuration is deliberately non-authoritative and its legacy write path rejects recipient mutations.

`verify-deposit` accepts only an authenticated player’s transaction hash, derives all receipt data server-side, and records `awaiting_confirmations` or `pending` only. A different authorized administrator must supply an independent ownership-evidence reference before a locking, idempotent credit path may execute. A rejected claim has no balance impact. See `BSC_DEPOSIT_IMPLEMENTATION.md` and `E2E_DEPOSIT_TESTS.md` before enabling or testing this flow.

## Required launch configuration checks

Before launch, rotate credentials that were pasted into chat or logs. Configure the six exact BSC Edge Function secrets above and confirm, from an authenticated Wallet, that the displayed address comes from `bsc-deposit-info` rather than browser configuration. Confirm chain ID 56 and the BSC RPC/BscScan provider access without exposing credentials. Do not enable public deposits until the controlled pending, evidence, approval, rejection, replay, and concurrency cases in `E2E_DEPOSIT_TESTS.md` pass under explicit current authorization. Configure the actual Monetag verification method and test one rewarded callback. Re-register the Telegram webhook after any token or secret rotation, then test `/start`, `/help`, `/balance`, `/app`, and the Mini App callback. Finally, verify the admin account through the deployed frontend rather than relying on direct database inspection.
