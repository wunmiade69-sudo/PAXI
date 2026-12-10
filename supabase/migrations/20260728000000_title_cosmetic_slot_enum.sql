-- A fifth cosmetic slot for name/profile titles (e.g. "OG Referrer"),
-- needed for the 100-referral milestone. Split into its own file for the
-- same reason as the seasonal spin wheel type: Postgres won't let a
-- freshly-added enum value be used in the same transaction it's added in.
alter type public.cosmetic_slot add value 'title';
