# Comparison: authoritative Mini App archive vs active hosted project

The authoritative archive is `/home/ubuntu/upload/paximini_lucky_draw_spin_complete.zip`, extracted read-only at `/tmp/paximini_lucky_draw_spin_inspect/paximini_fixed-1`.

The archive contains the complete PAXI feature tree, including Lucky Draw and Spin Wheel routes, services, types, Supabase migrations/functions, and the original UI. It contains 81 migrations and 49 Edge Function entrypoints.

The active hosted project already matches the archive byte-for-byte for these key implementation files:

- `src/main.tsx`
- `src/app/router/AppRouter.tsx`
- `src/features/lucky-draw/pages/LuckyDrawPage.tsx`
- `src/features/spins/pages/SpinWheelPage.tsx`

The active hosted project has the same Lucky Draw and Spin feature tree counts as the archive. The active project differs mainly in authentication/configuration hardening: `AuthenticationPage.tsx` is intentionally different because desktop fallback and browser-safe auth handling were added. The active project also contains one extra marketplace/auth-related source file from hosting/security integration. No archive files have been overwritten during this inspection.

User constraint: do not redesign, simplify, or modify the real app unless explicitly requested. Before any further source change, ask whether to (a) restore the archive verbatim, or (b) keep the current feature-identical hosted tree and retain only the already-added auth/security hardening.
