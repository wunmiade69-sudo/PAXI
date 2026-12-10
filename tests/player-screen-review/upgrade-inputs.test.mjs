import test from 'node:test';
import assert from 'node:assert/strict';
import { hookHarness, loadFeature } from './helpers.mjs';

test('pool input rejects malformed, negative, nonfinite and coerced amounts', async () => {
  const { validPoolAmount, validPoolDefinition } = await loadFeature('supabase/functions/_shared/rewardPoolInput.ts');
  for (const amount of [NaN, Infinity, -1, '3', null, {}, Number.MAX_VALUE]) assert.equal(validPoolAmount(amount, true), false);
  assert.equal(validPoolAmount(0, true), true); assert.equal(validPoolAmount(0, false), false);
  assert.equal(validPoolAmount(0.00000001, false), true);
  const pool = { name: 'Task pool', category: 'task', currency: 'points', totalAllocated: 0 };
  assert.equal(validPoolDefinition(pool), true);
  for (const patch of [{ currency: 'btc' }, { name: ' ' }, { category: {} }, { totalAllocated: '12junk' }]) assert.equal(validPoolDefinition({ ...pool, ...patch }), false);
});

test('UTC day hook schedules the next boundary and refreshes on focus without repeated polling', async () => {
  const harness = hookHarness(); const callbacks = new Map(); const timers = [];
  let now = '2026-12-03T23:59:59.000Z';
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } }
  const events = { addEventListener: (name, fn) => callbacks.set(name, fn), removeEventListener: name => callbacks.delete(name) };
  const { useUtcDay } = await loadFeature('client/src/features/checkins/hooks/useUtcDay.ts', harness.imports, {
    Date: Clock, window: { ...events, setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {} }, document: events,
  });
  harness.mount(useUtcDay); await harness.flush(); assert.equal(harness.tree, '2026-12-03'); assert.equal(timers[0].delay, 1050);
  now = '2026-12-04T00:00:00.050Z'; timers[0].fn(); await harness.flush();
  assert.equal(harness.tree, '2026-12-04'); assert.equal(timers.length, 2);
  now = '2026-12-05T09:00:00Z'; callbacks.get('focus')(); await harness.flush(); assert.equal(harness.tree, '2026-12-05');
  harness.unmount(); assert.equal(callbacks.size, 0);
});
