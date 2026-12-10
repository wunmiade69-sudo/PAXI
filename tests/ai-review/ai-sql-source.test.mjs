import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('UNEXECUTED quota SQL source: approval, private RLS/ACLs, service RPCs and atomic fixed limits', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/admin_ai_public_help.sql', import.meta.url), 'utf8');
  assert.match(sql, /current_setting\('paxi\.approve_admin_ai_public_help', true\)/);
  assert.match(sql, /create schema admin_ai_private;/);
  assert.match(sql, /set local lock_timeout = '3s'/);
  assert.match(sql, /set local statement_timeout = '15s'/);
  assert.match(sql, /server_version_num/);
  assert.match(sql, /AI private schema must not be API-exposed/);
  for (const table of ['usage_buckets', 'leases']) {
    assert.ok(sql.includes(`alter table admin_ai_private.${table} enable row level security;`));
    assert.ok(sql.includes(`alter table admin_ai_private.${table} force row level security;`));
  }
  assert.match(sql, /revoke all on schema admin_ai_private from public, anon, authenticated, service_role/);
  assert.match(sql, /revoke all on table admin_ai_private\.usage_buckets, admin_ai_private\.leases from public, anon, authenticated, service_role/);
  assert.equal((sql.match(/pg_catalog\.pg_advisory_xact_lock\(20261203, 41\)/g) ?? []).length, 2);
  assert.equal((sql.match(/security definer\nset search_path = ''/g) ?? []).length, 2);
  assert.match(sql, /v_admin\.day_count >= 10 or v_total\.day_count >= 50/);
  assert.match(sql, /v_admin\.minute_count >= 1 or v_total\.minute_count >= 5/);
  assert.match(sql, /select count\(\*\) from admin_ai_private\.leases\) >= 2/);
  assert.match(sql, /v_now \+ interval '45 seconds'/);
  assert.match(sql, /v_day := \(v_now at time zone 'UTC'\)::date/);
  for (const signature of ['reserve(uuid)', 'finish(uuid, uuid)']) {
    assert.ok(sql.includes(`revoke all on function public.admin_ai_public_help_${signature} from public, anon, authenticated;`));
    assert.ok(sql.includes(`grant execute on function public.admin_ai_public_help_${signature} to service_role;`));
  }
  const uncommented = sql.replace(/--[^\n]*/g, '');
  assert.doesNotMatch(uncommented, /(?:update|insert into)\s+(?:public\.)?admin_roles\b|create policy|grant[^;]*\bto\s+(?:anon|authenticated|public)\b/i);
  assert.doesNotMatch(uncommented, /\b(?:prompt|output|response|session_token|api_key)\s+(?:text|jsonb|varchar)\b/i);
  assert.match(uncommented, /^\s*begin;/); assert.match(uncommented, /commit;\s*$/);
  // These are source assertions, NOT PostgreSQL/RLS/atomicity acceptance.
});

test('UNEXECUTED AI installation rejects inherited effective client/service exposure before commit', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/admin_ai_public_help.sql', import.meta.url), 'utf8');
  const effective = sql.split('do $assert_effective_acls$')[1]?.split('$assert_effective_acls$;')[0];
  assert.ok(effective);
  assert.match(effective, /array\['anon','authenticated','service_role'\]/);
  for (const check of ['has_schema_privilege', 'has_table_privilege', 'has_any_column_privilege', 'has_function_privilege']) {
    assert.ok(effective.includes(`pg_catalog.${check}`));
  }
  assert.match(effective, /array\['anon','authenticated'\]/);
  assert.ok(sql.indexOf('$assert_effective_acls$;') < sql.lastIndexOf('commit;'));
  assert.doesNotMatch(effective, /\b(?:grant|revoke|alter role)\b/i);
});

test('UNEXECUTED ACL source: arbitrary default grantees/options are cleared on every new object before service grant', async () => {
  const sql = await readFile(new URL('../../supabase/repairs/admin_ai_public_help.sql', import.meta.url), 'utf8');
  const clear = sql.split('do $clear_new_object_acls$')[1]?.split('$clear_new_object_acls$;')[0];
  const post = sql.split('do $assert_new_object_acls$')[1]?.split('$assert_new_object_acls$;')[0];
  assert.ok(clear && post);
  for (const [catalog, acl, owner, type] of [['pg_namespace', 'nspacl', 'nspowner', 'n'], ['pg_class', 'relacl', 'relowner', 'r'], ['pg_proc', 'proacl', 'proowner', 'f']]) {
    assert.ok(clear.includes(`pg_catalog.${catalog}`));
    assert.match(clear, new RegExp(`coalesce\\([^,]*${acl}, pg_catalog\\.acldefault\\('${type}', [^)]*${owner}\\)\\)`));
    assert.ok(post.includes(`pg_catalog.${catalog}`));
  }
  assert.match(clear, /pg_catalog\.aclexplode\(v_object\.acl\)/);
  assert.match(clear, /where x\.grantee <> v_object\.owner_id\s+loop/);
  assert.match(clear, /case when v_grantee\.grantee = 0 then 'PUBLIC'/);
  assert.match(clear, /pg_catalog\.format\('%I', pg_catalog\.pg_get_userbyid\(v_grantee\.grantee\)\)/);
  assert.match(clear, /revoke all privileges on %s %s from %s/);
  assert.ok(sql.indexOf('$clear_new_object_acls$;') < sql.indexOf('grant execute on function'));
  assert.ok(sql.indexOf('grant execute on function') < sql.indexOf('do $assert_new_object_acls$'));
  assert.match(post, /x\.grantee <> n\.nspowner/);
  assert.match(post, /x\.grantee <> c\.relowner/);
  assert.match(post, /x\.grantee <> p\.proowner/);
  assert.match(post, /x\.grantee <> v_service or x\.privilege_type <> 'EXECUTE' or x\.is_grantable/);
  assert.match(post, /v_count <> 2 then raise exception/);
  assert.match(sql, /rolsuper or rolbypassrls/);
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ''), /alter default privileges/i);

  // Negative ACL-policy examples are illustrative JS fixtures only, NOT a SQL
  // emulator or native effective-privilege evidence. The source checks above
  // bind the non-owner loop/postcondition structure to the actual proposal.
  const owner = 101; const service = 202;
  const base = [{ grantee: owner, privilege: 'EXECUTE', grantable: true }, { grantee: service, privilege: 'EXECUTE', grantable: false }];
  const unexpected = (rows) => rows.some((row) => row.grantee !== owner && (row.grantee !== service || row.privilege !== 'EXECUTE' || row.grantable));
  for (const grantee of [0, 303, 404, 505]) {
    const contaminated = [...base, { grantee, privilege: 'EXECUTE', grantable: false }];
    assert.equal(unexpected(contaminated), true, 'Unreviewed roles (not just stock clients) must fail a postcondition');
    const cleaned = contaminated.filter((row) => row.grantee === owner);
    assert.equal(unexpected([...cleaned, base[1]]), false);
  }
  assert.equal(unexpected([{ grantee: service, privilege: 'EXECUTE', grantable: true }]), true);
  assert.equal(unexpected([{ grantee: service, privilege: 'SELECT', grantable: false }]), true);
  for (const privateAcl of [[{ grantee: 303 }], [{ grantee: service }], [{ grantee: 0 }]]) {
    assert.equal(privateAcl.some((row) => row.grantee !== owner), true, 'Private schema/tables may have no non-owner ACL entries');
  }
});
