-- PAXI: notify a player only after the server records a final, reviewed
-- manual-social-evidence decision. This trigger is transactional with the
-- existing service-only review procedure; notification delivery never affects
-- the decision, task progress, claim, or reward authority.

insert into public.notification_types (name, description, default_enabled)
values
  ('manual_social_evidence_approved', 'Your manual social-task evidence was approved', true),
  ('manual_social_evidence_rejected', 'Your manual social-task evidence needs resubmission', true)
on conflict (name) do nothing;

create or replace function public.trg_notify_manual_social_evidence_decision()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_task_title text;
  v_type_name text;
  v_title text;
  v_body text;
begin
  if old.status <> 'pending'
     or new.status not in ('approved', 'rejected')
     or new.reviewed_at is null
  then
    return new;
  end if;

  select t.title into v_task_title
  from public.tasks t
  where t.id = new.task_id;

  v_task_title := coalesce(nullif(trim(v_task_title), ''), 'your social task');
  if new.status = 'approved' then
    v_type_name := 'manual_social_evidence_approved';
    v_title := 'Evidence approved';
    v_body := format('Your screenshot for %s was approved. You can now claim the task reward.', v_task_title);
  else
    v_type_name := 'manual_social_evidence_rejected';
    v_title := 'Evidence needs resubmission';
    v_body := format(
      'Your screenshot for %s was not approved. %s',
      v_task_title,
      coalesce(nullif(trim(new.review_note), ''), 'Please submit a clear screenshot that shows the requested action.')
    );
  end if;

  perform public.create_notification(
    new.user_id,
    v_type_name,
    v_title,
    v_body,
    jsonb_build_object(
      'source', 'manual_social_evidence',
      'evidence_id', new.id,
      'task_id', new.task_id,
      'status', new.status
    )
  );

  return new;
end;
$$;

revoke all on function public.trg_notify_manual_social_evidence_decision() from public;
grant execute on function public.trg_notify_manual_social_evidence_decision() to service_role;

drop trigger if exists trg_social_task_evidence_notify_decision on public.social_task_evidence;
create trigger trg_social_task_evidence_notify_decision
after update of status on public.social_task_evidence
for each row
when (old.status = 'pending' and new.status in ('approved', 'rejected'))
execute function public.trg_notify_manual_social_evidence_decision();
