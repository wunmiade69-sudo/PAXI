
## Live backend status — 2026-08-15

The configured project is Supabase **Paxi season 0**, project ref `adgfjjrcsutmezzlovad`, in region `eu-west-1`. The live Supabase project status was returned as `INACTIVE` by the Supabase project API. A restore attempt was rejected because the organization member `wunmiade69-sudo` has reached the maximum of two active free projects; Supabase requires another project to be paused/deleted or an upgrade before this project can be restored.

Impact observed in the app: Marketplace and Lucky Draw route simulations render, but unavailable/empty backend configuration produces `NaN` price/cost values. The live screenshots’ raw `Edge Function returned a non-2xx status code` is consistent with the inactive backend/function surface. This is a backend availability blocker, not evidence of a new frontend import failure.

The frontend hardening remains safe: route pages should show stable empty/maintenance states and never display `NaN` or raw Supabase function text while the Paxi season 0 backend is inactive.

