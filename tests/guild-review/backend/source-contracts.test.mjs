// OFFLINE SOURCE CHECKS ONLY. No PostgreSQL parser, SQL interpreter or database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = path => readFileSync(resolve(root, path), 'utf8');
const repairPath = 'supabase/repairs/guild_chat_and_campaign_repairs.sql';
const repair = read(repairPath);
const md5 = text => createHash('md5').update(text).digest('hex');
const sha256 = text => createHash('sha256').update(text).digest('hex');
const normalized = text => text.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const sql = normalized(repair);

// Extract actual dollar-quoted source; do not implement/simulate SQL behavior.
function functionSource(source, qualifiedName) {
  const escaped = qualifiedName.replaceAll('.', '\\.');
  const declaration = new RegExp(`create(?: or replace)? function ${escaped}\\s*\\(`, 'ig');
  const start = [...source.matchAll(declaration)].at(-1);
  assert.ok(start, `missing declaration ${qualifiedName}`);
  const tail = source.slice(start.index);
  const quote = /\bas\s+(\$(?:[a-z_][a-z_0-9]*)?\$)/i.exec(tail);
  assert.ok(quote, `missing body ${qualifiedName}`);
  const bodyStart = quote.index + quote[0].length;
  const bodyEnd = tail.indexOf(quote[1], bodyStart);
  assert.ok(bodyEnd >= bodyStart, `unterminated body ${qualifiedName}`);
  return { header: tail.slice(0, quote.index), body: tail.slice(bodyStart, bodyEnd).replace(/^[ \n\r\t]+|[ \n\r\t]+$/g, '') };
}
const migrations = readdirSync(resolve(root, 'supabase/migrations')).filter(p => p.endsWith('.sql')).sort()
  .map(path => ({ path, source: read(`supabase/migrations/${path}`) }));
function latest(name) {
  const match = migrations.filter(({ source }) => new RegExp(`create or replace function public\\.${name}\\s*\\(`, 'i').test(source)).at(-1);
  assert.ok(match, `no repository definition for ${name}`);
  return { ...functionSource(match.source, `public.${name}`), path: match.path };
}
const baselines = [
  ['current_user_id', 'a49e4cc3c5f563d714e99e2725d2e829', '20260706120200_core_users_and_seasons.sql'],
  ['guild_chat_member_role', 'd9a56177064b4524b56a6f67819fcef9', '20260822130000_guild_chat_and_moderation.sql'],
  ['get_guild_chat_messages', 'a351a58f17e9e098949653aa25886757', '20260822142000_fix_guild_board_runtime_queries.sql'],
  ['post_guild_chat_message', '81a6e6a1b96284701c6fd34aadd816cf', '20260822143000_fix_guild_chat_post_id_ambiguity.sql'],
  ['get_guild_messages', 'a88bccf2ffb8c501fc1dfb6944e25d14', '20260816200000_guilds_and_wars.sql'],
  ['post_guild_message', 'd40606e6a0ca0585242fe4ef38204c5a', '20260816200000_guilds_and_wars.sql'],
  ['settle_due_guild_vip_campaigns', 'b3231cc9be31704528446047da511486', '20260823010000_telegram_tasks_and_guild_vip_campaigns.sql'],
];

for (const [name, hash, path] of baselines) {
  test(`source baseline: latest ${name} body matches the prepared catalog guard`, () => {
    const original = latest(name);
    assert.equal(original.path, path);
    assert.equal(md5(original.body), hash);
    assert.match(repair, new RegExp(`'public\\.${name}\\([^']*\\)', '${hash}'`));
  });
}

