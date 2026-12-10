-- PAXI Season 0 - check-in streak badge milestones
-- Progress and unlocks remain controlled by report_achievement_event() from the
-- server check-in engine. These rows contain no browser-trusted reward values.

insert into public.achievements (
  code, name, description, category, requirement_type, requirement_value, reward_config_id, is_active, sort_order
)
values
  (
    'checkin_streak_7_badge',
    '7-Day Check-In Badge',
    'Complete a 7-day check-in streak.',
    'streaks',
    'checkin_streak',
    7,
    null,
    true,
    700
  ),
  (
    'checkin_streak_30_badge',
    '30-Day Check-In Badge',
    'Complete a 30-day check-in streak.',
    'streaks',
    'checkin_streak',
    30,
    null,
    true,
    701
  ),
  (
    'checkin_streak_100_badge',
    '100-Day Check-In Badge',
    'Complete a 100-day check-in streak.',
    'streaks',
    'checkin_streak',
    100,
    null,
    true,
    702
  )
on conflict (code) do update
set name = excluded.name,
    description = excluded.description,
    category = excluded.category,
    requirement_type = excluded.requirement_type,
    requirement_value = excluded.requirement_value,
    is_active = excluded.is_active,
    sort_order = excluded.sort_order;
