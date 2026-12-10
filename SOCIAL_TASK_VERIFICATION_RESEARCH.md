# Social Task Verification Research

**Research date:** 23 August 2026

## Telegram membership

The official Telegram Bot API documents `getChatMember`, which returns information about a specific chat member. The bot must have the appropriate access to the target chat; practical API documentation notes that checking other users is only guaranteed when the bot is an administrator. This supports a server-side Telegram group/channel membership check keyed to the authenticated Mini App user’s Telegram ID, but it does not support browser-only self-confirmation.

Source: [Telegram Bot API](https://core.telegram.org/bots/api)

## X follow verification

X’s official developer documentation exposes Follows endpoints for retrieving follower/following data. A reward-bearing task would need a user-authorized X account connection plus API access that permits the required relationship lookup. A simple link-out and “I followed” button cannot be treated as verified completion.

Source: [X API Follows introduction](https://docs.x.com/x-api/users/follows/introduction)

## Reddit subscription verification

Reddit's official API documentation identifies OAuth scopes for user-specific endpoints. A reward-bearing subreddit-join task therefore requires a connected Reddit account and a server-side OAuth query that confirms the authenticated account's current subscription state. A public profile name or browser assertion is not adequate proof.

Source: [Reddit API documentation](https://www.reddit.com/dev/api/)

## Security implication

Only a verified server-side result may move a social task to completed/claimable. External handles, OAuth tokens, verification results, and expiry data must remain server-side; the browser should receive only the display and completion state.
