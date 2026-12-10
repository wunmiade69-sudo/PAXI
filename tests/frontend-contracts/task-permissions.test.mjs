import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminState, loadModule, readSource } from './helpers.mjs';

async function setup(permissions, respond = async () => ({})) {
  const state = adminState(permissions);
  const calls = [];
  const { adminTaskService } = await loadModule('client/src/features/admin/services/adminTaskService.ts', {
    '@stores/adminStore': { useAdminStore: { getState: () => state } },
    './adminFunctionClient': {
      async callAdminFunction(name, body) {
        calls.push({ name, body });
        return respond(name, body);
      },
    },
  });
  return { state, calls, service: adminTaskService };
}

const writes = [
  ['create', (service) => service.upsertTask({ title: 'New task' })],
  ['edit', (service) => service.upsertTask({ id: 'existing-task', title: 'Edited' })],
  ['activate', (service) => service.setActive('existing-task', true)],
  ['deactivate', (service) => service.setActive('existing-task', false)],
  ['approve evidence', (service) => service.reviewSocialEvidence('evidence', 'approved', '')],
  ['reject evidence', (service) => service.reviewSocialEvidence('evidence', 'rejected', 'Not the required action')],
];

test('tasks.view can load both catalogue and evidence without settings permissions', async () => {
  const { service, calls } = await setup({ tasks: { view: true, edit: false } });
  assert.deepEqual(structuredClone(await service.getCatalogue()), { tasks: [], rewards: [], pools: [], seasons: [], manualEvidenceProviders: ['x', 'reddit'] });
  assert.deepEqual(structuredClone(await service.getSocialEvidence()), []);
  assert.deepEqual(calls.map(({ name, body }) => [name, body.mode]), [
    ['admin-tasks', 'list'], ['admin-social-task-evidence', 'list'],
  ]);
});

test('task catalogue capabilities accept only known providers and keep old responses default-off', async () => {
  for (const [returned, expected] of [
    [undefined, ['x', 'reddit']], [null, ['x', 'reddit']], ['website', ['x', 'reddit']],
    [['x', 'reddit', 'telegram_bot', 'website', 'browser_click'], ['x', 'reddit', 'telegram_bot', 'website']],
    [[], []],
  ]) {
    const { service } = await setup({ tasks: { view: true } }, async () => ({ manualEvidenceProviders: returned }));
    assert.deepEqual(structuredClone((await service.getCatalogue()).manualEvidenceProviders), expected);
  }
});

for (const [operation, invoke] of writes) {
  test(`view-only task role cannot ${operation} or dispatch a write`, async () => {
    const { service, calls } = await setup({ tasks: { view: true, edit: false }, settings: { edit: true } });
    await assert.rejects(invoke(service), /Tasks → Edit/);
    assert.equal(calls.length, 0);
  });
}

test('settings-only and edit-without-view roles do not load private task evidence', async () => {
  for (const permissions of [null, { settings: { view: true, edit: true } }, { tasks: { view: false, edit: true } }]) {
    const { service, calls } = await setup(permissions);
    await assert.rejects(service.getCatalogue(), /Tasks → View/);
    await assert.rejects(service.getSocialEvidence(), /Tasks → View/);
    for (const [, invoke] of writes) await assert.rejects(invoke(service), /Tasks → Edit/);
    assert.equal(calls.length, 0);
  }
});

test('edit role dispatches existing endpoint modes and preserves task/evidence identity', async () => {
  const { service, calls } = await setup({ tasks: { view: true, edit: true } }, async (_name, body) => ({ task: body.task ?? { id: body.taskId } }));
  for (const [, invoke] of writes) await invoke(service);
  assert.deepEqual(calls.map(({ name, body }) => [name, body.mode]), [
    ['admin-tasks', 'upsert'], ['admin-tasks', 'upsert'],
    ['admin-tasks', 'set_active'], ['admin-tasks', 'set_active'],
    ['admin-social-task-evidence', 'review'], ['admin-social-task-evidence', 'review'],
  ]);
  assert.equal(calls[1].body.task.id, 'existing-task');
  assert.equal(calls[2].body.taskId, 'existing-task');
  assert.equal(calls[2].body.isActive, true);
  assert.equal(calls[3].body.isActive, false);
  assert.equal(calls[4].body.evidenceId, 'evidence');
  assert.equal(calls[5].body.reviewNote, 'Not the required action');
});

test('client task checks use current store state rather than cached authority', async () => {
  const { service, state, calls } = await setup({ tasks: { view: true, edit: true } });
  await service.setActive('task', true);
  state.permissions.tasks.edit = false;
  await assert.rejects(service.setActive('task', false), /Tasks → Edit/);
  await service.getCatalogue();
  state.permissions.tasks.view = false;
  await assert.rejects(service.getSocialEvidence(), /Tasks → View/);
  assert.equal(calls.length, 2);
  state.sessionToken = null;
  await assert.rejects(service.getCatalogue(), /Administrator session unavailable/);
  assert.equal(calls.length, 2);
});

test('server denials remain failures and give operation-specific permission guidance', async () => {
  const { service } = await setup({ tasks: { view: true, edit: true } }, async () => { throw new Error('Permission denied.'); });
  await assert.rejects(service.getCatalogue(), /Tasks → View/);
  await assert.rejects(service.getSocialEvidence(), /Tasks → View/);
  await assert.rejects(service.setActive('task', true), /Tasks → Edit/);
});

test('routed task component has read-only UI guards in addition to service/server checks (source contract)', async () => {
  const source = await readSource('client/src/features/admin/components/sections/TaskManagementSection.tsx');
  assert.match(source, /useAdminStore\(state => state\.hasPermission\("tasks", "view"\)\)/);
  assert.match(source, /const canEdit = useAdminStore\(state => state\.hasPermission\("tasks", "view"\) && state\.hasPermission\("tasks", "edit"\)\)/);
  assert.match(source, /if \(!canView\)\s*\{\s*setLoading\(false\);\s*return;/);
  assert.match(source, /Read-only task access/);
  assert.match(source, /\{canEdit && \(\s*<Card/); // Builder/create/save/activation checkbox.
  assert.match(source, /\{canEdit && <div className="flex shrink-0 gap-2">/); // Edit/activate/deactivate.
  assert.match(source, /\{canEdit && <>\s*<label/); // Review note/approve/reject.
   assert.match(source, /if \(!canEdit \|\| saving \|\| mutationLock\.current\) return;/);
   assert.match(source, /if \(!canEdit \|\| reviewingEvidenceId \|\| mutationLock\.current\) return;/);
  assert.match(source, /action === "rejected" && !reviewNotes\[item\.id\]\?\.trim\(\)/);
  assert.doesNotMatch(source, /hasPermission\("settings"/);
});
