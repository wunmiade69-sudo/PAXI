# PAXI task, badge, launch, USDT and ad follow-up

Updated **December 4, 2026**. Branch `phase-a`; baseline HEAD remains `7a4c7352cc7f4e26d087d34f63b6b38195772f7c`. Local changes are uncommitted/unpushed. No new production release, schema application, secret change, permission grant, financial mutation or live provider acceptance occurred in this follow-up.

## Prepared locally

- Rewarded SDK loading now cleans failed/timed-out tags and listeners; only a later explicit action retries. `prepareRewardedAd()` runs before creating a reward session. The card has a preparing state, truthful error feedback, synchronous duplicate protection, bounded verification and no browser credit or automatic rewarded replay.
- `/streak-badges` is a real lazy-loaded route, linked from Dashboard and Check-in. Dashboard is a compact navigation entry. Progress/unlocks still come from achievements; account-loss/late-response/share guards, retry feedback and mobile-safe share buttons are covered by tests. Narrow cards now stack until the `sm` breakpoint after browser QA reproduced clipped labels at 320px.
- `PaxiLaunchScreen.tsx` is shared by active authentication loading and the legacy splash; no fake percentage or added active-authentication delay. The product attribution remains. Telegram's native pre-webview appearance still requires separate BotFather configuration.
- Dashboard/Wallet show actual USDT units and a separately labelled indicative USD estimate from a public Kraken last trade. Refresh interval is 60 seconds, maximum accepted age 120 seconds, request timeout 8 seconds. Trade age and receipt age are checked independently. Failed/stale quotes do not become a $1 peg. The quote never controls settlement, fees, balances or limits.
- Telegram-bot, website, LinkedIn, Facebook, TikTok and YouTube templates reuse `manual_social_evidence`, private evidence submission and existing independent admin review/claim contracts. Opening a destination is not completion. New templates default to unavailable unless the connected server explicitly advertises them.
- `admin-tasks` validates destinations server-side and requires exact secret value `PAXI_EXTERNAL_TASK_REVIEW_ENABLED=true` for new-provider saves/activation. Browser capability claims cannot enable it. Deactivation remains possible while disabled. This is an administration rollout gate, **not a global runtime kill switch** for previously active tasks; any later rollback needs an explicit task/claim continuity plan.
- `supabase/repairs/external_task_review_targets.sql` is an **unapplied guarded proposal**, not an installed migration. It extends only the exact compatible provider CHECK after session approval to include the newly supported manual-review providers. URL validation never fetches destinations and is not a reputation/security certificate.
- `TELEGRAM_GROWTH_AND_SAFETY_20261204.md` provides a dated official-source review, honest positioning, opt-in discovery, retention/measurement definitions, a gated four-week experiment and launch decisions. Paid promotion remains held for policy review.

## Verification actually completed

The principal integrated run is `feature-followup-r4` under `/tmp/opencode/paxi-phase-a-20261202T090240Z/verify-logs/`:

| Check | Result / limits |
| --- | --- |
| App and Node TypeScript | Exit 0 |
| Full client Vitest | **35 files / 267 passed**, exit 0 |
| Recursive guarded Node suites | **41 files / 570 passed**, exit 0; includes new actual-handler validator/permission/capability/save-contract tests and six account-scoped badge lifecycle tests |
| Separate AI Vitest | **2 files / 22 passed**, exit 0; outside normal client discovery, no inference |
| Scoped AI Edge compilation | Exit 0 |
| Scoped task/helper and pool/helper Edge compilation | `node node_modules/typescript/bin/tsc -p tests/feature-followup/tsconfig.edge.json`, exit 0 with the offline guard. Compilation only, not native Deno or database acceptance |
| Source-presentation Chromium | **21 cases passed** at 320/390/1280px: launch, badges, fresh/stale wallet reference, disabled/enabled task templates and failed-preflight/one-shot/server-confirmed rewarded presentation |
| Separate synthetic build | Vite and server esbuild both exit 0; **65 public artifacts**, zero source drift. Existing repository `dist` and delivered ZIP preserved |

The focused 40 ad/quote tests overlap the 267 client tests; do not add them again. New external-task and badge Node counts overlap the 570. No result above is authenticated production, native SQL, actual provider or physical Telegram-device acceptance.

Integrated command:

```sh
node scripts/verify-phase-a.mjs --only=check,vitest,node,ai-vitest,ai-edge --prefix=feature-followup-r4 --owners-settled
```

The five r4 steps ran from **December 4, 2026, 01:21:55 to 01:28:02 UTC**, all with zero recorded input drift. Client/check input SHA-256: `47b52675e576476bd1ba37e882a0cc9464a6b964e0dc1c3c3b1b7038d4c48820`. Node/AI input SHA-256: `b945b7569b04011fa39e42444f3ca7f2ae4e467904d5ee1d9d3ead90a665f333`. The new scoped Edge tsconfig was subsequently added and compiled independently; it is an explicit verification-input delta, not an application change.

