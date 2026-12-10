# PAXI Launch — Design Direction

## Three stylistic approaches

### Theme Name: Telegram-native dark console
Very dark, compact, tactile, and operational, with Telegram blue used as the action color and warm gold reserved for PAXI value moments. The interface should feel like a focused Mini App rather than a generic crypto dashboard.

**Probability:** 0.06

### Theme Name: Arctic exchange
A light, quiet financial interface with icy surfaces, fine rules, and restrained blue accents. The emotional intent is trust, clarity, and calm while keeping game mechanics secondary.

**Probability:** 0.04

### Theme Name: Signal & ember
A dark interface with strong coral-orange signal marks, expressive data blocks, and energetic motion. It turns reward collection into a visible moment of momentum without relying on neon effects.

**Probability:** 0.08

## Chosen approach: Telegram-native dark console

### Design Movement
A contemporary **mobile operating console** influenced by Telegram's dense native surfaces, handheld finance tools, and editorial information design. It should feel compact on a phone, deliberate on desktop, and immediately legible in either Telegram theme.

### Core Principles
1. **Native density:** information is grouped into purposeful cards with clear scan paths, not endless empty dashboard grids.
2. **Trust before spectacle:** balances, transaction states, fees, and permissions use calm contrast and explicit labels.
3. **One bright action:** Telegram blue owns interactive affordances; PAXI gold marks value, rewards, and progress.
4. **Responsive by default:** the narrow layout is the source of truth, while desktop expands into a two-column work surface.

### Color Philosophy
The base is a blue-black graphite that mirrors Telegram's dark surfaces without copying them. Telegram blue signals safe interaction and navigation. PAXI gold is used sparingly for earned value, never as a decorative gradient. Muted ice-gray provides hierarchy; error red is reserved for risk and failed transactions.

### Layout Paradigm
Use a **stacked command rail**: top-level identity and wallet summary first, a horizontal action rail second, and page-specific detail below. On wide screens the rail becomes a compact left navigation with a generous work surface. Avoid centered hero layouts; anchor key balances and actions to the edges of the visual field.

### Signature Elements
- Thin blue route indicator paired with a warm gold value marker.
- Compact status chips with explicit states: pending, confirmed, paused, or needs action.
- A subtle radial grid texture behind the wallet summary, kept below text contrast thresholds.

### Interaction Philosophy
Every action should explain its consequence. Buttons use a short pressed state, haptics inside Telegram, and a toast for asynchronous outcomes. Destructive actions require an explicit second step. Empty states always include the next useful action.

### Animation
Use 120–180ms ease-out transitions for buttons, tabs, and drawers. Stagger data-card entrance by 40ms only on first load. Use shimmer skeletons for remote data, not spinners alone. Reward moments may use a 240ms gold highlight, while `prefers-reduced-motion` disables non-essential transforms.

### Typography System
Use **Space Grotesk** for balances, headings, and navigation labels; use **IBM Plex Sans** for body copy, form labels, and operational metadata. Headings are tight and semibold, balances are tabular and slightly tracked, and helper text is never smaller than 12px.

### Brand Essence
PAXI is a Telegram-native rewards console for users who want mining, deposits, and marketplace actions in one compact place—clearer than a trading terminal and more useful than a passive points app.

**Personality:** precise, energetic, dependable.

### Brand Voice
Headlines are concise and active. CTAs state the action and outcome. Microcopy is calm, specific, and never makes financial promises.

- “Put your balance to work.”
- “Paste the hash. We’ll verify the chain.”

### Wordmark & Logo
The mark is a compact circular **P** built from two offset arcs: one Telegram-blue outer arc for the network and one PAXI-gold inner arc for earned value. The wordmark uses a custom geometric treatment with a clipped crossbar in the A; no default text logo should be used as the brand mark.

### Signature Brand Color
**PAXI Gold — `#F5C451`**. It is ownable because it appears only where the product communicates earned value, progress, or treasury confidence.

