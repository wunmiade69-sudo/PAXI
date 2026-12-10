-- Retire the obsolete weekly check-in task without deleting history.
-- The daily check-in engine and referral qualification task remain unchanged.
--
-- Why this is an UPDATE: user_task_progress and historical reward records may
-- reference this task. Setting is_active=false removes it from player reads,
-- while keeping the row available to admins for audit and accidental-recovery
-- checks. The exact code/frequency/requirement predicates prevent this cleanup
-- from touching a future task that happens to use a similar title.
update public.tasks
set is_active = false,
    updated_at = now()
where code = 'task_check_in_rewards'
  and frequency = 'weekly'
  and requirement_type = 'daily_checkin'
  and is_active = true;
