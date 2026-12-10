# Balance Synchronization and Administrator Access Verification

## Confirmed Causes

The client previously refreshed account data only after all bootstrap requests completed. A delay or failure in optional profile-related requests could therefore leave the visible wallet stale after a server-authoritative reward. The Spin view also retained its pre-reward point value while waiting for the broad refresh operation.

The configured Telegram administrator already has a live `Super Admin` role assignment in the Paxi Season 0 database. Automatic in-app access had not been provisioned immediately after trusted Telegram authentication, creating a route timing gap rather than an authorization-policy gap.

## Repairs and Evidence

The shared `refreshBootstrap` action now updates the wallet portion of the authenticated account snapshot as soon as the authoritative wallet query completes, then refreshes the remaining bootstrap data without rolling back that wallet update. Successful reward, purchase, conversion, and withdrawal paths now invoke that shared action. The Spin screen immediately renders the server-confirmed points amount and then reconciles from the wallet source of truth.

The controlled authenticated Spin simulation received a server-confirmed 100-point reward and changed the rendered balance from `0 PTS` to `100 PTS` without a page reload. The controlled native administrator simulation verified automatic access only after a server-verified administrator session. A bounded live database check confirmed Telegram ID `7416266174` is mapped to an active `Super Admin` role.

## Security Constraints

No client-provided Telegram ID or role value is trusted. Automatic administrator access remains contingent on both validated Telegram launch authentication and the active server-side role record. Reward displays only change after a successful server response, then reconcile against the server wallet record.