## Style Decisions
- Unauthenticated screens are compact access consoles: identity state, access requirement, and next safe action take visual priority over marketing copy.
- Display headlines use Space Grotesk with operational restraint; avoid oversized promotional hero typography.
- The thin blue route indicator and PAXI Gold value marker form a repeatable system across screens.
- The first hosted version prioritizes a polished authenticated app shell and graceful configuration errors over placeholder financial data.
- Secrets remain server-side; only the Supabase project URL and publishable key are client-safe.
- No deposit or withdrawal claim is presented as confirmed until the backend returns an explicit verified status.

## File-level reminder
Every new page/component should preserve the Telegram-native dark console: graphite surfaces, Telegram blue actions, PAXI gold value markers, compact status chips, and mobile-first composition.

## Launch validation
- Validate the app with an empty/missing Supabase configuration before any authenticated UI is shown.
- Validate the app with a real Supabase URL and publishable key after migrations are applied.
- Confirm no service-role key or Telegram bot token is shipped to the browser bundle.
- Verify mobile viewport, desktop viewport, keyboard focus, and reduced motion.

**Chosen question:** Does this choice reinforce or dilute the Telegram-native dark console?

## Assets plan
- A single PAXI mark/logo for the shell and favicon.
- One restrained graphite-and-blue abstract texture for the wallet header.
- No repeated hero art across functional screens; data UI remains the visual focus.

## Sources
- Telegram Mini Apps documentation: https://core.telegram.org/bots/webapps
- Supabase JavaScript client documentation: https://supabase.com/docs/reference/javascript/introduction
- Supabase Row Level Security documentation: https://supabase.com/docs/guides/database/postgres/row-level-security
- Vercel environment variables documentation: https://vercel.com/docs/environment-variables
- BNB Smart Chain documentation: https://docs.bnbchain.org/
- Telegram Login Widget documentation: https://core.telegram.org/widgets/login

## Implementation notes
- This file is the source of truth for the hosted frontend styling.
- Backend schema, Edge Functions, RLS, and secret rotation are documented in the imported PAXI project and remain outside this frontend scaffold.
- The hosted frontend must not make unauthenticated assumptions about balances, admin privileges, or completed deposits.

## User-facing launch status
- Frontend hosting project initialized.
- Supabase credentials provided by the user, but exposed service-role and bot credentials must be rotated before production use.
- Backend migration and function deployment require the user to run Supabase CLI commands from the project archive or connect the repository to their Supabase workflow.

## Design implementation summary
The hosted app will use an asymmetric command rail, not a generic centered landing page. The authenticated workspace will combine a compact desktop sidebar with a mobile bottom rail, keep the wallet summary visually dominant, and use clear empty/error/loading states for all remote surfaces.

## Maintenance
When making future UI changes, update this file if the palette, layout paradigm, typography, or interaction philosophy changes.

## Accessibility
Use semantic landmarks, visible focus rings, minimum 44px touch targets, text labels alongside icon-only actions, and color plus text for state communication.

## Responsive behavior
- 320–639px: single-column cards and bottom navigation.
- 640–1023px: two-column content where it improves scanability.
- 1024px and wider: left rail plus main work surface; no card wider than the readable content measure.

## Production copy rules
- Do not invent customer reviews, ratings, or testimonials.
- Do not display a wallet address until it comes from configured environment/global settings.
- Do not imply that a deposit is credited until a server-side verification response exists.
- Display fees before withdrawal submission.

## Open operational inputs
- Rotated Telegram bot token.
- Rotated Supabase service-role key.
- BscScan API key, if deposit verification is enabled.
- Treasury/deposit addresses configured through Supabase admin settings.
- Final Telegram Web App URL.

## Final quality bar
The product should feel like a small, serious control surface: fast to scan, difficult to misunderstand, and comfortable to use one-handed inside Telegram.

