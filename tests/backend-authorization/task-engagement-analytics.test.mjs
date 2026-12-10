import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const migration = read('supabase/migrations/20261208090000_task_engagement_analytics.sql');
const collector = read('supabase/functions/track-task-engagement/index.ts');
const adminTasks = read('supabase/functions/admin-tasks/index.ts');
const playerPage = read('client/src/features/tasks/pages/TasksPage.tsx');
const adminPage = read('client/src/features/admin/components/sections/TaskManagementSection.tsx');
const supabaseConfig = read('supabase/config.toml');

 test('engagement table is private and not directly accessible to client roles', () => {
  assert.match(migration, /alter table public\.task_engagement_events enable row level security/i);
  assert.match(migration, /revoke all on table public\.task_engagement_events from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.track_task_engagement\([\s\S]*?\) to service_role/i);
  assert.doesNotMatch(migration, /grant\s+(select|insert|all)[\s\S]{0,100}task_engagement_events[\s\S]{0,100}(anon|authenticated)/i);
});

test('client event collector derives identity from verified JWT and allowlists only view/start', () => {
  assert.match(collector, /getAuthenticatedUserId\(req\)/);
  assert.match(collector, /CLIENT_EVENTS = new Set\(\["viewed", "started"\]\)/);
  assert.match(collector, /SOURCES = new Set/);
  assert.match(collector, /p_user_id: userId/);
  assert.doesNotMatch(collector, /body\.userId|body\.user_id/);
  assert.match(collector, /if \(error\) return response\(\{ error: "Task engagement could not be recorded"/);
});

test('database records evidence, review, completion and claim from server-owned transitions', () => {
  for (const event of ['evidence_submitted', 'evidence_approved', 'evidence_rejected', 'completed', 'reward_claimed']) {
    assert.ok(migration.includes(`'${event}'`), `missing ${event}`);
  }
  assert.match(migration, /after insert or update of status on public\.social_task_evidence/i);
  assert.match(migration, /after insert or update of completed_at, claimed_at on public\.user_task_progress/i);
});

test('view/start tracking is deduped and throttled, and analytics has no PII columns', () => {
  assert.match(migration, /interval '12 hours'/i);
  assert.match(migration, /interval '30 seconds'/i);
  assert.match(migration, /v_recent_starts >= 25/);
  assert.match(migration, /unique_attempting_users bigint/);
  assert.match(migration, /count\(distinct e\.user_id\) filter \(where e\.event_type in \('started', 'evidence_submitted'\)\)/i);
  assert.doesNotMatch(migration, /ip_address|user_agent|telegram_init_data|device_fingerprint|screenshot_url/i);
});

test('collector Edge Function explicitly requires JWT verification', () => {
  assert.match(supabaseConfig, /\[functions\.track-task-engagement\][\s\S]*?verify_jwt = true/);
});

test('admin analytics is behind the existing admin session and tasks view permission', () => {
  const analyticsBlock = adminTasks.slice(adminTasks.indexOf('if (mode === "analytics")'), adminTasks.indexOf('if (mode === "list")'));
  assert.match(analyticsBlock, /if \(!canView\)/);
  assert.match(analyticsBlock, /admin_task_engagement_summary/);
  assert.match(analyticsBlock, /periodDays: 30/);
});

test('player task UI records visible views and user starts without granting progress', () => {
  assert.match(playerPage, /IntersectionObserver/);
  assert.match(playerPage, /trackTaskEngagement\(task\.id, "viewed", "task_card"\)/);
  assert.match(playerPage, /recordEngagement\("started", "task_link"\)/);
  assert.match(playerPage, /recordEngagement\("started", "task_verify"\)/);
  assert.doesNotMatch(playerPage, /trackTaskEngagement[\s\S]{0,200}user_task_progress/);
});

test('admin task page has 30-day task analytics and outcome metrics', () => {
  for (const label of ['Task engagement analytics', 'Attempts', 'Unique viewers', 'Unique users', 'Start rate', 'Submitted', 'Approved', 'Rejected']) {
    assert.ok(adminPage.includes(label), `missing analytics UI label ${label}`);
  }
});
