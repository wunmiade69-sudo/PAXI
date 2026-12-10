# Local Phase A regressions

These dependency-free Node tests run real public-env/admin-session code and
isolated Edge handlers with query doubles. They do **not** establish Deno,
PostgREST, database ACL, browser, Telegram, or financial acceptance. Type stripping
is not a TypeScript typecheck.

From the repository root with Node 22.13 or newer:

```sh
node --experimental-strip-types --experimental-vm-modules --test tests/phase-a/*.test.mjs
```

## Offline verification with installed dependencies

Use only the existing lockfile-pinned dependencies; installing them requires owner
approval. The approved initial installation is frozen and skips lifecycle scripts:

```sh
corepack pnpm install --frozen-lockfile --ignore-scripts
```

For check/test/build, start with a clean environment and an explicit synthetic
local target. The guard is opt-in and blocks Node fetch, WebSocket, HTTP(S), HTTP/2,
TCP/TLS, UDP, and DNS APIs, including loopback connections. Unix-domain IPC remains
available for tooling. It is **not an OS sandbox**: native programs and deliberately
bypassing code are outside its protection. Do not use real backend credentials or
start application servers to verify an offline build.

Example (replace the last argument with `test` or `build` for the other commands):

```sh
env -i HOME="$HOME" PATH="$PATH" COREPACK_ENABLE_NETWORK=0 \
  NODE_OPTIONS="--require=$PWD/scripts/offline-network-guard.cjs" \
  VITE_APP_ENV=development \
  VITE_SUPABASE_URL=http://127.0.0.1:54321 \
  VITE_API_BASE_URL=http://127.0.0.1:54321/functions/v1 \
  VITE_SUPABASE_ANON_KEY=sb_publishable_offlineverification \
  VITE_TELEGRAM_BOT_USERNAME=PaxiOfflineBot \
  corepack pnpm check
```

Do not weaken typechecking or substitute source-text assertions for an actual
compiler/test/build run. Report the real failing commands, diagnostics, and any
network-guard or native-binary limitations.