## Release checklist
- [ ] Supabase migrations applied in order.
- [ ] RLS policies verified in the Supabase dashboard.
- [ ] Edge Functions deployed and secrets set.
- [ ] Admin Telegram ID added through a secure SQL path.
- [ ] Frontend environment variables set in hosting.
- [ ] Telegram Web App URL configured in BotFather.
- [ ] Deposit verification tested with a known testnet transaction.
- [ ] Withdrawal minimum and fee confirmed in backend logic.
- [ ] No secrets present in the client bundle.
- [ ] Error, empty, and maintenance states verified.

## Delivery note
The hosted frontend preview is a presentation and integration shell until the user's rotated backend secrets, migrations, and Edge Functions are deployed to Supabase. It should not be advertised as a live financial system before those checks pass.

## End
PAXI's launch direction is: clear, compact, Telegram-native, and explicit about the state of money.

## Additional component guidance
- Use cards with one primary action; avoid multiple competing call-to-action colors.
- Use monospace only for hashes, wallet addresses, and technical IDs.
- Keep admin tables usable on mobile with stacked rows or horizontal overflow and visible labels.
- Prefer `aria-live` for async verification outcomes.

## Final chosen direction
**Telegram-native dark console.**

## Brand tokens
- Graphite: `#10151D`
- Surface: `#17202B`
- Surface raised: `#1E2B38`
- Telegram blue: `#2AABEE`
- PAXI gold: `#F5C451`
- Ink: `#F3F7FA`
- Muted: `#9AA9B8`
- Danger: `#FF6B6B`
- Success: `#43D17A`

## Review rule
If an element is attractive but weakens legibility, security, or one-handed operation, remove it.

## One-line prompt for future work
“Build a compact Telegram-native control surface with graphite depth, Telegram-blue actions, PAXI-gold value markers, explicit states, and mobile-first ergonomics.”

## End of style brief

> The best launch UI is not the loudest one; it is the one users understand before they can misunderstand it.

## File reminder
At the top of every new CSS/component/page file, include a short comment linking the implementation back to this chosen direction.

## Completion criterion
A first-time user can authenticate, identify their balance, understand what is pending, and find the next safe action on both phone and desktop.

## Privacy criterion
No location permission or unnecessary personal data is requested by the hosted frontend.

