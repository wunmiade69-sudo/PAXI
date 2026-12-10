# PAXI owner-requested upgrade follow-up — December 3, 2026

## Scope and authority

- Owner confirms the withdrawal minimum is **2.00 USDT**. Preserve the configured fee, flat fee, request limit, maximum, review rules and financial ledgers; the fee percentage was not newly selected.
- Improve the live Telegram Mini App, task/pool administration, spin animation and confirmed-prize presentation, check-in timer placement, ad clarity and repeat-click/lifecycle safety.
- Owner requests necessary deployment and admin AI enablement and will provision the provider secret privately. This does not authorize bypassing permissions, quota checks, provider eligibility acknowledgments or database acceptance.
- Preserve existing uncommitted work on `phase-a`; no commit or push requested.

## Design plan reviewed against the brief

Retain the existing tokens: ink `#0f0d1b`, surface `#17142a`, paper `#f5f3fa`, mist `#9c97b8`, gold `#f2b84b`, violet `#8b7cf6`. IBM Plex Sans remains body type and Space Grotesk remains display type. Keep restrained headings and mobile touch targets.

The prize wheel is the one expressive interaction: server-confirmed landing, decelerating motion and a finite animated prize reveal. Surrounding status, instructions and budgets stay quiet and left-aligned. Reduced motion shows the same final result without a spin. No fake chain confirmations or guaranteed returns.

```text
Home                 Check-in                 Admin task setup
Wallet / activity    Streak + full UTC timer   Choose action template
Compact check-in     Claim / confirmed reward Write instructions
Existing sections    Recovery + history       Select reward + matching pool
Opt-in rewarded ad                            Preview / save draft / activate
```

Review: no font/palette redesign, unrelated new dependency, perpetual celebration, extra ad launcher or new client-side reward authority. PTS remains in-app points; PAXI and USDT labels follow their actual records. In-app rewards must not be described as on-chain transfers.

## Live comparison and selective security release

The earlier inspection denial was subsequently resolved using the approved scoped connection to **Paxi season 0 / `adgfjjrcsutmezzlovad`**. Following comparison with current schema/migrations/RPC ACLs/live bundles and **116/116 staged tests**, **32 existing admin-security functions were deployed**. All published source hashes and JWT flags match; the other 34 function versions/JWT flags are unchanged. **126 live HTTP checks** verified missing/fake-session denials and method/preflight behavior; two existing 401 missing-field contracts were reconciled against pre-release source. Short release logs contained no 5xx; earlier `paxi-alerts` 503s/advisor warnings remain unresolved. See `SECURITY_DEPLOYMENT_20261203.md` for exact variants, limitations and rollback. The frontend, AI/recovery handlers, provider callbacks and all prepared SQL remain held.

## Implementation and verification

### Delivered locally

- **Spin:** decelerating server-selected landing, finite pointer ticks/sparks/confetti, Radix modal prize reveal, explicit reopen control, focus return to that enabled control and reduced-motion behavior. Synchronous click lock, account-generation checks, unmount cancellation and queued-frame ownership checks prevent stale presentation. Prize board explains that segment size does not establish odds. The client does not select or credit a reward.
- **Check-in:** full UTC-midnight countdown on Check-in and compact Home countdown; focus/visibility/day-rollover refresh and UTC-day query keys. Unavailable status blocks claims rather than inventing a reward; previews are labelled estimates. No new reward schedule was selected.
- **Ads:** explicit Watch / Verify / Reward presentation, actual PTS/PAXI/USDT labels, no fabricated initial amount and no SDK-based credit. One action launches at most one rewarded show. Status verification is sequential and bounded at 36 reads, stops on an error and retains pending tracking for manual verification. There is no automatic ad replay. Existing scheduled non-rewarded ads remain one-shot, with account/lifecycle guards and a shared presentation lock; they were not silently removed.
- **Tasks:** four existing supported templates, inactive-draft default, administrator copy/reward preservation, player preview, publishing guide, compatible reward/pool validation and synchronous mutation locks. No unsupported verification type or auto-publication was added.
- **Pools:** guided category/asset selectors and instructions, asset-separated summaries, finite numeric/range validation, synchronous cross-pool create/top-up locks and backend input validation in `_shared/rewardPoolInput.ts`. **Top-up is still non-atomic:** separate pool/ledger/audit writes require a reviewed database solution and native concurrency/rollback acceptance before release. Browser locks are not an atomicity claim.
- **Terminology:** Telegram welcome/mining/balance copy distinguishes in-app PTS, timed mining, account records, deposits requiring confirmation and on-chain transactions; preserves “PAXI is a product of Adegoke Technologies Limited.”
- **Owner configuration:** `AI_OWNER_SETUP.md` and an in-panel checklist describe guarded quota installation, dedicated permissions, private server secret, eligibility attestations and explicit provider acceptance. AI boundaries are unchanged: admin-only fixed public help/generic drafts; no private context, free text, mutations or paid fallback.
- **Economics:** README/acceptance guidance now reflects the owner-confirmed **2.00 USDT** minimum; historical fee conflict evidence is retained. No fee percentage, financial SQL, balance, pool or ledger was changed live.

### Changed-input verification record

Prior screen-review passing evidence is historical and does not verify this follow-up. New evidence is under `/tmp/opencode/paxi-phase-a-20261202T090240Z/verify-logs/`.

