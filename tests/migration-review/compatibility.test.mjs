// Offline text/fingerprint regressions only, NOT native PostgreSQL acceptance.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const md5 = (body) => createHash('md5').update(body.trim()).digest('hex');
const guild = read('supabase/repairs/guild_chat_and_campaign_repairs.sql');
const recovery = read('supabase/repairs/streak_recovery_verified_ads.sql');
const local = read('supabase/migrations/20261104000000_admin_streak_restore.sql');
const localCheckin = local.match(/create or replace function public\.perform_checkin\([\s\S]*?as \$\$([\s\S]*?)\$\$;/)[1];
const liveCheckin = read('tests/migration-review/live-checkin-body.sql');

test('reviewed live guild body has the independently observed exact fingerprint', () => {
  const live = read('tests/migration-review/live-guild-post-body.sql');
  assert.equal(md5(live), 'f0988c94f064d321dc8ec214a05aeff7');
  assert.match(guild, /v_expected\.signature = 'public\.post_guild_chat_message\(uuid,text\)'\s+and v_body_md5 = 'f0988c94f064d321dc8ec214a05aeff7'/);
  assert.match(guild, /v_body_md5 <> v_expected\.body_md5 and not/);
  // Preserve the ACTUAL admitted canonical bytes, including the live variant.
  assert.match(guild, /'body_md5', v_body_md5/);
  assert.match(guild, /<> v_saved->>'body_md5'/);
  assert.doesNotMatch(guild, /regexp_replace\([^;]*prosrc/i);
  for (const needle of ["interval '3 seconds'", 'v_muted_until > now()', 'public.guild_chat_member_role(p_guild_id)']) assert.ok(live.includes(needle));
  assert.notEqual(md5(live.replace("interval '3 seconds'", "interval '0 seconds'")), md5(live));
});

test('recovery requires a distinct coordinated cutover decision before ANY DDL', () => {
  const approval = recovery.indexOf("current_setting('paxi.approve_streak_recovery_cutover', true)");
  assert.ok(approval > 0 && approval < recovery.indexOf('create table public.streak_recovery_attempts'));
  assert.match(recovery, /Explicit coordinated recovery cutover approval required; manual restore must not retire early/);
  assert.match(recovery, /set local lock_timeout = '3s'/);
  assert.match(recovery, /set local statement_timeout = '30s'/);
  assert.ok(recovery.includes('whole-body baselines'));
  for (const name of ['perform_checkin(uuid,text)', 'admin_restore_user_streak(uuid,uuid,integer,text)', 'get_my_streak_restore_notice()']) assert.ok(recovery.includes(`public.${name}`));
});

test('both reviewed check-in whole-body fingerprints and exact one-occurrence anchors are bound to the repair', () => {
  assert.equal(md5(localCheckin), 'ce53f6ac230cd8baa0297132380fdb96');
  assert.equal(md5(liveCheckin), '556371899ea888a8ceb45c42e8bfdfb9');
  const oldLocal = recovery.match(/old_branch text := \$old\$([\s\S]*?)\$old\$/)[1];
  const oldLive = recovery.match(/old_branch := '([^']+)';/)[1];
  const replacement = recovery.match(/\$new\$([\s\S]*?)\$new\$/)[1];
  const lockAnchor = '  v_claim_id := public.claim_idempotency_key';
  const tailAnchor = '  select max(day_number)';
  for (const [body, anchor, fingerprint] of [[localCheckin, oldLocal, md5(localCheckin)], [liveCheckin, oldLive, md5(liveCheckin)]]) {
    assert.ok(recovery.includes(fingerprint));
    assert.equal(body.split(anchor).length, 2);
    assert.equal(body.split(lockAnchor).length, 2);
    assert.equal(body.split(tailAnchor).length, 2);
    // Textual substitution preserves every other accounting byte; this is not
    // SQL interpretation, execution, financial or continuity acceptance.
    const patched = body.replace(anchor, replacement);
    assert.equal(patched.replace(replacement, anchor), body);
    assert.equal(patched.slice(patched.indexOf(tailAnchor)), body.slice(body.indexOf(tailAnchor)));
    const mutation = body.replace('v_reward_amount * (v_reward_rate_multiplier - 1)', 'v_reward_amount * v_reward_rate_multiplier');
    assert.notEqual(md5(mutation), fingerprint);
    assert.ok(!['ce53f6ac230cd8baa0297132380fdb96','556371899ea888a8ceb45c42e8bfdfb9'].includes(md5(mutation)));
  }
  assert.match(recovery, /length\(replace\(definition,old_branch,''\)\)\)\/length\(old_branch\) <> 1/);
  assert.match(recovery, /Unrecognized perform_checkin whole body; no patch authorized/);
  assert.match(recovery, /routine\.proowner <> current_user::regrole::oid/);
  assert.match(recovery, /routine\.proconfig is distinct from array\['search_path=public'\]/);
});

