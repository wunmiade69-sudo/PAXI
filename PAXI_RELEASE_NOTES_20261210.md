# PAXI Telegram Mini App — Wallet, Rewards, Tasks and Admin Release

**Release date:** 10 December 2026  
**Supabase project:** `adgfjjrcsutmezzlovad` — Paxi season 0  
**Frontend production domain:** https://paxi-lac.vercel.app  
**Git target:** `wunmiade69-sudo/PAXI`, branch `main`

## Delivered in this source package

### Wallet and dashboard UX

- Reduced the Wallet screen's first-view density. The in-app reward ledger is shown first; the self-custody BNB Smart Chain wallet opens from a collapsed section.
- The Wallet screen now explicitly distinguishes PAXI in-app reward balances from assets held at a BSC address.
- Added clearer Web3 terminology in the wallet guide: self-custody, BNB Smart Chain, BSC chain ID 56, BEP-20, recovery phrase, private key and on-chain assets.
- Kept the existing send/receive/signing code and separate reward ledger. No transaction execution architecture was replaced.
- Removed the hard-coded PAXI reference price of USD 0.008; no synthetic market value is shown.
- Reworked the Dashboard to prioritise the account overview, rewards, check-in and mining. Secondary progress, promotional, referral and help content is grouped in collapsed sections.
- Simplified the Rewards page labels and history presentation.

### Manual task review and Telegram bot verification

- Removed the environment-flag gate that prevented the manual-review providers from appearing in Task Management.
- The supported manual-review providers exposed by the admin task function are X, Reddit, Telegram bot, website, LinkedIn, Facebook, TikTok and YouTube.
- The existing private screenshot-evidence submission and administrator approval/rejection flow remains the completion authority for these manual missions.
- Tightened the approved destination URL validator to exact HTTPS provider hosts and path forms; unsafe schemes, host lookalikes, credentials, ports, fragments, invalid targets and unexpected Telegram start parameters fail closed.
- Telegram membership verification continues to use Telegram `getMe` and `getChatMember`, requires the PAXI bot to be an administrator in the target channel, and verifies the user's membership before the server completes the task.
- Opening a social or Telegram link does not itself complete a task or pay a reward.

### PAXI account lookup and reward allocation

- Added account lookup by Telegram ID, PAXI account UUID, username or name.
- Account records show PAXI account ID, Telegram identity, status and the in-app PTS, PAXI reward-unit and USDT balances.
- Added a two-step review/confirm flow to allocate rewards from an existing funded reward pool.
- The allocation path uses the canonical `grant_reward` ledger, decrements the funded pool, credits the recipient's in-app wallet and writes an administrator audit record. It does not directly update wallet balance columns.
- The operation validates administrator permissions, recipient existence and ban status, wallet existence, active pool and matching asset, remaining pool funds, amount precision, reason and idempotency key.
- Retries using the same idempotency key return the original allocation rather than double-crediting the account.

## Production backend deployment

The following Supabase Edge Functions were verified ACTIVE after deployment:

| Function | Version | JWT verification |
|---|---:|---|
| `admin-tasks` | 34 | Function validates its separate admin session |
| `admin-users` | 26 | Required |
| `admin-social-task-evidence` | 17 | Required |
| `submit-social-task-evidence` | 16 | Required |
| `verify-telegram-task` | 18 | Required |

The migration `20261210090000_admin_user_wallet_reward_grants.sql` is applied. `public.admin_user_reward_grants` has RLS enabled and no direct `anon` or `authenticated` table access. The `admin_grant_user_wallet_reward` RPC is executable by `service_role` only.

## Verification performed

- Backend-authorization Node test suite: **91 passed, 0 failed**.
- TypeScript syntax transpilation: **12 relevant TS/TSX files passed**, 0 syntax diagnostics.
- Production database permissions: verified direct table reads and direct RPC execution are denied to `anon` and `authenticated`; service-role access is allowed.
- No test allocation was issued and no real user balance was changed during this release work.

## Known production setup and rollout items

1. **Frontend has not been built, pushed or deployed yet.** The source package is prepared for the linked GitHub repository. The Vercel project is configured for Vite, Node 24, `pnpm install --no-frozen-lockfile`, `pnpm run build` and `dist/public`; the production Supabase browser environment variables have already been configured.
2. **Dependency lockfile needs regeneration.** `package.json` includes `ethers@6.17.0`, but the current `pnpm-lock.yaml` does not yet contain an ethers entry. This runtime could not download pnpm because the npm registry DNS lookup failed (`EAI_AGAIN registry.npmjs.org`). Run `pnpm install --no-frozen-lockfile` from the project root in Termux or another network-enabled environment and include the resulting lockfile in the GitHub commit.
3. **Full frontend typecheck and build are not verified.** The full `pnpm check`, `pnpm test` and `pnpm build` commands remain to be run after dependencies are installed. Syntax transpilation is not a substitute for these checks.
4. **Manual review missions are not configured in the production task catalogue.** The production query currently returns zero manual-review tasks and zero evidence submissions. After the frontend is deployed, use Admin → Tasks to create each mission with its real official provider URL, target identifier, instructions, funded reward configuration and pool, then test with a non-admin user before activating it. No social URLs or task rewards were invented in this release.
5. **Telegram channel bot permission still needs a live acceptance test.** Two active membership tasks currently point to the same PAXI Telegram channel (`https://t.me/paxiofficial`) but have different rewards. They were preserved. The live bot token and bot-admin role were not independently verified from this session; the functions enforce these requirements when an admin activates a task and when a user verifies membership.
6. **Reward allocation is an in-app ledger credit, not an on-chain airdrop.** The admin allocation form supports PTS, PAXI reward units and in-app USDT from funded pools. Sending BEP-20 tokens to users' external addresses would require a separately approved on-chain distribution process, address validation, treasury/gas controls and transaction reconciliation.
7. **Administrator permissions are intentional.** Only an admin role with both `users.view` and `reward_pools.edit` can view the allocation catalogue and grant rewards. The live role matrix shows two active Super Admin assignments with both permissions. No admin roles were altered.
8. **Physical Telegram Android WebView checks remain.** Test the Wallet and Dashboard at 360px, 390px and 412px, then exercise wallet creation/import, receive, send, transaction receipts, manual evidence submission, review, account lookup and a small approved in-app reward allocation using a designated test account.

## GitHub and Vercel release sequence

The correct connected repository is `https://github.com/wunmiade69-sudo/PAXI` (`main`). The repository currently contains an earlier `PAXI.zip`; it is not the separate scaffolding repository `Paxi-miniapp`.

After downloading this package, extract it over a fresh clone of `wunmiade69-sudo/PAXI`, preserve or remove the old upload as a backup, then run:

```bash
corepack enable
corepack prepare pnpm@10.4.1 --activate
pnpm install --no-frozen-lockfile
pnpm check
pnpm test
pnpm test:phase-a
pnpm build
```

Only after the commands succeed:

```bash
git add -A
git commit -m "PAXI wallet UX, task review and admin reward allocation"
git push origin main
```

The existing Vercel Git connection should build the production branch and update `https://paxi-lac.vercel.app` after a successful deployment. Verify the resulting Vercel deployment state and commit SHA before announcing the frontend release.
