# Hosted Browser QA Findings

Date: 2026-08-14

The hosted `/auth` page renders successfully in a standard browser after the Telegram SDK guard was added. There is no blank screen and the browser console has no runtime output/errors during the check. The Telegram Login Widget script is present for `PaxiWeb3Bot`, and `window.onTelegramAuth` is installed as a function, so the callback path is wired.

The widget itself displays `Bot domain invalid` for the temporary Manus preview hostname `3000-i2nd47f4qnaxttg9bgq7e-98722ab4.us4.manus.computer`. This is a Telegram configuration prerequisite, not a React crash: the exact final published host must be registered in BotFather under the bot's Login Widget domains before desktop login can complete.

Opening `/dashboard` without a session correctly redirected to `/auth`, confirming the client route guard is active. The browser preview therefore validates rendering and unauthenticated routing, but it cannot complete a real Telegram login until the public production hostname is registered and the Supabase Edge Function/backend is deployed and reachable.

## Recovery pass

After restarting the dev server, the preview responded with HTTP 200 and rendered the PAXI auth route. The corrected auth panel now explicitly says that desktop access is waiting for the final host, explains the BotFather Login Widget requirement, and links to `PaxiWeb3Bot` instead of leaving users with an unexplained blank widget. The browser console remains free of runtime errors.

The `/dashboard` route still resolves to `/auth` for unauthenticated users. Mobile full-page captures at 375px show the notice, link, auth card, command rail, and footer stacked without horizontal overflow. The remaining reason desktop sign-in cannot complete in the temporary preview is Telegram's `Bot domain invalid` response for the temporary Manus hostname; this must be resolved after publishing by registering the final public hostname in BotFather. A real session also requires the Supabase Edge Function `telegram-auth` and its server-side secrets to be deployed in the configured Supabase project.


## Complete-loading recovery

A clean navigation to the preview root (`/`) reproduced the user's report: the browser showed a white empty viewport while `/auth` itself rendered. The root cause was the AuthGate startup surface using `h-full` without a parent height, so the unauthenticated root state collapsed visually before its redirect to `/auth`. The startup screen now uses viewport-minimum height. After the fix, navigating to `/` automatically resolved to `/auth` and rendered the PAXI authentication surface with no blank state.


## Publish-candidate verification

The root URL now redirects to `/auth` and renders the same working authentication surface. A direct visit to `/dashboard` also redirects to `/auth`. The production TypeScript check and Vite/esbuild build both pass; the only build message is the existing non-blocking large-chunk advisory. Full-page mobile captures at 375px for `/`, `/auth`, and `/dashboard` all render the stacked PAXI screen without blank states or horizontal overflow.


## Published-domain failure and fix

A clean navigation to the live public domain `https://paxilaunch-lpegalf7.manus.space/` reproduced the user’s blank page. Headless Chromium captured the actual runtime error: `Missing or invalid environment variables. Check your .env.local against .env.example.` from the bundled `client/src/config/env.ts`. The published static host does not inject the local `.env.local` file, so the module threw before React mounted and left `#root` empty.

The environment loader now uses the configured public Supabase URL, publishable key, Supabase Functions base URL, BSC defaults, and Telegram bot username as browser-safe fallbacks, while retaining any valid Vite-provided public values. It no longer throws at module load, and it never includes a service-role key or bot token. The internal preview was reloaded after the fix and successfully rendered `/auth` from the root redirect; TypeScript and production build both pass.
