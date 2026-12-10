# Published PAXI visual regression — initial diagnosis

Date: 2026-08-14

The published hostname renders the React authentication surface and browser console is empty, so this is not a React startup crash. However, the rendered page is almost entirely unstyled: component borders span the viewport, typography is browser-default serif, and intended PAXI utility styles are absent.

This points to a Tailwind stylesheet-generation/import regression rather than a Telegram or Supabase runtime failure. The next diagnostic step is to validate the global CSS import and Tailwind v4/Vite configuration, then restore the intended compiled utility CSS without replacing application features.

## Source archive comparison

The supplied `paximini_referral_jackpot_marketplace_fixed.zip` extracts to a `paximini_fixed-1` application tree with 218 TypeScript/TSX files, 81 SQL migrations, and the expected referrals, jackpot, marketplace, Lucky Draw, Spin, wallet, and Telegram feature directories. Its referral, jackpot, marketplace, Lucky Draw, Spin, and wallet source directories are byte-for-byte identical to the current hosted project.

The only differences are the intentional hosting/security adaptations already applied in the active project: browser-safe public configuration, desktop Telegram Login Widget support, hardened Telegram initialization/authentication, adjusted admin login files, and the global stylesheet repair. Therefore this is the same authoritative user application base, not a different newer feature build that needs to overwrite the hosted project.

## Post-publish propagation check

The local preview has the corrected 73 KB Tailwind stylesheet and renders the preserved PAXI interface properly on both desktop and mobile. Immediately after the repair checkpoint was auto-published, the public hostname still served the previous 14 KB stylesheet and displayed the unstyled screen. The live hostname must be diagnosed for stale deployment assets or cache propagation before the repair is reported as live.

## Final live check

After deployment propagation completed, the public `paxilaunch-lpegalf7.manus.space` hostname rendered the restored PAXI styling correctly. The desktop screen preserves the original user-authored design and now displays the Telegram Login Widget button without the former red fallback error. Login initiation itself was not clicked because it would begin a third-party authentication flow requiring the account holder.

## Post-splash white-screen diagnosis

The `/splash` route mounted `SplashScreen` without its optional `onComplete` callback. At the end of the three-second animation, the component set itself invisible and returned `null`; because no route change occurred, the page was blank. The repair preserves the supplied splash UI and sends that standalone route to the existing `/dashboard` route after completion.

## Local repair verification

The repaired `/splash` route completed its timer and transitioned to the existing application flow rather than remaining blank. In a non-Telegram browser without an authenticated session, that flow correctly reaches the preserved authentication surface. The browser console reported no runtime exceptions during the transition.

## Published repair verification

The public `/splash` route was checked after the repair checkpoint deployed. It completed into the normal authentication surface rather than a white page, and the live browser console reported no client-side exceptions. The test did not authenticate because that requires the user's Telegram account, but it verifies the exact blank-after-splash failure is corrected in the live release.

## Native Telegram startup trigger

The active Mini App does not use the legacy standalone `/splash` route for its real login handoff. It mounts `AuthLoadingScreen`, authenticates with Telegram, and then opens the app shell. The previous raw-init-data helper only queried `initData.raw()`. During native SDK hydration that value can be unavailable momentarily even though Telegram has already supplied launch data, causing the session attempt to be treated as a browser login path after the splash. The helper now uses the installed SDK's canonical `retrieveRawInitData()` launch-parameter reader and falls back to Telegram's native `WebApp.initData`, while the gate detects native context independently. Server-side signature validation remains unchanged.

### Controlled native-context check

The local preview was opened with a harmless synthetic Telegram launch context. The app completed the PAXI splash and rendered the existing, styled Mini App sign-in failure surface after the deliberately invalid payload was rejected. It did not become white, and the browser console was clean. This validates the client-side native-context handoff and its handled-error route; a real signed Telegram payload is still required to complete authentication and enter the dashboard.

### Published release check

The public hostname was rechecked after the `f7dc8d0f` deployment propagated. It serves the preserved PAXI sign-in surface with no white startup state in the browser fallback and no browser console exceptions. Native Mini App session completion requires a live Telegram launch, which cannot be simulated with a valid signed payload outside the user's Telegram account.

### Confirmed authenticated-flow failures

The actual post-login startup path had two deterministic defects: `loadUserBootstrapData()` invoked `getMyProfile()` without importing it, causing a reference error as soon as a valid session was established; and the Telegram Edge Function returned a shortened, non-session response for active administrators, while the client unconditionally required a token hash. The native account supplied for launch is an administrator, so this branch is directly relevant. The repair imports the profile service, always returns a normal redeemable session for admins and players, and idempotently creates any wallet, XP, or trust rows missing from previously seeded users before app bootstrap.

The live handler performs the bootstrap provisioning directly through its service-role client so the immediate login repair does not depend on a database migration being applied with a separate database password. The accompanying migration remains available for a later database release, where it provides the same safeguard as a reusable database function.

### RLS reconciliation safeguard

The remaining high-probability native-only issue is stale `users.auth_user_id` data on the pre-seeded administrator profile. The prior handler only linked an identity when the stored field was empty. A stale value passes that condition but causes all RLS-scoped wallet, profile, and XP queries to return no rows immediately after sign-in. The login handler now unconditionally reconciles the profile to the deterministic identity generated for the validated Telegram user before issuing the session.

### Native render containment

The original application mounted no React error boundary around its authenticated component tree. Therefore, any exception from the first dashboard frame removed the entire React tree and left Telegram's native page background visible as a white screen. A PAXI-styled global error boundary now contains and logs only unhandled render failures; it does not alter normal UI or UX. The existing managed diagnostic collector can capture the redacted console event from a subsequent real launch.

### Controlled authenticated native-launch simulation — confirmed defect

The production cache-busting launch path was exercised in an isolated mobile browser context with a Telegram WebApp bridge and fully intercepted, synthetic Supabase sign-in and bootstrap responses. The app successfully routed from `/launch-49280689` to `/dashboard`, but the first dashboard frame raised `ReferenceError: useState is not defined`. The global error boundary then replaced the dashboard with its recovery surface; this is the direct technical cause behind the reported apparent post-splash blank state.

The exception came from `UserProfileCard`, the approved dashboard identity header. That component called both `useState` and `useEffect` without importing either React hook. Adding the missing hook import changes no markup, style, route, authentication behavior, or reward logic. A fresh development-bundle simulation reached the visible PAXI dashboard at `/dashboard`, rendered its portfolio, mining, rewards, quick-access, and navigation surfaces, and recorded no React render exception. The simulator artifacts are retained under `qa/simulations/` for the release record.
