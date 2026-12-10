# Telegram Webhook Integration Sources

This file records the external official guidance consulted while hardening and registering the PAXI Telegram webhook.

- **Supabase Edge Function secrets:** https://supabase.com/docs/guides/functions/secrets
  - Production secrets should be stored in Supabase Edge Function Secrets and read through `Deno.env.get(...)`.
  - Secrets must not be committed to Git or exposed in browser variables.

- **Supabase Management API authentication:** https://supabase.com/docs/reference/api/introduction
  - Management API personal access tokens are privileged and must remain secret.
  - Management API calls require HTTPS and an `Authorization: Bearer <access_token>` header.

