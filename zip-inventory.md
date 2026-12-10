# Supplied PAXI implementation inventory

Source archive: `/home/ubuntu/upload/paximini_fixed-1.zip`
Extracted for inspection only at: `/tmp/paximini_fixed_inspect/paximini_fixed-1`

The archive contains a full React/Vite PAXI implementation, not a minimal landing page. It includes `src/features/admin`, referrals, mining, marketplace, rewards, notification, check-in, task, achievement, wallet, and other feature modules, plus a `supabase/` directory with approximately 81 SQL migration files and Edge Function/backend sources. The archive uses React 19, React Router DOM 7.5, TanStack Query, Zustand, Axios, Supabase JS, Telegram Apps SDK React, Zod, Vite, Tailwind 3, and TypeScript.

Notable admin service modules include airdrops, treasury, referrals, jackpot, teams, global settings, reward pools, audit logs, events, marketplace pricing, secret codes, broadcast, lucky draw, VIP pricing, mining, withdrawals, users, items, boosters, and spin rewards. The archive also contains migrations for universal rewards, ledger hash chain, mining, check-ins/tasks, spin wheel, mystery boxes, marketplace, XP/achievements, admin enhancements and permissions, notifications, ads, PAXI Shield, emergency controls, admin login, withdrawals/VIP purchases, boosters, seasonal wheels, secret codes, tokenomics, referrals, conversions, airdrops, leaderboards, events, VIP availability, reward rates, notifications, and seeded prizes.

The archive package scripts are `dev`, `build`, `preview`, `lint`, `lint:fix`, `format`, `format:check`, and `typecheck`. This archive must be treated as the source of truth. Any hosted-project changes should preserve its feature modules, routes, services, UI, and Supabase files; security hardening must be applied as a separate compatibility-preserving layer.
