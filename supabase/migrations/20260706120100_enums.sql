-- ============================================================================
-- PAXI Database Foundation
-- Migration: Enum Types
--
-- Structural enums only (statuses, categories). No numeric/business
-- values are defined here.
-- ============================================================================

create type public.currency_type as enum ('points', 'tokens', 'usdt');

create type public.ledger_direction as enum ('credit', 'debit');

create type public.season_status as enum ('upcoming', 'active', 'completed');

create type public.reward_type as enum ('currency', 'item', 'xp');

create type public.task_frequency as enum ('daily', 'weekly', 'one_time', 'seasonal');

create type public.mining_session_status as enum ('active', 'claimed', 'expired', 'cancelled');

create type public.item_category as enum (
  'cosmetic',
  'ticket',
  'key',
  'material',
  'mystery_box',
  'badge',
  'other'
);

create type public.cosmetic_slot as enum (
  'avatar_frame',
  'badge_slot',
  'profile_background',
  'name_color',
  'emote'
);

create type public.withdrawal_status as enum (
  'pending',
  'approved',
  'processing',
  'completed',
  'rejected',
  'cancelled'
);

create type public.deposit_status as enum ('pending', 'confirmed', 'failed');

create type public.draw_event_status as enum ('upcoming', 'active', 'completed', 'cancelled');

create type public.jackpot_pool_status as enum ('active', 'locked', 'distributed');

create type public.notification_type as enum ('system', 'reward', 'admin', 'marketing', 'security');

create type public.audit_actor_type as enum ('user', 'admin', 'system');
