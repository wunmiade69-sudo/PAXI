# Offline UI verification — December 3, 2026

## Outcome and scope

Actual Chromium (`Chrome/156.0.8078.79`) checked widths **320, 390 and 1280 CSS px**, each at 844px height and with a separate 480px-high safe-area simulation. Browser assertions passed for the handed-over build's **real unauthenticated page** and for a **synthetic source-component shell fixture**. These are separate acceptance scopes, not authenticated feature acceptance.

One demonstrated regression was fixed: the navigation label **Rewards** broke before its last letter at 320px. The only application-code change made by this continuation is `px-1` → `px-0.5` on links in `client/src/shared/layouts/BottomNavigation.tsx`. This preserves the established UI and 56px-high navigation targets. All five labels now occupy one 16px line at the tested default text size. No global typography, authentication logic, economy, check-in, admin, package or configuration changes were made by this continuation. All existing uncommitted work was preserved.

## Build identity: real unauthenticated app

The build agent supplied the build completed at **2026-12-03T04:18:59.167Z**; its provisional scope is documented in `VERIFICATION_RESULTS_20261203.md`. Both supplied hashes were independently matched before opening it:

| File | SHA-256 |
| --- | --- |
| `dist/public/index.html` | `debfe4d76cd6eabf8fc0de3ade21342af3f9a7ec426a117662de3877c9c86995` |
| `dist/public/assets/index-BlS-I65w.js` | `b24c7b23adcc0db2f5afd117ac1ca281376f75722cb6042fab9a6f09b6be9cb7` |

The smoke script also hashed every served build file before and after the run; its aggregate manifest hash was unchanged: `50ecc00517f57cbe2d9ac8a68e672e1c2ffab980814e3000506b71339e533748`.

**Important:** this build predates the one-line navigation-padding fix above. Its unauthenticated-page results remain useful, but it does not validate a newly rebuilt navigation bundle or arbitrary later source changes. This agent did not run a competing build.

## Browser evidence and geometry

Full machine-readable manifests, geometry, focus state, media-query results and screenshot paths are retained **outside the repository**:

- Built authentication: `/tmp/opencode/paxi-browser-smoke-lAZv5X/report.json`.
- Source shell after the fix: `/tmp/opencode/paxi-browser-smoke-dTJTlD/report.json`.
- Source shell before the fix: `/tmp/opencode/paxi-browser-smoke-c28vJo/report.json`.

The post-fix source run's before/after client-content aggregate SHA-256 was unchanged: `6151d0a41d8ef2cc62950b627a127b196d5c0d0f4aa887a1c5f14e12c42153fe`. The report contains the individual client-file hashes. Its `BottomNavigation.tsx` hash is `91a1290b748f8c532807256c39a07975a1675fc1333f2ba5a36de92a5851ef5d`.

### Built authentication, viewport height 844px

| Width | Root scroll width | Telegram link target | Disclosure target | Footer vertical range |
| ---: | ---: | ---: | ---: | ---: |
| 320 | 320 | 280 × 48 | 280 × 44 | 764–844 |
| 390 | 390 | 344 × 48 | 344 × 44 | 764–844 |
| 1280 | 1280 | 344 × 48 | 344 × 44 | 764–844 |

All measurements are CSS pixels. The exact product attribution appeared once. No horizontal document/root overflow or error boundary appeared. Tab reached the Telegram link, then the disclosure with a visible solid 2px outline. A real CDP keyboard Enter action opened the disclosure; no external sign-in action was clicked.

### Source shell fixture after the fix, viewport height 844px

The fixture mounts existing `AppShell`, `TopHeader`, `BottomNavigation`, `BrandFooter`, `Button`, `Card` and `CardTitle` components with synthetic prose and controls. It does **not** mount an authenticated account or assert real page data. The fixture integration adapters are idle/no-op (account/ad calls throw); it does not create a successful login, session, signed Telegram data, mock balance or backend response.

| Width | Shell scroll-region bottom | Scrolled footer bottom | Navigation vertical range | Navigation link target |
| ---: | ---: | ---: | ---: | ---: |
| 320 | 779 | 778.75 | 779–844 | ≈57.6 × 56 |
| 390 | 779 | 779 | 779–844 | ≈71.6 × 56 |
| 1280 | 779 | 778.5 | 779–844 | ≈143.6 × 56 |

The desktop inner shell was centered at x=257 with a 766px-wide navigation row. Scrollbars account for the narrower footer content box. The footer remained reachable above, not under, the navigation. Header icon controls were 44 × 44; the fixture input and shared buttons were at least 44px high. There was no horizontal document/root/scroll-region overflow.

At all three widths, keyboard focus traversed **Go back → Fixture notifications → Local fixture note → Fixture action → Home → Mining → Rewards → Wallet → Me** with visible outlines; the disabled loading button was skipped. Enter on Wallet changed the fixture's memory-router destination and `aria-current="page"` to Wallet. Chromium's accessibility tree exposed the heading, main and footer landmarks, plus the named **Main navigation** landmark. This is keyboard/semantics checking, not a complete screen-reader or WCAG audit.

### Reduced motion and safe-area simulation