Browser report: `/tmp/opencode/paxi-feature-followup-browser-kbLgtx/report.json`; runner: `scripts/feature-followup-browser.mjs`. Services/quotes/accounts are explicitly synthetic and external application requests are blocked/intercepted. The report records actual presentation-source hashes and the runner hash. Representative 320px badges/ad-error/task-preview and 390px splash/wallet images were opened and inspected. This is not a full authenticated AppShell/safe-area/device test. A synthetic provider promise resolving non-valued cannot override the fixture's server response: credit remains server-only.

Build report: `/tmp/opencode/paxi-feature-followup-build-5gginw0v/build-report.json`; output has a `.invalid` backend and **must not be uploaded as production**. The new build was kept outside repository `dist` to preserve earlier exact-build evidence. Vite and esbuild used only installed tools, an explicit synthetic public configuration, no inherited credentials and the offline network guard. No exact-new-build authenticated navigation test is claimed; route source/export checks and the source-presentation fixture are separate evidence.

## Failed/interrupted evidence retained

- The initial Vitest command omitted `minWorkers`; the installed runner rejected conflicting thread limits before running tests.
- The first full baseline had three stale assertions: the Dashboard now has a compact badge link and external templates use unique template IDs. Expectations were updated to assert the requested placement/providers without changing reward checks.
- `feature-followup-r1` stopped on strict TypeScript diagnostics in newly added tests; non-null assertions were added only after explicit length assertions.
- `feature-followup-r2` completed typecheck, but the foreground tool timed out during buffered Vitest. No success is claimed for that interrupted Vitest. Process inspection confirmed no surviving verifier/test process before later runs.
- Focused guarded ad/quote regressions passed **40/40**. `feature-followup-r3` subsequently passed 267 client tests but failed ten Node tests: cross-VM object prototypes in one new assertion, old capability/route inventories and seven wallet fixtures missing quote imports. Test fixtures/contracts were corrected; no financial assertion or authorization boundary was relaxed. The later r4 run passed all 570.
- Browser attempt `/tmp/opencode/paxi-feature-followup-browser-WlCULX/` reproduced real clipped badge share labels at 320px. The responsive grid was fixed; the later 21-case run passed. Failed evidence was not overwritten.

## Release holds / remaining owner actions

1. **Policy first:** Telegram crypto/digital-goods rules and Ads restrictions need qualified review for PAXI's BSC/USDT, purchase, prize and incentivized-task flows. Do not silently migrate assets, rename away restrictions, remove features or change economics.
2. **Frontend/build identity:** confirm the actual hosting/upload destination and current phone build. No “Confirm and claim” source text was found, but an outdated deployment is not proven. Collect only redacted device/version/error/time evidence.
3. **Actual rewarded-ad acceptance:** verify the main zone/domain and server callback authentication/macros/valued-event behavior privately, on authorized devices. Test errors, no-fill, early close, delayed confirmation, account loss and reopening without client credit or replay.
4. **Automatic ads:** Monetag documents `inApp` as provider-managed autoplay. The existing scheduled path and shared lock do not establish cancellation of future SDK-managed shows. Review supported teardown/cancellation and observe account-switch/unmount/40-minute behavior before any all-formats no-loop claim. Do not invent an SDK cancellation API or silently remove the existing feature.
5. **External tasks:** owner-created isolated staging, exact deployed constraint/RPC/ACL/RLS inspection, native PostgreSQL 17+ acceptance, rollback/continuity and authenticated independent evidence-review/claim/replay/concurrency tests before matching schema/handler deployment and explicit enablement. Do not retry PostgreSQL under PRoot.
6. **Existing separate holds:** AI native quotas/ACLs/provider eligibility/private secret/permissions; recovery SQL-router-before-callback/provider qualification/three distinct shows/four recoveries per UTC month; transactional persistent-request-idempotent pool top-up; previously recorded mining/conversion/guild/mixed-asset issues. None is resolved by UI tests.

The owner-confirmed **2.00 USDT** minimum, configured fees/economics, balances, ledgers, progress, pools and credentials remain unchanged. The last completed production release is still the previously documented **32 security-only Edge Functions**; never bulk-deploy local functions or bulk-apply repair SQL.

The delivered `/sdcard/Download/PAXI-complete-source-20261203.zip` has **not** been refreshed. Its preserved original remains `/tmp/opencode/paxi-phase-a-20261202T090240Z/deliverables/PAXI-complete-source-20261203.zip`; this follow-up is newer local source, not a replacement release/archive.
