import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('obsolete weekly check-in task retirement guards', () => {
  it('deactivates only the legacy weekly daily-check-in task and preserves the row', () => {
    const migration = read('supabase/migrations/20261106001000_deactivate_obsolete_weekly_checkin_task.sql');
    expect(migration).toContain("code = 'task_check_in_rewards'");
    expect(migration).toContain("frequency = 'weekly'");
    expect(migration).toContain("requirement_type = 'daily_checkin'");
    expect(migration).toContain('set is_active = false');
    expect(migration).not.toMatch(/delete\s+from\s+public\.tasks/i);
  });

  it('keeps inactive tasks in the administrator catalogue for audit and reactivation control', () => {
    const endpoint = read('supabase/functions/admin-tasks/index.ts');
    const panel = read('client/src/features/admin/components/sections/TaskManagementSection.tsx');
    const listQuery = endpoint.slice(endpoint.indexOf('if (mode === "list")'), endpoint.indexOf('if (mode === "upsert")'));
    const taskListQuery = listQuery.slice(listQuery.indexOf('.from("tasks")'), listQuery.indexOf('.from("reward_config")'));
    expect(endpoint).toContain('.from("tasks")');
    expect(taskListQuery).toContain('.in("frequency", ["daily", "weekly", "one_time"])');
    expect(taskListQuery).not.toContain('.eq("is_active", true)');
    expect(panel).toContain('{task.is_active ? "Active" : "Inactive"}');
    expect(panel).toContain('{task.is_active ? "Deactivate" : "Activate"}');
  });

  it('provides searchable status and frequency filters without moving authority to the browser', () => {
    const panel = read('client/src/features/admin/components/sections/TaskManagementSection.tsx');
    const endpoint = read('supabase/functions/admin-tasks/index.ts');
    expect(panel).toContain('taskSearch');
    expect(panel).toContain('taskStatusFilter');
    expect(panel).toContain('taskFrequencyFilter');
    expect(panel).toContain('aria-label="Search tasks"');
    expect(panel).toContain('No tasks match the current filters.');
    expect(panel).toContain('server remains the');
    expect(endpoint).toContain('never permission boundaries');
  });
});