test('source guard covers function metadata and preserves existing OIDs, owners and ACLs', () => {
  for (const fragment of ['v_proc.proowner <> v_owner','not v_proc.prosecdef',
    'v_proc.lanname <> v_expected.language_name','v_proc.provolatile::text <> v_expected.volatility',
    "v_proc.prokind <> 'f'",'v_proc.proisstrict','v_proc.proleakproof',"v_proc.proparallel <> 'u'",
    'v_proc.procost <> 100','v_proc.prorows','v_proc.prosupport <> 0','v_proc.provariadic <> 0',
    'v_proc.protrftypes is not null','v_proc.probin is not null','v_proc.prosqlbody is not null',
    "array['search_path=pg_catalog, public']",'oidvectortypes(v_proc.proargtypes)',
    'pg_get_function_result(v_proc.oid)','v_proc.proargnames','pg_get_expr(v_proc.proargdefaults, 0)',
    "p.oid = (v_saved->>'oid')::oid", "p.proowner = (v_saved->>'owner')::oid",
    "p.proacl::text is not distinct from (v_saved->>'acl')"]) assert.ok(repair.includes(fragment), fragment);
  assert.match(repair, /unexpected execution ACL/);
  assert.match(repair, /aclexplode\(coalesce\(v_proc\.proacl/);
  assert.match(repair, /has_function_privilege\('anon'/);
  assert.match(repair, /acl_kind in \('service','internal'\).*has_function_privilege\('authenticated'/);
  assert.match(repair, /acl_kind = 'service' and not .*has_function_privilege\('service_role'/);
});

test('source guard checks both reviewed policies before any DDL', () => {
  const firstDdl = repair.indexOf("execute 'create schema");
  for (const phrase of ['unexpected table/owner/RLS','unexpected guild_messages composite',
    'unexpected guild_messages column types','contribution column baseline differs',
    'unexpected raw data privileges','unexpected execution ACL','unexpected policy set',
    'unreviewed policy','expected exactly five VIP column references']) {
    assert.ok(repair.indexOf(phrase) > 0 && repair.indexOf(phrase) < firstDdl, phrase);
  }
  assert.match(sql, /v_policy\.polcmd <> 'r' or not v_policy\.polpermissive or v_policy\.polwithcheck is not null/);
  assert.match(sql, /v_policy\.polroles is distinct from array\['authenticated'::regrole::oid\]/);
  assert.ok(repair.includes('existsselect1fromguild_membersself_memberwhereself_member.guild_id=guild_members.guild_idandself_member.user_id=current_user_id'));
  assert.ok(repair.includes('is_deleted=falseandexistsselect1fromguild_membersgmwheregm.guild_id=guild_messages.guild_idandgm.user_id=current_user_id'));
});

test('prepared RLS helper is an exact caller-bound boolean lookup with fixed path', () => {
  const helper = functionSource(repair, 'guild_chat_private.is_current_user_guild_member');
  assert.match(normalized(helper.header), /\(p_guild_id uuid\) returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp/);
  assert.equal(normalized(helper.body), 'select exists ( select 1 from public.guild_members gm where gm.guild_id = p_guild_id and gm.user_id = (select public.current_user_id()) );');
  assert.doesNotMatch(helper.body, /auth\.uid|p_user|current_setting|insert|update|delete/i);
  assert.match(sql, /alter policy guild_members_member_read on public.guild_members using \(guild_chat_private\.is_current_user_guild_member\(guild_id\)\)/);
  assert.doesNotMatch(sql, /alter policy guild_messages_member_read/);
});

test('new private helper strips default execution and grants only necessary authenticated access', () => {
  assert.match(sql, /revoke all on function guild_chat_private\.is_current_user_guild_member\(uuid\) from public, anon, authenticated, service_role/);
  assert.match(sql, /grant usage on schema guild_chat_private to authenticated/);
  assert.match(sql, /grant execute on function guild_chat_private\.is_current_user_guild_member\(uuid\) to authenticated/);
  assert.match(sql, /pg_catalog\.acldefault\('n', n\.nspowner\)/);
  assert.match(sql, /pg_catalog\.acldefault\('f', p\.proowner\)/);
  assert.match(sql, /a\.grantee <> v_owner/);
  assert.match(sql, /private schema already exists/);
  assert.match(sql, /helper schema must not be API-exposed/);
  assert.doesNotMatch(sql, /grant (?:all|create).*schema guild_chat_private/);
  assert.doesNotMatch(sql, /grant .*guild_chat_private.* to (?:public|anon|service_role)/);
});

test('legacy reader delegates to latest membership and soft-delete checks without changing the five-column contract', () => {
  const reader = functionSource(repair, 'public.get_guild_messages');
  assert.match(normalized(reader.header), /p_limit integer default 50\) returns table\(id uuid, guild_id uuid, user_id uuid, body text, created_at timestamptz\)/);
  assert.equal(normalized(reader.body), 'select chat.id, chat.guild_id, chat.user_id, chat.body, chat.created_at from public.get_guild_chat_messages( p_guild_id, least(greatest(coalesce(p_limit, 50), 1), 100) ) as chat order by chat.created_at desc;');
  const canonical = latest('get_guild_chat_messages').body;
  assert.match(canonical, /perform public\.guild_chat_member_role\(p_guild_id\)/);
  assert.match(canonical, /gm\.is_deleted = false/);
  assert.match(canonical, /order by gm\.created_at desc/);
});

test('legacy poster delegates exactly once, then returns only that row as the existing composite', () => {
  const poster = functionSource(repair, 'public.post_guild_message');
  assert.match(normalized(poster.header), /returns public\.guild_messages language plpgsql security definer set search_path = pg_catalog, public/);
  assert.equal((poster.body.match(/public\.post_guild_chat_message\(/g) ?? []).length, 1);
  assert.match(normalized(poster.body), /select chat\.id into strict v_message_id from public\.post_guild_chat_message\(p_guild_id, p_body\) as chat/);
  assert.match(normalized(poster.body), /select message\.\* into strict v_message from public\.guild_messages as message where message\.id = v_message_id and message\.guild_id = p_guild_id and message\.user_id = public\.current_user_id\(\); return v_message/);
  assert.doesNotMatch(poster.body, /\b(insert|update|delete|pg_advisory|set_config)\b/i);
  const canonical = latest('post_guild_chat_message').body;
  for (const fragment of ['pg_advisory_xact_lock','public.guild_chat_member_role(p_guild_id)',
    'v_muted_until > now()',"interval '3 seconds'",'values (p_guild_id, v_user_id, v_body)']) assert.ok(canonical.includes(fragment));
});

test('VIP patch is exactly five column-token substitutions, retaining every other original body byte', () => {
  const original = latest('settle_due_guild_vip_campaigns').body;
  assert.equal((original.match(/gce\.points/g) ?? []).length, 5);
  const corrected = original.replaceAll('gce.points', 'gce.contribution_points');
  assert.equal(md5(corrected), 'd7f333f9303c14bb5c9535e9054abcbf');
  assert.equal(corrected.replaceAll('gce.contribution_points', 'gce.points'), original);
  assert.match(sql, /v_vip_definition := pg_catalog\.pg_get_functiondef\(v_vip_oid\)/);
  assert.match(sql, /execute pg_catalog\.replace\(v_vip_definition, 'gce\.points', 'gce\.contribution_points'\)/);
  assert.ok(repair.includes(md5(corrected)));
  // No copied settlement body or independent economics in this repair.
  assert.doesNotMatch(sql, /create or replace function public\.settle_due_guild_vip_campaigns/);
  assert.doesNotMatch(sql, /perform public\.(?:reward_pool_deduct|wallet_adjust_balance)/);
});

test('repair has only three function declarations and one policy change, with no table or monetary writes', () => {
  const names = [...sql.matchAll(/create(?: or replace)? function ([\w.]+)\(/g)].map(m => m[1]);
  assert.deepEqual(names, ['guild_chat_private.is_current_user_guild_member','public.get_guild_messages','public.post_guild_message']);
  assert.equal((sql.match(/alter policy /g) ?? []).length, 1);
  // TRUNCATE inside a privilege-check string is not a TRUNCATE statement.
  assert.doesNotMatch(sql, /\b(?:drop\s|truncate\s|create table|alter table|alter role|alter owner|owner to|disable row level security)\b/i);
  assert.doesNotMatch(sql, /\b(?:insert into|update public\.|delete from|grant .* on function public\.)/i);
  assert.ok(sql.startsWith('do $guild_repair$'));
  assert.ok(sql.endsWith('$guild_repair$;'));
  assert.equal((sql.match(/\$guild_repair\$/g) ?? []).length, 2);
});

test('settled client sources remain byte-identical; this check does not rerun the 62-test suite', () => {
  assert.equal(sha256(read('client/src/features/guilds/pages/GuildBoardPage.tsx')), '2eee16f7797f79f0516843a554199764be4645ebcb780e9ad6ff16b3efcd077c');
  assert.equal(sha256(read('client/src/features/guilds/services/guildService.ts')), '4cf5d0b0ce3dab21630168dc24f85329969154a5b18bc44414f62ad9817cfb8d');
});

test('all native fixture includes resolve locally and both drivers are explicitly gated and rollback-only', () => {
  for (const name of readdirSync(resolve(root, 'tests/guild-review/backend')).filter(n => n.endsWith('.sql'))) {
    const path = `tests/guild-review/backend/${name}`;
    const source = read(path);
    assert.match(source, /UNEXECUTED/);
    for (const include of source.matchAll(/^\\ir (.+)$/gm)) assert.ok(existsSync(resolve(root, dirname(path), include[1])), `${path}: ${include[1]}`);
  }
  for (const name of ['native-suite.sql','native-guard-rejection.sql']) {
    const source = read(`tests/guild-review/backend/${name}`);
    assert.match(source, /\\set ON_ERROR_STOP on\nbegin;\n\\ir native-gate.sql/);
    assert.match(source, /\nrollback;/);
    assert.doesNotMatch(source, /^commit;/mi);
  }
  const gate = read('tests/guild-review/backend/native-gate.sql');
  for (const fragment of ['I_ACCEPT_DISPOSABLE_LOCAL_ONLY',"'^guild_repair_test_'",'inet_server_addr()',"'127.0.0.1','::1'",'no pre-existing active VIP campaigns','security invoker']) assert.ok(gate.includes(fragment));
});

test('native fixtures prepare actual-role RLS, ACL, mute, deletion and cross-RPC throttle assertions, not mocks', () => {
  const fixture = read('tests/guild-review/backend/native-fixture.sql');
  const chat = read('tests/guild-review/backend/native-chat-assertions.sql');
  for (const fragment of ['set local role anon','set local role authenticated',"'42501'","'42883'",'unmapped identity','outsider cannot see A roster']) assert.ok(fixture.includes(fragment));
  for (const fragment of ['own roster visible without recursion','legacy reader equals five-column canonical projection',
    'legacy reader hides soft deletion','raw table hides soft deletion','chat is muted until',
    'current after legacy','legacy after current',"interval '3 seconds'",'kicked member loses raw chat','existing moderation audit and actor preserved']) assert.ok(chat.includes(fragment));
  assert.doesNotMatch(fixture + chat, /create or replace function public\.(current_user_id|guild_chat_member_role|post_guild_chat_message)/i);
});

test('native VIP fixtures cover service ACL, exact economics, immutable evidence, replay and rejection cases', () => {
  const vip = read('tests/guild-review/backend/native-vip-assertions.sql');
  for (const fragment of ['set local role service_role','settled_campaigns', 'paid_recipients',
    '66.66666667','33.33333334','100.00000001','120.00000001',
    'contribution_points','expires EXACTLY at settled_at','immutable war evidence',
    'exactly two audited pool debits','exactly two canonical wallet ledger credits',
    'settlement replay pays nobody','unfinished war is not settled or spent',
    'reward pool is missing or inactive','reward pool has no remaining allocation']) assert.ok(vip.includes(fragment), fragment);
  const rejection = read('tests/guild-review/backend/native-guard-rejection.sql');
  assert.match(rejection, /FAIL: body drift was accepted/);
  assert.match(rejection, /FAIL: unexpected VIP ACL was accepted/);
  assert.match(rejection, /failed preflight changed no repair target/);
});

test('new repair and backend artifacts have clean whitespace, including untracked files', () => {
  const files = [repairPath, ...readdirSync(resolve(root, 'tests/guild-review/backend'))
    .map(name => `tests/guild-review/backend/${name}`)];
  for (const path of files) {
    const source = read(path);
    assert.ok(source.endsWith('\n'), `missing final newline: ${path}`);
    assert.doesNotMatch(source, /[\t ]+$/m, `trailing whitespace: ${path}`);
    assert.doesNotMatch(source, /\r/, `unexpected CRLF: ${path}`);
  }
});