- CDP actually emulated `prefers-reduced-motion: reduce`. Computed animation and transition durations were `1e-05s`, with one animation iteration. Authentication checks inspected its action link; fixture checks inspected the loading spinner.
- The safe-area pass explicitly set Telegram content-safe variables to **28px top / 34px bottom** and shrank viewport height to **480px**.
- In the source fixture at every width, the header computed 28px top padding; navigation computed 34px bottom padding and occupied y=381–480. The scrolled footer remained above y=381.
- On built authentication, the scrolled footer ended at y=445.5 (320/390px) or y=446 (1280px), leaving the simulated bottom inset.
- These are browser simulations, **not** actual Telegram device, iOS notch, software-keyboard or landscape acceptance tests.

## Screenshots inspected

The following actual PNGs were opened for visual inspection. Reports list the remaining saved screenshots for each width/state.

| Screenshot | SHA-256 |
| --- | --- |
| `/tmp/opencode/paxi-browser-smoke-c28vJo/shell-fixture-320.png` — before, broken Rewards label | `e90603139ca55ea063a2a9de74d2117ad4a97dd70dcc53453eebbbce877f2984` |
| `/tmp/opencode/paxi-browser-smoke-dTJTlD/shell-fixture-320.png` — after, all labels on one line | `548940974d36139b8b8501ca1c27179d20b9d96499f9500788168874e7bb3c47` |
| `/tmp/opencode/paxi-browser-smoke-dTJTlD/shell-fixture-390-footer.png` — attribution clearance and focused Me link | `1e1e4084c900d94925a453ef66f87cebafd03f4dcb23c6ae4dbb81d976c8ee1b` |
| `/tmp/opencode/paxi-browser-smoke-dTJTlD/shell-fixture-1280-safe-area-480h.png` — resized shell and bottom inset | `cf1bd59fe6439976511ca423bcf39fb8e138eb3bf008ea1c19fb5657c79adf23` |
| `/tmp/opencode/paxi-browser-smoke-lAZv5X/auth-390-expanded.png` — keyboard-opened disclosure and focus | `142927dbf3092f8ded083653bd16ede37381bbf9b94e902cdb0eb357e2d6a429` |
| `/tmp/opencode/paxi-browser-smoke-lAZv5X/auth-1280.png` — desktop authentication layout | `9652c4fafd96bf1a755e68946865e4c8736820c81eba55a7d99cd3b4ec35dc55` |

Also inspected: `/tmp/opencode/paxi-browser-smoke-lAZv5X/auth-320-safe-area-480h.png` and the initial built-auth 320px capture in `/tmp/opencode/paxi-browser-smoke-9he6C8/auth-320.png`.

## Reproduction and actual command outcomes

Run from `/tmp/opencode/paxi-phase-a-20261202T090240Z/work`, using the already-installed dependencies and `/usr/bin/chromium`:

```sh
# Tests only the existing build; records exact input hashes, never asserts freshness.
node scripts/browser-smoke.mjs

# Tests the labelled shared-source fixture, without reading repository dotenv/config.
node scripts/browser-smoke.mjs --source

# Server lifecycle only; does not repeat completed browser checks.
node scripts/browser-smoke.mjs --source --teardown-only
```

- Built authentication command: **exit 0**, three widths passed; report `lAZv5X` above.
- First completed source geometry run: **exit 0**; its saved screenshot revealed the label wrap that prompted the targeted fix.
- Post-fix source command: all three width/keyboard/safe-area/reduced-motion assertions completed, stable input hashes were verified, and the **PASS report and nine screenshots were written**. The command then lingered after browser/server/profile cleanup and was terminated by the 120-second shell timeout (**exit 143**). Do not represent that invocation itself as exit 0.
- Final harness-only hardening adds an explicit CLI exit after awaited cleanup/evidence writes, to avoid retained native watcher handles in this host, and normalizes absolute Vite alias matching for inert fixture adapters. `node --check scripts/browser-smoke.mjs` and the separate `--source --teardown-only` probe both **exited 0**. Completed browser checks were not repeated after that harness hardening; the latest script's full source-mode exit status is therefore not independently re-demonstrated.
- `git diff --check -- scripts/browser-smoke.mjs client/src/shared/layouts/BottomNavigation.tsx`: **exit 0**.
- Earlier interrupted attempts retained failure evidence rather than deleting screenshots. Harness issues corrected included early navigation reads and providing Enter's character payload to CDP; these were not application regressions.
- Full tests, typecheck and production build remain the build/test agent's responsibility; this continuation did not rerun or claim them.

## Network restrictions and limits

Browser application requests were intercepted before navigation and denied unless they belonged to the exact loopback server origin (or inline data/blob content). A dead loopback proxy and failed external DNS resolution backed up interception. Source Vite bound only to loopback, disabled HMR, used an external temporary cache and an explicit synthetic `.invalid` backend target/public marker. Repository dotenv files and Vite configuration were not loaded in source mode. No dependencies were installed.

The built-auth report records blocked attempts to `https://fonts.googleapis.com` and `https://telegram.org`; no external widget or font responses were allowed. The source report recorded no external request attempts. Both completed browser reports contain **zero uncaught runtime exceptions**.

Screenshots therefore use locally available fallback fonts. Actual downloaded IBM Plex Sans/Space Grotesk metrics, Telegram widget rendering/sign-in, real authenticated player routes, all admin routes, complete contrast/screen-reader audits, 200% text zoom and physical-device behavior remain **unverified**. No credential bypass, production requests, financial/reward/ad actions, migrations, live changes or deployment were performed.
