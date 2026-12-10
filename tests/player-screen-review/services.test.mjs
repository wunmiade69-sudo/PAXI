import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseMock, loadFeature } from './helpers.mjs';

const base = 'client/src/features/';
const ok = (data) => ({ data, error: null });
const failed = { data: null, error: { message: 'offline read failed' } };
class FunctionsHttpError extends Error {
  constructor(message, payload) { super(message); this.context = { json: async () => payload }; }
}
const numberUtils = await loadFeature('client/src/shared/utils/numberUtils.ts');
const importsFor = (db) => ({
  '@lib/supabase/supabaseClient': { supabase: db.supabase },
  '@supabase/supabase-js': { FunctionsHttpError },
  '@/shared/utils/numberUtils': numberUtils,
  '@/lib/config/configService': { configService: { getConfig: () => ({ supabaseUrl: 'https://offline.invalid' }) } },
});

for (const [name, data] of Object.entries({
  null: null, missing: {}, stringGrant: { granted: 'false', nextEligibleAt: '2026-12-04T00:00:00Z' },
  numericGrant: { granted: 1, nextEligibleAt: '2026-12-04T00:00:00Z' },
  invalidDate: { granted: true, nextEligibleAt: 'not a date' },
  array: [{ granted: true, nextEligibleAt: '2026-12-04T00:00:00Z' }],
})) {
  test(`ordinary ad claim rejects malformed ${name}`, async () => {
    const db = databaseMock({ 'invoke:automatic-interstitial': ok(data) });
    const service = await loadFeature(`${base}ads/services/adRewardService.ts`, importsFor(db));
    await assert.rejects(service.claimAutomaticAdSlot(), /could not be confirmed/);
    assert.equal(db.calls[0].args.body.action, 'claim');
  });
}

for (const remainingMs of ['0', -1, NaN, Infinity, undefined]) {
  test(`ordinary ad status rejects invalid remainingMs ${String(remainingMs)}`, async () => {
    const db = databaseMock({ 'invoke:automatic-interstitial': ok({ remainingMs, nextEligibleAt: '2026-12-04T00:00:00Z' }) });
    const service = await loadFeature(`${base}ads/services/adRewardService.ts`, importsFor(db));
    await assert.rejects(service.getAutomaticAdStatus(), /could not be confirmed/);
  });
}

test('ordinary ad accepts actual true/false and finite zero/positive cooldown without coercion', async () => {
  const nextEligibleAt = '2026-12-04T00:00:00Z';
  const db = databaseMock({ 'invoke:automatic-interstitial': [ok({ granted: false, nextEligibleAt }),
    ok({ granted: true, nextEligibleAt }), ok({ remainingMs: 0, nextEligibleAt }), ok({ remainingMs: 2400000, nextEligibleAt })] });
  const service = await loadFeature(`${base}ads/services/adRewardService.ts`, importsFor(db));
  assert.equal((await service.claimAutomaticAdSlot()).granted, false);
  assert.equal((await service.claimAutomaticAdSlot()).granted, true);
  assert.equal((await service.getAutomaticAdStatus()).remainingMs, 0);
  assert.equal((await service.getAutomaticAdStatus()).remainingMs, 2400000);
});

test('ordinary ad preserves SDK/HTTP failures rather than manufacturing an eligible slot', async () => {
  const db = databaseMock({ 'invoke:automatic-interstitial': [failed,
    { data: null, error: new FunctionsHttpError('SDK error', { error: 'Not authenticated' }) }] });
  const service = await loadFeature(`${base}ads/services/adRewardService.ts`, importsFor(db));
  await assert.rejects(service.getAutomaticAdStatus(), /offline read failed/);
  await assert.rejects(service.claimAutomaticAdSlot(), /Not authenticated/);
});

