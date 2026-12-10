---
name: "PAXI Telegram Mini App"
description: "Build and secure PAXI's Telegram Mini App, Bot API, init-data authentication, task membership checks, and mobile Telegram WebView experience."
---

# PAXI Telegram Mini App skill

Use official Telegram Bot Platform documentation: https://core.telegram.org/bots/webapps . Check the current SDK/API docs before adopting an API.

## Existing PAXI foundations

- SDK bootstrap: `client/src/app/providers/TelegramProvider.tsx`.
- Telegram SDK helpers: `client/src/lib/telegram/telegramClient.ts`.
- Auth: `client/src/features/auth/services/telegramAuthService.ts`, `supabase/functions/telegram-auth`, shared Telegram validation.
- Telegram task verification: `supabase/functions/verify-telegram-task`.

## Rules

- Send raw `Telegram.WebApp.initData` to the server and validate the HMAC and `auth_date` on the server before using user identity. Never authorize from `initDataUnsafe` or browser-provided Telegram IDs.
- Keep `TELEGRAM_BOT_TOKEN` exclusively in Edge Function secrets. Never put it in `VITE_*`, React, logs, OpenCode prompt output, or repo docs.
- Verify group/channel membership on the server with the Bot API and ensure the bot is an administrator where required. Client join buttons never prove membership.
- Webhook endpoints must verify Telegram's configured secret token, validate update shape, process updates idempotently, and rate-limit sensitive paths.
- Support Android, iOS, Desktop and normal browser fallback. Handle `safeAreaInset`, viewport changes, back/main buttons, haptics, deep links and start parameters defensively.
- Preserve PAXI's app-owned graphite/gold theme while reading Telegram host theme metadata. Do not let Telegram light mode silently replace the approved PAXI palette.
- Keep actions usable on small screens; avoid heavy animations on low-performance devices and respect reduced-motion preferences.
- Do not let bot commands or WebApp callback data mutate rewards, balances, admin roles, or task completion without authenticated server checks and audit logs.
