-- ============================================================================
-- PAXI - Seasonal Spin Wheel (enum value only)
--
-- A third wheel tier, alongside 'normal' and 'vip': only spinnable while
-- an admin has an active seasonal_events row overlapping now() (enforced
-- in the next migration). Split into its own file because Postgres
-- won't let a freshly-added enum value be used in the same transaction
-- it was added in.
-- ============================================================================
alter type public.spin_wheel_type add value 'seasonal';
