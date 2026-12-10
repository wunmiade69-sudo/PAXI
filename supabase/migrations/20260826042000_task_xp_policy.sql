-- PAXI Task XP Policy
--
-- Future-only reward configuration: a single-step Telegram membership task
-- is classified as small and uses 50 XP. The 100-XP huge-task configuration
-- is provisioned for future administrator-created multi-step tasks. This
-- migration changes no player task progress, reward claim, XP ledger,
-- achievement, wallet, or historic reward record.

do $$
declare
  v_small_reward_id uuid;
  v_task_updated integer;
begin
  insert into public.reward_config (
    code,
    label,
    type,
    xp_amount,
    description,
    is_active
  )
  values (
    'task_small_xp_50',
    'Small task — 50 XP',
    'xp',
    50,
    'Canonical future reward for a small single-step PAXI task.',
    true
  )
  on conflict (code) do update
    set label = excluded.label,
        type = excluded.type,
        currency_type = null,
        amount = null,
        item_id = null,
        item_quantity = null,
        xp_amount = excluded.xp_amount,
        description = excluded.description,
        is_active = true
  returning id into v_small_reward_id;

  insert into public.reward_config (
    code,
    label,
    type,
    xp_amount,
    description,
    is_active
  )
  values (
    'task_huge_xp_100',
    'Huge task — 100 XP',
    'xp',
    100,
    'Canonical future reward for a huge multi-step PAXI task.',
    true
  )
  on conflict (code) do update
    set label = excluded.label,
        type = excluded.type,
        currency_type = null,
        amount = null,
        item_id = null,
        item_quantity = null,
        xp_amount = excluded.xp_amount,
        description = excluded.description,
        is_active = true;

  update public.tasks
  set reward_config_id = v_small_reward_id,
      xp_amount = null
  from public.reward_config as current_reward
  where public.tasks.reward_config_id = current_reward.id
    and public.tasks.code = 'telegram_official_page'
    and public.tasks.is_active = true
    and public.tasks.requirement_type = 'telegram_membership'
    and public.tasks.frequency = 'one_time'
    and current_reward.code = 'reward_0_05_usdt';

  get diagnostics v_task_updated = row_count;

  if v_task_updated <> 1 then
    raise exception
      'Expected telegram_official_page with reward_0_05_usdt to map to task_small_xp_50; updated %',
      v_task_updated;
  end if;
end;
$$;
