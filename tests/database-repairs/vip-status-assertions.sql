do $$
declare v_count integer; v_status record;
begin
  select count(*) into v_count from public.get_my_vip_status();
  if v_count <> 1 then raise exception 'Expected one current VIP status'; end if;
  select * into v_status from public.get_my_vip_status();
  if v_status.is_active is distinct from true or v_status.tier_code <> 'TEST'
     or v_status.mining_multiplier <> 2 or v_status.xp_multiplier <> 3 then
    raise exception 'VIP status contract changed';
  end if;
  if (select is_active from public.vip_memberships where id=1) then
    raise exception 'Caller expired membership was not expired';
  end if;
  if not (select is_active from public.vip_memberships where id=2) then
    raise exception 'Caller future membership was changed';
  end if;
  if not (select is_active from public.vip_memberships where id=3) then
    raise exception 'Another user membership was changed';
  end if;
  if has_function_privilege('anon','public.get_my_vip_status()','EXECUTE') then
    raise exception 'Anonymous caller unexpectedly has execute';
  end if;
  if not has_function_privilege('authenticated','public.get_my_vip_status()','EXECUTE') then
    raise exception 'Authenticated caller lost execute';
  end if;
end;
$$;

set role authenticated;
do $$
begin
  if (select count(*) from public.get_my_vip_status()) <> 1 then
    raise exception 'Authenticated caller cannot read their status';
  end if;
end;
$$;
reset role;

select set_config('paxi.test_user_id','00000000-0000-4000-8000-00000000000c',false);
do $$
begin
  if (select count(*) from public.get_my_vip_status()) <> 1 then
    raise exception 'Null-expiry membership no longer works';
  end if;
end;
$$;

select set_config('paxi.test_user_id','00000000-0000-4000-8000-00000000000d',false);
do $$
begin
  if (select count(*) from public.get_my_vip_status()) <> 0 then
    raise exception 'Expired-only membership returned active VIP';
  end if;
  if (select is_active from public.vip_memberships where id=5) then
    raise exception 'Expired-only membership remained active';
  end if;
end;
$$;

select set_config('paxi.test_user_id','00000000-0000-4000-8000-00000000000e',false);
do $$
begin
  if (select count(*) from public.get_my_vip_status()) <> 0 then
    raise exception 'Non-member returned active VIP';
  end if;
end;
$$;

select set_config('paxi.test_user_id','',false);
do $$
begin
  begin
    perform public.get_my_vip_status();
  exception when raise_exception then
    if sqlerrm = 'authentication required' then return; end if;
    raise;
  end;
  raise exception 'Missing identity was not rejected';
end;
$$;