const purchases = [
  ['booster', 'boosters/services/boosterService.ts', 'purchaseBooster', 'purchase-booster', 'booster'],
  ['VIP', 'vip/services/vipService.ts', 'purchaseVipTier', 'purchase-vip', 'membership'],
  ['marketplace', 'marketplace/services/marketplaceService.ts', 'purchaseMarketplaceItem', 'buy-marketplace-item', null],
  ['withdrawal', 'wallet/services/withdrawService.ts', 'requestWithdrawal', 'withdraw-request', 'request'],
];
for (const [label, path, method, endpoint, envelope] of purchases) {
  const argument = label === 'withdrawal' ? { currency: 'usdt', amount: 5, destinationAddress: '0x' + 'a'.repeat(40) } : 'server-id';
  test(`${label} rejects missing or malformed confirmation records`, async () => {
    for (const data of [null, {}, envelope ? { [envelope]: {} } : { id: '' }]) {
      const db = databaseMock({ [`invoke:${endpoint}`]: ok(data) });
      const service = await loadFeature(base + path, importsFor(db));
      await assert.rejects(service[method](argument), /could not be confirmed/);
    }
  });
  test(`${label} accepts local endpoint row/row-array confirmation and sends no caller identity`, async () => {
    for (const record of [{ id: 'confirmed-row' }, [{ id: 'confirmed-row' }]]) {
      const db = databaseMock({ [`invoke:${endpoint}`]: ok(envelope ? { [envelope]: record } : record) });
      const service = await loadFeature(base + path, importsFor(db));
      await service[method](argument);
      assert.equal(db.calls[0].invoke, endpoint);
      assert.equal(Object.hasOwn(db.calls[0].args.body, 'userId'), false);
      assert.equal(Object.hasOwn(db.calls[0].args.body, 'user_id'), false);
    }
  });
  test(`${label} preserves a failed server mutation`, async () => {
    const db = databaseMock({ [`invoke:${endpoint}`]: failed });
    const service = await loadFeature(base + path, importsFor(db));
    await assert.rejects(service[method](argument), /offline read failed/);
  });
}

test('conversion rejects absent, nonfinite, empty and nonpositive credited amounts', async () => {
  for (const paxi_credited of [undefined, null, '', ' ', 'garbage', 'Infinity', 0, -1, true]) {
    const db = databaseMock({ 'invoke:convert-points': ok({ result: { paxi_credited } }) });
    const service = await loadFeature(`${base}wallet/services/pointsConversionService.ts`, importsFor(db));
    await assert.rejects(service.convertPointsToPaxi(100), /could not be confirmed/);
  }
});

test('conversion accepts positive numeric server credit and preserves the requested points', async () => {
  for (const paxi_credited of [1.25, '1.25']) {
    const db = databaseMock({ 'invoke:convert-points': ok({ result: { paxi_credited } }) });
    const service = await loadFeature(`${base}wallet/services/pointsConversionService.ts`, importsFor(db));
    assert.equal((await service.convertPointsToPaxi(100)).paxiCredited, 1.25);
    assert.equal(db.calls[0].args.body.pointsAmount, 100);
  }
});

test('reward reads rely on profile-scoped RLS, normalize tokens and retain unknown source labels', async () => {
  const db = databaseMock({ 'from:reward_claims': [ok([{ id: 'claim', reference_type: 'checkin',
    reward_config: { type: 'currency', currency_type: 'tokens', amount: '3', label: 'Reward' } }]), ok([{ id: 'claim' }])] });
  const { RewardsService } = await loadFeature(`${base}rewards/services/rewardsService.ts`, importsFor(db));
  const history = await RewardsService.getRewardHistory();
  assert.equal(history[0].currencyType, 'paxi');
  assert.equal(history[0].source, 'checkin');
  assert.equal((await RewardsService.getClaimStats()).claimed, 1);
  assert.equal(db.calls.some((call) => call.auth), false);
  assert.equal(db.calls.some((call) => call.methods?.some(([name]) => name === 'eq')), false);
});

test('failed reward reads are not returned as an empty successful history/statistic', async () => {
  const db = databaseMock({ 'from:reward_claims': failed });
  const { RewardsService } = await loadFeature(`${base}rewards/services/rewardsService.ts`, importsFor(db));
  await assert.rejects(RewardsService.getRewardHistory(), /could not be loaded/);
  await assert.rejects(RewardsService.getClaimStats(), /could not be loaded/);
});

test('Lucky Draw distinguishes absent event from failed/malformed event and summary reads', async () => {
  for (const response of [failed, ok({ id: 'draw', ends_at: 'invalid' })]) {
    const db = databaseMock({ 'from:lucky_draw_events': response });
    const { LuckyDrawService } = await loadFeature(`${base}lucky-draw/services/luckyDrawService.ts`, importsFor(db));
    await assert.rejects(LuckyDrawService.getActiveEvent(), /could not be/);
  }
  const db = databaseMock({ 'from:lucky_draw_events': [ok(null), ok({ id: 'draw', ends_at: '2027-01-01T00:00:00Z' })],
    'rpc:get_lucky_draw_event_summary': failed });
  const { LuckyDrawService } = await loadFeature(`${base}lucky-draw/services/luckyDrawService.ts`, importsFor(db));
  assert.equal(await LuckyDrawService.getActiveEvent(), null);
  await assert.rejects(LuckyDrawService.getActiveEvent(), /totals could not be loaded/);
  assert.equal(db.calls[0].methods.at(-1)[0], 'maybeSingle');
});

