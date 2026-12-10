# Live Native Authentication Bootstrap Investigation

## Confirmed live state

The affected Telegram account is linked to a confirmed Supabase Auth identity. Recent native launch attempts completed both PAXI's `user_sessions` write and Telegram login audit write, and they created Supabase Auth sessions. The server-side Telegram signature validation and session redemption therefore succeeded.

## Root cause isolated

The remaining failure was in the all-or-nothing browser bootstrap after a successful sign-in. A failure from an optional wallet, XP, VIP, inventory, or season fetch was propagated as a global authentication error, which caused AuthGate to show the native “PAXI could not finish loading” screen.

## Repair

The profile remains launch-critical. Noncritical bootstrap reads now defer safely to a typed empty state and log a non-blocking warning. Each affected feature retains its own data refresh behavior, so temporary RLS or provider data errors no longer prevent a verified Telegram user from reaching the dashboard.

## Verification

The production build passed and the responsive access surface still renders. The native signing flow requires the account holder's Telegram `initData`, so the remaining validation is one fresh launch from the user's `@PaxiWeb3Bot` Menu Button after this version publishes.

## Production cache evidence

On 2026-08-15, the public production URL returned the current PAXI Access surface, whose deployed text begins with “Verify Telegram session” and does not contain the older native error wording “PAXI could not finish loading.” The user’s Telegram screenshot still shows that retired wording. This is direct evidence that Telegram is retaining an earlier Mini App document or JavaScript bundle for the unchanged Menu Button URL, rather than loading the current published deployment. The next native test must use a cache-busted Menu Button URL, with a `v` query parameter matching the current published version, or Telegram’s cleared Mini App cache.
