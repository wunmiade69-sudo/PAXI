-- STAGED PROPOSAL ONLY. Not part of the completed security release.
-- Requires isolated native PostgreSQL acceptance and owner-authorized release.
-- In the same session, an approved operator must first set:
--   SET paxi.external_task_review_approved = 'on';
-- Includes Telegram bot, website, LinkedIn, Facebook, TikTok and YouTube manual-review targets.
-- Do not enable PAXI_EXTERNAL_TASK_REVIEW_ENABLED until the full review/claim
-- workflow, effective ACL/RLS, rollback and concurrency checks pass in staging.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '15s';

do $$
declare
  v_definition text;
begin
  if current_setting('paxi.external_task_review_approved', true) is distinct from 'on' then
    raise exception 'External task review schema change has not been approved for this session';
  end if;
  select pg_get_constraintdef(c.oid) into v_definition
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.manual_social_task_targets'::regclass
    and c.conname = 'manual_social_task_targets_provider_check'
    and c.contype = 'c';
  if v_definition is distinct from 'CHECK ((provider = ANY (ARRAY[''x''::text, ''reddit''::text])))' then
    raise exception 'Provider constraint drift: inspect the deployed definition before adapting this proposal';
  end if;
end;
$$;

-- Add and validate the replacement before removing the old check. No task,
-- evidence, progress, reward, grant, RLS policy, RPC or trigger is replaced.
alter table public.manual_social_task_targets
  add constraint manual_social_task_targets_review_provider_check
  check (provider in ('x', 'reddit', 'telegram_bot', 'website', 'linkedin', 'facebook', 'tiktok', 'youtube')) not valid;
alter table public.manual_social_task_targets
  validate constraint manual_social_task_targets_review_provider_check;
alter table public.manual_social_task_targets
  drop constraint manual_social_task_targets_provider_check;

commit;