- `upgrade-ui-r1`: app/Node TypeScript exit 0 with zero drift; full client Vitest **234 passed / 1 failed**. The sole failure was a source assertion for the former full Home countdown. It now requires compact Home/full Check-in placement and no per-second `aria-live`; application behavior was not weakened to pass it. This stopped run did not execute Node/AI/Edge/build phases.
- Focused upgrade Node regressions: **9 passed / 0 failed**, covering numeric validation/UTC rollover, pool currency separation/rapid-click/read-only controls, task template/preview/save lock and spin duplicate/stale/unmount/queued-frame cleanup. These tests overlap later full recursive discovery and must not be added again.
- `upgrade-ui-r2`: app/Node TypeScript **exit 0**; full client Vitest **34 files / 235 passed, exit 0**. Both have input SHA-256 `e1902e682a1487081c9fa2a402873f4d1083537ed8fb180b785c4f213175686b`, zero relevant drift and a later current-file equality audit. Two readiness-document edits during Vitest were non-input drift. Recursive Node then stopped at **529 passed / 4 failed**: the isolated Edge harness did not link the actual new pool helper; the UI harness lacked the reward-currency import and subsequently `useRef`; older task source assertions omitted the new synchronous lock. Failures are retained. Only test harness/contracts were reconciled, preserving disabled-callback denials and authorized positive paths; product authorization was not weakened.
- `upgrade-ui-r3`: fresh complete recursive Node discovery **39 files / 533 passed**, separate AI Vitest **2 files / 22 passed**, and scoped AI Edge compilation **exit 0**, all with zero relevant drift. Shared relevant input SHA-256: `2c54d644fbe4e98ae587154ea576c58e1cbce2be1e6c4da13b18508a8fa6a4e1`. The separate 22 AI Vitest tests are outside client discovery; AI Node and focused upgrade tests already overlap the 533 and are not added again. Additional scoped pool-handler/helper TypeScript compilation via `verify-logs/upgrade-ui-edge-tsconfig.json` also exited **0**; this is not native Deno or deployed-schema acceptance.
- Synthetic Chromium fixture **PASS: 12 cases at 320/390/1280 × 844**, real spin/prize/task/pool/countdown/ad presentation source with explicit synthetic services. Report/screenshots: `/tmp/opencode/paxi-upgrade-ui-browser-UtcK2Z/`; **21 screenshots**, 428 current source-file hashes matched, no uncaught runtime error, no horizontal overflow, prize bounds/focus containment/Tab/Escape/focus return/reduced motion passed at all three widths. Report SHA-256 `65251a6827553ca640006c7d6924979264fe940e03a09240e6f776af361ce89d`. Representative mobile wheel/prize/task-preview/ad/timer/pool and desktop prize screenshots were opened and reviewed. External requests were blocked; external fonts may fall back to installed fonts. This is **not authenticated/backend/provider/Telegram-device acceptance**, nor full-app navigation/safe-area acceptance of these new screens.
- Earlier browser attempts are preserved failures: initial HTML transformation and missing layout-barrel adapter exports prevented rendering; a later attempt accepted spin/task at 320px but stopped because the pool assertion ran before load completed. The fixture now waits for loaded currency totals. No product change hid these fixture failures.
- New explicitly synthetic-target build `upgrade-ui-build-r1`: **exit 0; 63 artifacts verified** against the build manifest, zero relevant input drift. Documentation-only changes during the build do not change its relevant inputs. This replaces the earlier synthetic build, not the production deployment.
- Exact-new-build browser routes: **38 nonauthenticated deep links + 1 admin-to-player SPA return PASS, exit 0**, report `/tmp/opencode/paxi-screenreview-browser-lkjmyK/report.json`. Manual chunk recovery: **2 cases PASS, exit 0**, report `/tmp/opencode/paxi-screenreview-browser-2TGn0Q/report.json`. Both use `dist/public` input SHA-256 `4ae898385aeb8aca3ed34b10b05ddceb28d7e85540c61dd0e23571a212873ef1`, with zero concurrent source changes, runtime errors or fixture modules. All seven gate/recovery screenshots were opened and reviewed; external requests were blocked. These establish offline authentication gates and recovery, **not authenticated feature/provider acceptance**.
- Final provenance audit: `verify-logs/upgrade-ui-final-audit.mjs` / `upgrade-ui-final-audit.json` reconcile the six successful check/build records, current relevant inputs, all 63 build artifacts, 428 presentation-source hashes, both exact-build browser reports/tool hashes and complete `dist/public` inventory. The audit also records hashes for all 28 screenshots and the 866 current repository file states. **PASS, zero mismatches**; read-only local evidence, not production acceptance.
- The first extended audit stopped on a fingerprint-scope mismatch: browser-smoke intentionally excludes the empty `.gitkeep` while the full build manifest includes it. The final audit explicitly asserts that single exclusion, checks its empty contents and records its hash separately; all 63 build artifacts remain checked. `verify-logs/upgrade-ui-final-audit-scope-note.md` retains the failure explanation. No source/build/browser test replay was needed.

### Deployment and acceptance boundary

Only the 32-function security release above was deployed. No commit, push, frontend upload, new migration/ACL application, permission grant, secret provisioning, live provider request or financial operation occurred. The pool/task/VIP/airdrop/legacy/conversion local proposals were not blanket-deployed; six live entrypoints received session checks only. All authenticated player flows, all 29 possible admin sections, real DOM account isolation, native PostgreSQL ACL/RLS/concurrency/rollback and Telegram/provider/device acceptance remain outstanding. Legacy manual recovery policy and mining/idempotency/conversion/guild-funding/mixed-asset Lucky Draw risks remain open.

The current `dist` is the new **synthetic-backend test build**, not a production-target upload package. Do not upload it as a production release.
