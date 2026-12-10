# Social Task Verification Provider Research

This note records official provider requirements reviewed on 23 August 2026 before changing reward-bearing task logic.

| Provider | Verified requirement | Implementation consequence |
|---|---|---|
| X | The OAuth 2.0 Authorization Code Flow with PKCE redirects a user to grant or decline access, then returns an authorization code that the application exchanges at the token endpoint. The authenticated identity endpoint is `GET https://api.x.com/2/users/me`. | Use a server-side callback with a one-time state record and PKCE verifier; do not accept an X handle, screenshot, or browser-side success as task verification. |
| Reddit | The OAuth API documents an identity scope for the authenticated username and a `mysubreddits` scope for the account’s subscribed communities. OAuth requests are made against the authenticated API host. | Direct subscription verification requires a server-side OAuth connection and provider scope; it cannot safely be inferred from a submitted screenshot. The approved PAXI workflow therefore records screenshots as evidence for an administrator to review rather than treating them as automatic proof. |
| Telegram | `getChatMember` returns a member status such as creator, administrator, member, restricted, left, or kicked. Telegram documents that checking other users is only guaranteed when the bot is an administrator of the target chat. | Require configured target identity, verify bot capability before activation, reject left/kicked and restricted members without `is_member`, and perform the membership lookup only in the protected server verifier. |

## Sources

- https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token
- https://docs.x.com/x-api/users/get-my-user
- https://www.reddit.com/dev/api/oauth/
- https://core.telegram.org/bots/api#getchatmember
