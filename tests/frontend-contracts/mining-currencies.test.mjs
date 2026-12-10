import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule, readSource } from './helpers.mjs';
import { getMiningCurrencyLabel } from '../../client/src/features/mining/utils/miningCurrency.ts';

const NOW = Date.parse('2026-12-02T12:00:00Z');
class FixedDate extends Date { static now() { return NOW; } }

function sessionRow(currency, amount, overrides = {}) {
  return {
    id: `synthetic-${currency}-${amount}`, user_id: 'synthetic-user', mining_config_id: 'synthetic-config',
    tier_code_snapshot: 'server-tier', rate_snapshot: '2', currency_snapshot: currency,
    started_at: '2026-12-02T10:00:00Z', ends_at: '2026-12-02T11:00:00Z',
    claimed_at: '2026-12-02T11:00:00Z', tokens_earned: amount, status: 'claimed', ...overrides,
  };
}

async function setup(history = [], activeSession = null) {
  const queries = [];
  const supabase = {
    from(table) {
      assert.equal(table, 'mining_sessions');
      const query = { steps: [] };
      queries.push(query);
      const result = () => ({ data: query.steps.some(([method]) => method === 'eq') ? activeSession : history, error: null });
      const builder = new Proxy({}, {
        get(_target, method) {
          if (method === 'then') return (resolve, reject) => Promise.resolve(result()).then(resolve, reject);
          assert.ok(['select', 'eq', 'neq', 'order', 'limit', 'maybeSingle'].includes(method), `Unexpected mutation or query method: ${String(method)}`);
          return (...args) => {
            query.steps.push([method, ...args]);
            return method === 'maybeSingle' ? Promise.resolve(result()) : builder;
          };
        },
      });
      return builder;
    },
    functions: { invoke() { throw new Error('Mining actions are prohibited in statistics tests'); } },
  };
  const service = await loadModule('client/src/features/mining/services/miningService.ts', {
    '@supabase/supabase-js': { FunctionsHttpError: class FunctionsHttpError extends Error {} },
    '@lib/supabase/supabaseClient': { supabase },
  }, { Date: FixedDate });
  return { service, queries };
}

test('all supported mining currencies have distinct display labels', () => {
  assert.equal(getMiningCurrencyLabel('points'), 'PTS');
  assert.equal(getMiningCurrencyLabel('tokens'), 'PAXI');
  assert.equal(getMiningCurrencyLabel('usdt'), 'USDT');
});

test('recorded mining totals retain points, tokens, and USDT separately from live accrual', async () => {
  const history = [
    sessionRow('points', '1000.5'), sessionRow('points', '20.25'),
    sessionRow('tokens', '0.125'), sessionRow('tokens', '0.25'),
    sessionRow('usdt', '0.00000001'), sessionRow('usdt', '0.75'),
    sessionRow('usdt', null, { claimed_at: null, status: 'expired' }),
  ];
  const { service, queries } = await setup(history, sessionRow('usdt', null, { status: 'active', claimed_at: null }));
  const stats = await service.getMiningStatistics();
  assert.equal(stats.totalPoints, 1020.75);
  assert.equal(stats.totalTokens, 0.375);
  assert.equal(stats.totalUsdt, 0.75000001);
  assert.equal(stats.activeAmount, 2);
  assert.equal(stats.activeCurrency, 'usdt');
  assert.equal(stats.activeRatePerHour, 2);
  assert.equal(stats.claimedSessions, 6);
  assert.equal(stats.totalSessions, 8);
  assert.equal('totalEarnings' in stats, false);
  assert.ok(queries.some(({ steps }) => steps.some(([method, limit]) => method === 'limit' && limit === 1000)));
  assert.ok(queries.every(({ steps }) => steps.some(([method, columns]) => method === 'select' && columns.includes('tokens_earned::text') && columns.includes('currency_snapshot'))));
});

test('empty mining history reports zero for each currency with no invented rewards', async () => {
  const { service } = await setup();
  const stats = await service.getMiningStatistics();
  assert.equal(stats.totalPoints, 0);
  assert.equal(stats.totalTokens, 0);
  assert.equal(stats.totalUsdt, 0);
  assert.equal(stats.activeAmount, 0);
  assert.equal(stats.activeCurrency, null);
});

test('statistics read ledger amounts, not rates or elapsed-time estimates, for closed sessions', async () => {
  const { service } = await setup([sessionRow('usdt', '9.87654321', { rate_snapshot: '99999' })]);
  const stats = await service.getMiningStatistics();
  assert.equal(stats.totalUsdt, 9.87654321);
  assert.equal(stats.totalPoints, 0);
  assert.equal(stats.totalTokens, 0);
});

test('display-only accrual stays capped at the session snapshot without changing claim accounting', async () => {
  const { service } = await setup();
  const snapshot = { rateSnapshot: '1.25', startedAt: '2026-12-02T10:00:00Z', endsAt: '2026-12-02T11:00:00Z' };
  assert.equal(service.getAccruedMiningAmount(snapshot, Date.parse('2026-12-02T09:00:00Z')), 0);
  assert.equal(service.getAccruedMiningAmount(snapshot, Date.parse('2026-12-02T10:30:00Z')), 0.625);
  assert.equal(service.getAccruedMiningAmount(snapshot, NOW), 1.25);
});

test('routed mining/dashboard/profile use snapshot labels and separate USDT totals (source contract)', async () => {
  const mining = await readSource('client/src/features/mining/pages/MiningDashboardPage.tsx');
  const dashboard = await readSource('client/src/features/dashboard/pages/DashboardPage.tsx');
  const card = await readSource('client/src/features/dashboard/components/MiningStatusCard.tsx');
  const profile = await readSource('client/src/features/profile/pages/ProfilePage.tsx');
  assert.match(mining, /getMiningCurrencyLabel\(rewardCurrency\)/);
  assert.match(mining, /getMiningCurrencyLabel\(currentTier\.rewardCurrency\)/);
  assert.match(mining, /getMiningCurrencyLabel\(session\.currencySnapshot\)/);
  assert.match(dashboard, /getMiningCurrencyLabel\(miningSession\?\.currencySnapshot/);
  assert.match(card, /currencyLabel\?: MiningCurrencyLabel/);
  assert.match(profile, /miningStats\.totalPoints, 'points'/);
  assert.match(profile, /miningStats\.totalTokens, 'tokens'/);
  assert.match(profile, /miningStats\.totalUsdt, 'usdt'/);
  assert.match(profile, /getMiningCurrencyLabel\(miningStats\.activeCurrency\)/);
  assert.match(profile, /up to 1,000 recent closed sessions/);
  assert.doesNotMatch(mining + dashboard, /currencySnapshot === 'points' \? 'PTS' : 'PAXI'/);
});
