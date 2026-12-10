// Static, dependency-free contract guards for local SQL migrations.
// These check invariants that MUST remain true before and after the proposed
// repairs in DATABASE_REPAIR_FINDINGS.md. No database, network, secrets or
// financial state is touched.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const migrationsDir = path.join(repoRoot, 'supabase/migrations');
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const allSql = migrationFiles.map((f) => readFileSync(path.join(migrationsDir, f), 'utf8')).join('\n');

const withoutComments = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

// Effective body = the last CREATE OR REPLACE for that function across all
// migrations in filename order. Standalone ALTER FUNCTION search_path changes
// are intentionally not needed by these preservation checks.
function effectiveBody(name) {
  let body = null;
  const pattern = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, 'gi');
  for (const file of migrationFiles) {
    const text = readFileSync(path.join(migrationsDir, file), 'utf8');
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const open = text.indexOf('$$', match.index);
      if (open === -1) continue;
      const close = text.indexOf('$$', open + 2);
      body = text.slice(open + 2, close === -1 ? text.length : close);
    }
  }
  return body;
}

function hasRevokeFromPublic(name) {
  return new RegExp(
    `revoke[\\s\\S]{0,300}?on\\s+function\\s+public\\.${name}\\s*\\([\\s\\S]{0,300}?\\)[\\s\\S]{0,160}?from\\s+[\\s\\S]{0,80}?\\bpublic\\b`,
    'i',
  ).test(allSql);
}

test('privileged financial and mining RPCs retain service-only EXECUTE revocations', () => {
  for (const name of [
    'claim_idempotency_key',
    'start_mining_session',
    'claim_mining_session',
    'request_withdrawal',
    'admin_review_withdrawal',
    'admin_review_bsc_deposit',
    'claim_task_reward',
    'record_verified_bsc_deposit_claim',
  ]) {
    assert.ok(hasRevokeFromPublic(name), `${name} must not be callable by PUBLIC/anon`);
  }
});

test('no migration hard-deletes tasks, progress, pools or ledgers', () => {
  assert.doesNotMatch(
    withoutComments(allSql),
    /delete\s+from\s+public\.(tasks|user_task_progress|reward_pools|wallet_transactions|user_xp_transactions|mining_sessions|withdrawal_requests|deposits)\b/i,
  );
});

test('task XP keeps the single grant_reward path', () => {
  const body = withoutComments(effectiveBody('claim_task_reward') ?? '');
  assert.match(body, /grant_reward\s*\(/, 'task claims must credit through grant_reward');
  assert.doesNotMatch(body, /credit_xp\s*\(/, 'no second direct XP credit');
  assert.doesNotMatch(body, /tasks\.xp_amount/, 'legacy xp_amount must stay informational');
});

test('mining claim keeps row lock, server clock, billable cap and pool-before-wallet ordering', () => {
  const body = withoutComments(effectiveBody('claim_mining_session') ?? '');
  for (const fragment of [
    /for update/i,
    /now\(\)\s*<\s*v_session\.ends_at/,
    /v_billable_seconds/,
    /currency_snapshot/,
    /reward_pool_deduct\s*\(/,
    /wallet_adjust_balance\s*\(/,
  ]) {
    assert.match(body, fragment, `mining claim must retain ${fragment}`);
  }
  assert.ok(
    body.indexOf('reward_pool_deduct') < body.indexOf('wallet_adjust_balance'),
    'pool deduction must precede wallet credit',
  );
});

test('BSC keeps exact-amount binding, independent review and idempotent credit', () => {
  const claim = withoutComments(effectiveBody('record_verified_bsc_deposit_claim') ?? '');
  assert.match(claim, /expected_amount/, 'claim must bind the server-issued amount');
  assert.match(claim, /does not match the server-issued exact amount/);

  const review = withoutComments(effectiveBody('admin_review_bsc_deposit') ?? '');
  assert.match(review, /a different authorized administrator must review this deposit/);
  assert.match(review, /bsc-deposit:/, 'credit must use the immutable tx-hash idempotency key');
});

test('parent VIP repair qualifies the ambiguous columns if the file is present', () => {
  const repairPath = path.join(repoRoot, 'supabase/repairs/fix_vip_status_column_ambiguity.sql');
  if (!existsSync(repairPath)) return; // already applied/removed by owner
  const repair = withoutComments(readFileSync(repairPath, 'utf8'));
  assert.match(repair, /update\s+public\.vip_memberships\s+as\s+membership/);
  assert.match(repair, /membership\.is_active\s*=\s*true/);
  assert.match(repair, /membership\.expires_at\s*<=\s*now\(\)/);
  assert.match(repair, /grant\s+execute\s+on\s+function\s+public\.get_my_vip_status\(\)\s+to\s+authenticated/i);
});
