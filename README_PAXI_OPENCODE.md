# PAXI Pay — OpenCode skills and setup

This pack adds **project-local instructions only**. It does not change PAXI application source code, dependencies, Supabase, or live configuration.

## Install in normal Termux

Extract this archive into the root of the PAXI project (the directory that contains `package.json`):

```bash
cd ~/paxi-review
unzip -o ~/storage/downloads/PAXI_OpenCode_Skills.zip -d .
```

Check the skills were copied:

```bash
find .opencode/skills -name SKILL.md -print
```

OpenCode discovers project skills under `.opencode/skills/<skill-id>/SKILL.md`. To load one explicitly, mention it as `@paxi-project-safety`, `@paxi-telegram-miniapp`, `@paxi-bsc-web3`, `@paxi-mining-economy`, `@paxi-visual-design`, `@paxi-admin-ai`, or `@paxi-task-management` in your OpenCode prompt. If a skill does not appear, check OpenCode's `skill` permission and the installed version's current documentation.

## Recommended first prompt

Open `PAXI_CODE_REVIEW_AND_OPENCODE_PLAN.md`, then give OpenCode the full contents of `PAXI_OPENCODE_IMPLEMENTATION_BRIEF.md`. Ask it to **produce a plan first** and wait for your approval before it changes files. Work phase by phase, starting with security corrections.

## Ground rules

- Work on a backup or Git branch. Inspect `git status` before editing and preserve existing user changes.
- Never deploy, apply live migrations, edit Supabase secrets, or touch production balances without separate explicit approval.
- Never print or commit tokens, private keys, passwords, service-role keys, or raw user evidence. The supplied source archive contains two Telegram-bot-token-looking strings in `qa/PAXI_Launch_Readiness_Review.md`; treat them as exposed until verified and rotated.
- The PAXI in-app mining timer is not BSC proof-of-work mining. BNB Smart Chain uses PoSA consensus with validators; do not describe ordinary PAXI reward accrual as mining BSC blocks.
- BSC deposits are designed as exact-amount, receipt-verified, pending/manual-review deposits. Do not add automatic balance credit or change settlement rules as part of UI work.