test('Lucky Draw distinguishes no saved entry from failed canonical-profile/entry reads', async () => {
  const db = databaseMock({ 'from:users': ok({ id: 'public-profile' }), 'from:lucky_draw_entries': [ok(null), failed] });
  const { LuckyDrawService } = await loadFeature(`${base}lucky-draw/services/luckyDrawService.ts`, importsFor(db));
  assert.equal(await LuckyDrawService.getUserEntry('draw'), null);
  await assert.rejects(LuckyDrawService.getUserEntry('draw'), /could not be loaded/);
  assert.ok(db.calls.find((call) => call.table === 'lucky_draw_entries').methods.some((row) => row[0] === 'eq' && row[1] === 'user_id' && row[2] === 'public-profile'));
  const failedDb = databaseMock({ 'from:users': failed });
  const service = await loadFeature(`${base}lucky-draw/services/luckyDrawService.ts`, importsFor(failedDb));
  await assert.rejects(service.LuckyDrawService.getUserEntry('draw'), /could not be loaded/);
});

test('Lucky Draw prize and standings failures propagate; valid empty arrays stay empty', async () => {
  const db = databaseMock({ 'from:lucky_draw_prizes': [failed, ok([])], 'rpc:get_lucky_draw_top_entrants': [failed, ok([])] });
  const { LuckyDrawService } = await loadFeature(`${base}lucky-draw/services/luckyDrawService.ts`, importsFor(db));
  await assert.rejects(LuckyDrawService.getEventPrizes('draw'), /could not be loaded/);
  assert.equal((await LuckyDrawService.getEventPrizes('draw')).length, 0);
  await assert.rejects(LuckyDrawService.getTopEntrants('draw'), /could not be loaded/);
  assert.equal((await LuckyDrawService.getTopEntrants('draw')).length, 0);
});

test('Mystery Box inventory, config and key failures cannot look like empty/sufficient ownership', async () => {
  const config = { id: 'config', box_item_id: 'box', key_item_id: 'key', name: 'bronze' };
  for (const stage of ['inventory', 'config', 'key']) {
    const db = databaseMock({ 'auth:getUser': ok({ user: { id: 'auth-id' } }),
      'from:user_inventory': stage === 'inventory' ? [failed] : [ok([{ id: 'owned', item_id: 'box', quantity: 1 }]), failed],
      'from:mystery_box_config': stage === 'config' ? failed : ok([config]) });
    const { MysteryBoxService } = await loadFeature(`${base}mystery-boxes/services/mysteryBoxService.ts`, importsFor(db));
    await assert.rejects(MysteryBoxService.getUserBoxes(), /could not be loaded/);
  }
});

test('Mystery Box opening rejects missing confirmation and accepts real reward row', async () => {
  const db = databaseMock({ 'auth:getSession': ok({ session: { user: { id: 'auth-id' } } }),
    'invoke:open-mystery-box': [ok({}), ok([{ mystery_box_opening_id: 'opening', reward_label: '3 PTS', reward_type: 'currency', currency_type: 'points', amount: '3' }])] });
  const { MysteryBoxService } = await loadFeature(`${base}mystery-boxes/services/mysteryBoxService.ts`, importsFor(db));
  assert.match((await MysteryBoxService.openBox('box')).error, /could not be confirmed/);
  const result = await MysteryBoxService.openBox('box');
  assert.equal(result.openingId, 'opening');
  assert.equal(result.reward.amount, 3);
});

test('Spin rejects missing/malformed reward identity and accepts local table-return row', async () => {
  const db = databaseMock({ 'invoke:spin-wheel-spin': [ok({}), ok({ reward_config_id: 'r', reward_label: '3 PTS', reward_type: 'fake' }),
    ok([{ reward_config_id: 'r', reward_label: '3 PTS', reward_type: 'currency', amount: '3' }])] });
  const { SpinService } = await loadFeature(`${base}spins/services/spinService.ts`, importsFor(db));
  await assert.rejects(SpinService.executeSpin(), /could not be confirmed/);
  await assert.rejects(SpinService.executeSpin(), /could not be confirmed/);
  const result = await SpinService.executeSpin();
  assert.equal(result.rewardConfigId, 'r');
  assert.equal(result.amount, 3);
  assert.equal(result.itemQuantity, null);
});

test('wheel presentation lands every segment correctly over successive spins', async () => {
  const { rotationForSegment } = await loadFeature(`${base}spins/utils/wheelRotation.ts`);
  for (const count of [3, 7, 8, 12]) {
    let start = 0;
    for (let spin = 0; spin < 4; spin++) for (let index = 0; index < count; index++) {
      const end = rotationForSegment(start, index, count);
      const target = ((270 - (index + 0.5) * 360 / count) % 360 + 360) % 360;
      assert.ok(Math.abs(((end % 360 + 360) % 360) - target) < 1e-7);
      assert.ok(end - start >= 1800);
      start = end;
    }
  }
});
