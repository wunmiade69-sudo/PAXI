# Native Authentication Bootstrap Repair

## Failure mechanism

The visible PAXI loading-error screen is AuthGate's controlled error state, not a blank render. The prior native startup logic reused an existing Supabase session before authenticating with the new Telegram launch data. That shortcut bypassed the `telegram-auth` Edge Function, which is responsible for reconciling `users.auth_user_id` and idempotently creating the wallet, XP, and trust bootstrap records. Any stale or historic session could therefore fail the subsequent RLS-protected bootstrap reads.

## Repair

When PAXI is inside Telegram and valid signed launch data is available, the auth store now always calls `telegram-auth` before loading profile data. The function validates Telegram data server-side, refreshes the Supabase session, reconciles the auth identity, and ensures the required bootstrap rows. Desktop and non-Telegram behavior retains its existing session reuse path.

## Validation

The production build completed successfully. The mobile access surface continues to render correctly. A real native Telegram launch is the remaining validation because only the user’s Telegram account supplies signed native `initData`.