test('native recovery notice assertions use the player role and accounting-tail comparisons reject missing anchors', () => {
  const assertions = read('tests/streak-recovery/assertions.sql');
  assert.match(assertions, /set role authenticated;[\s\S]*?from public\.get_my_streak_restore_notice\(\)[\s\S]*?reset role;\s*set role service_role;/);
  assert.match(assertions, /position\('  select max\(day_number\)' in definition\)>0/);
  assert.match(assertions, /position\('  select max\(day_number\)' in pg_get_functiondef\('public\.perform_checkin\(uuid,text\)'::regprocedure\)\)>0/);
  assert.doesNotMatch(recovery, /grant execute on function public\.get_my_streak_restore_notice\(\) to service_role/);
});

test('external-task proposal only replaces the reviewed provider CHECK and remains independently gated', () => {
  const external = read('supabase/repairs/external_task_review_targets.sql');
  assert.match(external, /current_setting\('paxi.external_task_review_approved', true\)/);
  assert.match(external, /Provider constraint drift/);
  assert.match(external, /check \(provider in \('x', 'reddit', 'telegram_bot', 'website'\)\) not valid/);
  assert.ok(external.indexOf('validate constraint') < external.indexOf('drop constraint'));
  const executable = external.replace(/--[^\n]*/g, '');
  assert.doesNotMatch(executable, /\b(?:insert|update|delete|grant|revoke|create function|create policy|alter role)\b/i);
});

test('recovery native runner prepares both exact baselines and approval rejection, without bypassing host refusal', () => {
  const runner = read('tests/streak-recovery/run-postgres.py');
  for (const marker of ['PAXI_STREAK_CHECKIN_BASELINE', 'reviewed_live', 'live-checkin-body.sql', 'Explicit coordinated recovery cutover approval required', 'no cluster created']) assert.ok(runner.includes(marker));
  assert.ok(runner.indexOf('PRoot initdb') < runner.indexOf('tempfile.mkdtemp'));
  assert.ok(runner.indexOf('sys.flags.optimize') < runner.indexOf('tempfile.mkdtemp'));
  for (const marker of ['recovery_unexpected', 'recovery_inheritor', 'Unexpected effective recovery table privilege', 'public.test_original_functions']) assert.ok(runner.includes(marker));
});

test('UNEXECUTED stage and recovery ACL guards remove arbitrary defaults only on new objects and reject inherited client access', () => {
  const stage = read('supabase/repairs/stage_achievements_v1.sql');
  for (const [source, tag] of [[stage, 'stage_acl_guard'], [recovery, 'recovery_acl_guard']]) {
    const block = source.split(`do $${tag}$`)[1]?.split(`$${tag}$;`)[0];
    assert.ok(block);
    for (const fragment of ['pg_catalog.aclexplode', 'pg_catalog.acldefault', 'revoke all privileges', 'pg_catalog.has_function_privilege']) assert.ok(block.includes(fragment));
    assert.ok(block.includes("'anon'"));
    assert.ok(block.includes("'authenticated'"));
    assert.doesNotMatch(block, /alter default privileges|alter role|grant[^;]+to (?:anon|authenticated|public)\b/i);
    assert.ok(source.indexOf(`$${tag}$;`) < source.lastIndexOf('commit;'));
  }
  for (const name of ['stage_achievement_definitions_v1()', 'guard_stage_achievement_catalogue_v1()', 'sync_stage_achievements_v1(uuid)', 'guard_stage_badge_collection_v1()', 'collect_stage_badge_v1(uuid,uuid)', 'stage_achievement_admin_overview_v1()']) {
    assert.ok(stage.split('do $stage_acl_guard$')[1].includes(`public.${name}`));
  }
  assert.match(stage, /a\.is_grantable/);
  assert.match(recovery, /pg_catalog\.has_any_column_privilege/);
});
