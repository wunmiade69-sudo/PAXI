# Live-host QA findings

Date: 2026-08-14

The published hostname `https://paxilaunch-lpegalf7.manus.space/` returned HTTP content and successfully transitioned from the startup screen (`Initializing PAXI...`) to the PAXI landing/auth surface. The page rendered the PAXI title, feature cards, Telegram Mini App instruction, and desktop authentication section; it did not remain blank or stuck loading.

The current public desktop screenshot shows the Telegram Login Widget area displaying `Bot domain invalid`. This is an external BotFather configuration dependency, not a frontend blank-screen failure. The domain must be registered for the bot's Login Widget before desktop authentication can complete.

The existing UI routes captured in the internal preview rendered the same unauthenticated entry surface because protected feature pages require a valid Telegram session. This is expected for unauthenticated route QA; post-auth Spin, Lucky Draw, and Admin flows still require a real Telegram login session for end-to-end execution.
