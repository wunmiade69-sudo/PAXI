-- Caller-scoped referral progress details for the Referral and Achievement boards.
-- The inviter sees only their own invited accounts and the two configured
-- onboarding actions. Progress is derived from server-recorded completion rows.
create or replace function public.get_my_referral_status_details()
returns table (
  id uuid,
  referee_id uuid,
  display_name text,
  joined_at timestamptz,
  is_validated boolean,
  qualifying_activity_count integer,
  daily_checkin_completed boolean,
  mining_claim_completed boolean,
  last_activity_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    relationship.id,
    relationship.referee_id,
    coalesce(nullif(pg_catalog.btrim(referee.telegram_username), ''), nullif(pg_catalog.btrim(referee.first_name), ''), 'A new user') as display_name,
    relationship.created_at as joined_at,
    relationship.is_validated,
    least(2, count(distinct progress.task_id) filter (
      where task.is_active = true
        and task.task_code in ('daily_checkin', 'mining_claim')
    ))::integer as qualifying_activity_count,
    coalesce(bool_or(task.is_active = true and task.task_code = 'daily_checkin'), false) as daily_checkin_completed,
    coalesce(bool_or(task.is_active = true and task.task_code = 'mining_claim'), false) as mining_claim_completed,
    max(progress.completed_at) filter (
      where task.is_active = true
        and task.task_code in ('daily_checkin', 'mining_claim')
    ) as last_activity_at
  from public.referral_relationships relationship
  join public.users referee on referee.id = relationship.referee_id
  left join public.referee_onboarding_progress progress
    on progress.referee_id = relationship.referee_id
  left join public.referral_onboarding_tasks_config task
    on task.id = progress.task_id
  where relationship.referrer_id = public.current_user_id()
  group by relationship.id, relationship.referee_id, referee.telegram_username,
           referee.first_name, relationship.created_at, relationship.is_validated
  order by relationship.created_at desc;
$function$;

revoke all on function public.get_my_referral_status_details() from public, anon;
grant execute on function public.get_my_referral_status_details() to authenticated;
