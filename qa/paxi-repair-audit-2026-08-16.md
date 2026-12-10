# PAXI Repair Audit — 2026-08-16

## User-reported evidence

The supplied mobile screenshots show:

- Dashboard Mining Status displays `0.00 PTS`, `Ready to claim!`, and an enabled `Claim Reward` button.
- Full Mining page displays Free tier, a four-hour countdown, `0.05000000/h`, `Base`, and prior claims of `+0.20000000`.
- Mystery Boxes page displays `Your Mystery Boxes (0)` and the empty state even though the user reports the feature does not work.
- Spin Wheel page displays `Edge Function returned a non-2xx status code` while the wheel and spin button remain visible.

## Live Supabase evidence

Production project: `adgfjjrcsutmezzlovad` (Paxi season 0), ACTIVE_HEALTHY.

Live `public.mining_config` rows queried on 2026-08-16:

| tier | base_rate_per_hour | reward_currency | session_minutes | reward_amount | reward_currency_type |
| --- | ---: | --- | ---: | ---: | --- |
| free | 0.05000000 | tokens | 240 | 0.20000000 | tokens |
| vip1 | 0.03458333 | tokens | 1440 | 0.83000000 | tokens |
| vip2 | 0.02083333 | tokens | 1440 | 0.50000000 | tokens |
| vip3 | 0.01375000 | tokens | 1440 | 0.33000000 | tokens |

The configured Telegram account `7416266174` currently has active session `72ba2a41-8bc4-4704-9ce5-7e69f9ef452a`, tier `free`, currency snapshot `tokens`, rate snapshot `0.05000000`, started at `2026-08-16 06:16:12.795506+00`, ends at `2026-08-16 10:16:12.795506+00`, and no claim yet.

## Confirmed code findings

- `client/src/features/mining/services/miningService.ts` invokes `mining-start` and `mining-claim`; it maps the server `currency_snapshot` but does not calculate accrued value locally.
- `supabase/migrations/20260706150000_mining_engine.sql` uses fixed reward configurations at claim time, rejects claims before `ends_at`, and stores the linked reward amount in `tokens_earned`.
- `client/src/features/dashboard/components/MiningStatusCard.tsx` labels every mining result `PTS`, computes only timer percentage, and exposes Claim based on a client `canClaim` prop.
- `client/src/features/mining/components/MiningCard.tsx` contains legacy inconsistent labels (`PAXI`) and a hardcoded six-hour progress duration; active dashboard behavior uses `MiningStatusCard`.
- `client/src/features/spins/services/spinService.ts` invokes `spin-wheel-spin` and throws the raw `error.message` for non-2xx responses.
- `supabase/functions/spin-wheel-spin/index.ts` returns HTTP 400 with `{error: error.message}` when the `spin_wheel_spin` RPC fails.

## Required behavior from user

- Free tier must accrue **300 Points per hour**, calculated continuously per second, not PAXI/tokens.
- VIP tiers must remain token-mining tiers.
- Dashboard Claim must complete and synchronize the authoritative balance.
- Mystery Box inventory/opening must work and synchronize rewards.
- Preserve approved UI/UX, colors, navigation, and feature design; make only technical/label/state corrections required for the above.

## Additional live Spin evidence

Production `spin_wheel_config` and active reward summary:

| wheel | active | cooldown_minutes | max_daily_spins | active_rewards | total_weight |
| --- | --- | ---: | ---: | ---: | ---: |
| normal | true | 240 | 2 | 10 | 187.0000 |
| vip | true | 120 | 5 | 7 | 122.0000 |
| seasonal | false | 0 | 1 | 0 | null |

The production `spin-wheel-spin` Edge Function is active at version 5 with function ID `93adf660-4c97-4494-a8ea-a7eb9ea7fd97`, `verify_jwt: false`; recent gateway logs did not show a matching path in the sampled 24-hour window, so the screenshot error still needs reproduction against the live RPC/function path.

## Repair verification evidence

- The configured account has one normal spin today at `2026-08-16 06:16:47.957983+00`; the normal wheel enforces a 240-minute cooldown, so the screenshot at 07:18 correctly received a server rejection. The client now reads the last spin through RLS, disables the button during the cooldown, shows a live remaining timer, and maps the server response to safe retry copy.
- Production has 4 active Mystery Box configurations, 13 active rewards, and active Points, token, and USDT Mystery Box treasury pools. The configured account currently owns no positive box inventory, so the empty state is genuine; opening now has a funded server path when an authorized reward or admin grant places a box in inventory.
