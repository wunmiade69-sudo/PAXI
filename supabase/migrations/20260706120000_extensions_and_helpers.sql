-- ============================================================================
-- PAXI Database Foundation
-- Migration: Extensions & Reusable Helper Functions
--
-- This file contains no business rules, no tables, and no numeric config.
-- It only sets up Postgres extensions and generic, reusable functions/
-- triggers that every later migration attaches to its own tables.
-- ============================================================================

create extension if not exists "pgcrypto";      -- gen_random_uuid()
create extension if not exists "pg_trgm";       -- fast partial text search (usernames, codes)

-- ----------------------------------------------------------------------------
-- set_updated_at()
-- Generic trigger function: keeps an `updated_at` column current on every
-- UPDATE. Attached per-table in each migration that defines updated_at.
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- prevent_mutation()
-- Generic trigger function attached to append-only ledger tables
-- (wallet_transactions, inventory_transactions, treasury_transactions, etc).
-- Blocks UPDATE and DELETE unconditionally, so transaction history can
-- never be altered or removed once written - only ever inserted.
-- ----------------------------------------------------------------------------
create or replace function public.prevent_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Rows in % are append-only and cannot be updated or deleted', tg_table_name;
end;
$$;

-- ----------------------------------------------------------------------------
-- is_admin()
-- Reusable RLS helper for future admin-only policies. Schema for
-- admin_users/admin_roles is created in a later migration; this function
-- is defined here so every migration can reference one canonical
-- definition. It is re-created (CREATE OR REPLACE) after admin_users
-- exists later in the migration sequence.
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select false;
$$;

-- ----------------------------------------------------------------------------
-- generate_code(prefix text, length int)
-- Reusable random alphanumeric code generator (referral codes, coupon-
-- style codes, etc). Pure string utility - contains no business/reward
-- values.
-- ----------------------------------------------------------------------------
create or replace function public.generate_code(prefix text default '', code_length int default 8)
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- excludes ambiguous chars (0/O, 1/I)
  result text := '';
  i int;
begin
  for i in 1..code_length loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return prefix || result;
end;
$$;