## Security criterion
Never expose `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `BSCSCAN_API_KEY`, or private wallet keys to Vite client environment variables.

## Data criterion
Loading and empty states are explicit; failures provide retry guidance rather than silently displaying mock balances.

## Typography criterion
Use Space Grotesk for display hierarchy and IBM Plex Sans for operational copy; avoid default Inter-only styling.

## Layout criterion
Wallet first, action rail second, operational details third. On desktop, use a rail plus work surface; on mobile, use a bottom rail.

## Motion criterion
Motion confirms state changes; it never hides financial status.

## Copy criterion
Prefer “Verify transaction” over “Submit”, “Available balance” over “Balance”, and “Pending review” over “Processing”.

## Testing criterion
Test 320px, 375px, 768px, 1024px, and 1440px widths.

## Handoff criterion
Document exactly which steps remain for the user after the frontend checkpoint is delivered.

## Final status
This design brief is complete and approved for implementation.

## Appendix
The original PAXI codebase remains the functional source archive. The hosted frontend should preserve its routes and services when migrated, while the hosted project remains frontend-only as required by the static hosting template.

## Closing
PAXI should feel like a reliable instrument, not an ad wall.

## Chosen approach reaffirmed
Telegram-native dark console.

## End of document


## Style Decisions — Recovery pass
- The desktop authentication surface must never rely on a third-party widget to explain its own failure. When the host is local or temporary, PAXI shows the missing BotFather prerequisite and a direct Telegram route.
- Access copy uses consequence-led language: “Verify Telegram session” and “the Telegram identity that owns your reward ledger,” rather than generic sign-in wording.

## Style Decisions — Dashboard polish
- Preserve the approved Telegram-native dark console, but use a clearer ledger stack: account identity, portfolio value, daily momentum, then launchpad actions.
- Wallet amounts use compact, tabular values: an empty balance is `0` or `$0`, never padded as `0.00000000`.
- Gold remains the value signal; violet identifies PAXI assets and green identifies USDT. Cards use restrained depth and fine rules rather than new imagery or a changed navigation model.
- The verified-ad card states the daily availability in factual copy and remains dependent on server confirmation.

## Style Decisions — Identity header refinement
- The greeting is device-local and time-aware: “Good morning,” “Good afternoon,” or “Good evening” follows the user’s Telegram/device time zone and refreshes at the next day-part boundary.
- The dashboard identity area is a compact account-status rail, not a loose collection of avatar, bell, and streak widgets. It emphasizes identity, Level, XP progress, and check-in momentum with clear labels and fine gold/blue signal details.
- Zero values are quiet operational states: use `0`, `$0`, and `0 XP`; preserve fractional precision only when an amount is materially non-zero.

## Style Decisions — Secured console refinement
- Every protected route uses the same Telegram verification posture while declaring its own operational signal, such as a settlement, reward, inventory, or invite route.
- The PAXI circular mark is paired with a deliberately spaced geometric wordmark treatment; the gold `X` signals earned value and prevents the access shell from reading as a generic login card.
- Blue route rails and gold value markers are structural cues in the access header and status rows, not isolated decorative dots.

## Style Decisions — Mission and control refinement
- Protected access shells share one compact PAXI command-console structure, but route identity must be unmistakable: missions foreground verification and progress, account screens foreground the reward ledger, and administrator screens foreground permissions and treasury consequences.
- Headings, chips, labels, and operational copy use restrained Space Grotesk/IBM Plex Sans hierarchy rather than decorative display emphasis.
- The geometric PAXI lockup is a recurring identity asset: a clipped-A wordmark paired with a gold X, never plain letterspaced text alone.
- Gold is reserved for earned value, secured permissions, and confirmed reward/progress signals; Telegram blue owns safe actions and navigation.
- Administrator access uses a dense command-surface sequence—identity, permission state, consequence, and safe next action—rather than a generic isolated login-card layout.

## Style Decisions — Operational route identity
- Every secured access shell names its active operational context in the header, route chip, verification stack, and desktop fallback; generic “Player console” language is not used for account, wallet, membership, rank, team, reward, or invite routes.
- The PAXI lockup uses the circular arc P mark with a clipped geometric A and a gold X as the earned-value signal.
- PAXI copy prioritizes account, reward, ledger, rank, invite, membership, and settlement language; player wording is reserved for explicitly game-like mechanics.

## Style Decisions — Access-shell identity pass
- Every access shell presents a prominent circular P mark plus a geometric PAXI wordmark with a clipped A and gold X; plain text branding is not sufficient.
- Route distinction remains structural rather than decorative: draw surfaces foreground eligibility, entry count, prize value, and progress; administrator surfaces foreground identity, permission scope, treasury consequence, and the safe next action.
- The blue route rail is reserved for safe route/action/navigation signals. PAXI Gold `#F5C451` marks protected value, earned progress, permission authority, or treasury consequence only.
- Dense operational copy is expressed as short labeled status rows with fine graphite rules and raised inner surfaces; this improves one-handed scanning without changing the app shell or navigation.

## Style Decisions — Access-console review pass
- Display hierarchy uses Space Grotesk; operational labels and body copy use IBM Plex Sans. The display voice is geometric and dense, never editorial or serif-like.
- The `/admin` entry route resolves directly to the administrator verification screen so permission scope, treasury consequence, and the safe Telegram next action are never framed as a generic account route.
- Access headers give the geometric PAXI lockup and gold `X` enough scale to establish identity, while Telegram blue remains the decisive safe-action color.

## Access-console validation note
- At a 375px Telegram viewport, the Wallet and direct administrator entry screens retain visible route identity, safe next actions, readable operational copy, and intact gold/blue status cues without horizontal clipping. These unauthenticated captures validate only the locked presentation layer, not a player deposit or administrator decision flow.
