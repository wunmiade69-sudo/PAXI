---
name: "PAXI Mining Economy"
description: "Maintain PAXI's in-app timed mining sessions, reward accounting, VIP tiers, claim idempotency, and mining admin UI."
---

# PAXI mining/economy skill

## Current architecture

- User UI: `client/src/features/mining/pages/MiningDashboardPage.tsx`.
- Client service/hooks: `client/src/features/mining/services/miningService.ts`, `client/src/features/mining/hooks/useMining.ts`.
- Server entry points: `supabase/functions/mining-start`, `supabase/functions/mining-claim`.
- Admin config: `client/src/features/admin/components/sections/MiningSection.tsx` and `supabase/functions/admin-mining-config`.
- The server/database controls tier selection, start/cooldown/daily caps, eligibility, claim timing, and idempotent reward credit. Client accrual is display only.

## Guardrails

- Keep all reward computation and claim eligibility server-authoritative. Do not add localStorage-based balances, client timers as evidence, or browser-side reward writes.
- Preserve session snapshots, server time checks, ownership checks, idempotency keys, and ledger immutability.
- Treat currencies separately. Never add points + PAXI + USDT together into one numeric total.
- Fix currency labels for all supported types (`points`, `tokens`, `usdt`). The current dashboard labels every non-points session as PAXI; this mislabels USDT.
- Mining statistics must include a separate USDT sum only if the schema and persisted ledger support USDT rewards. Never infer unrecorded values.
- Admin changes to rates, session duration, daily limits or currencies require explicit permission, validation, audit logs and tests. No automatic live economy changes.
- Do not call it BSC block mining. BNB Smart Chain block production uses PoSA validators. If real staking or validator participation is ever proposed, treat it as a separate product and contract-audit project.
