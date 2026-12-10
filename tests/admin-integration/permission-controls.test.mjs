import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSection, nodes, find, text, ui, store } from './ui-harness.mjs';
import { loadFeature } from '../player-screen-review/helpers.mjs';

const rewardCurrency = await loadFeature('client/src/shared/utils/rewardCurrency.ts');

const timestamp = '2026-12-03T00:00:00Z';
const pool = { id: 'pool-test', name: 'Test pool', currency: 'tokens', category: 'mining', totalAllocated: 100, totalDistributed: 0, isActive: true };
const fixtures = [
  {
    section: 'Mining', capability: ['mining', 'configure'], labels: /^(💾 Create Tier|Save)$/, positive: /^Save$/,
    imports: (write) => ({ '../../services/miningAdminService': { listMiningConfigs: async () => [{ id: 'mining-test', tierCode: 'test', baseRatePerHour: 1, rewardCurrency: 'tokens', sessionDurationMinutes: 240, cooldownMinutes: 0, maxDailySessions: null, isActive: false }], saveMiningConfigs: write } }),
  },
  {
    section: 'Boosters', capability: ['marketplace', 'edit'], labels: /^(💾 Create Booster|Save Changes)$/, positive: /^Save Changes$/,
    imports: (write) => ({ '../../services/boosterAdminService': { listBoosters: async () => [{ id: 'booster-test', code: 'test', name: 'Test booster', priceAmount: 1, priceCurrency: 'usdt', imageUrl: '', isActive: false, isFeatured: false }], saveBoosters: write } }),
  },
  {
    section: 'Inventory', capability: ['inventory', 'edit'], labels: /^(💾 Create Item|Activate)$/, positive: /^Activate$/,
    imports: (write) => ({ '@/shared/components/common/ItemArtwork': { ItemArtwork: 'ItemArtwork' }, '../../services/itemsAdminService': { listItems: async () => [{ id: 'item-test', code: 'test', name: 'Test item', category: 'ticket', artworkUrl: '', listingPrice: null, isActive: false }], saveItem: write } }),
  },
  {
    section: 'Events', capability: ['settings', 'edit'], labels: /^(🚀 Create Event|Enable)$/, positive: /^Enable$/,
    imports: (write) => ({ '../../services/eventsAdminService': { listEvents: async () => [{ id: 'event-test', name: 'Test event', effectType: 'xp_rate', multiplierValue: 2, startsAt: timestamp, endsAt: timestamp, isActive: false }], createEvent: write, setEventActive: write } }),
  },
  {
    section: 'SecretCodes', capability: ['settings', 'edit'], labels: /^(Create Code|Enable)$/, positive: /^Enable$/,
    imports: (write) => ({ '../../services/secretCodesAdminService': { listSecretCodeCatalog: async () => ({ codes: [{ id: 'code-test', code: 'TEST', rewardType: 'currency', currency: 'points', amount: 1, claimCount: 0, maxClaims: 1, isActive: false }], items: [] }), createSecretCode: write, setSecretCodeActive: write } }),
  },
  {
    section: 'Jackpot', capability: ['jackpot', 'manage'], labels: /^(Create Pool|🔒 Lock Pool|🎲 Draw Winner)$/, positive: /^🔒 Lock Pool$/,
    imports: (write) => ({ '../../services/jackpotAdminService': { listJackpotPools: async () => [{ id: 'jackpot-test', name: 'Test jackpot', currency: 'usdt', currentAmount: 1, status: 'active' }], listJackpotWinners: async () => [], createJackpotPool: write, lockJackpotPool: write, drawJackpotWinner: write } }),
  },
  {
    section: 'GuildVipCampaigns', capability: ['reward_pools', 'edit'], labels: /^(Save Campaign|Activate)$/, positive: /^Activate$/,
    imports: (write) => ({ '../../services/guildVipCampaignAdminService': { guildVipCampaignAdminService: { getCatalogue: async () => ({ campaigns: [{ id: 'campaign-test', name: 'Test campaign', status: 'draft' }], wars: [], pools: [] }), upsert: write, setActive: write } } }),
  },
  {
    section: 'Referrals', capability: ['referrals', 'manage'], labels: /^Save pool$/, positive: /^Save pool$/,
    imports: (write) => ({ '../../services/referralsAdminService': { listReferralData: async () => ({ milestones: [{ id: 'milestone-test', milestoneCount: 1, rewardType: 'currency', amount: 1, currency: 'points', rewardPoolId: 'pool-test', rewardPoolAvailable: 10 }], pools: [], topReferrers: [] }), saveMilestone: write } }),
  },
  {
    section: 'PaxiShield', capability: ['paxi_shield', 'manage'], labels: /^(Resolve|Assign to Me)$/, positive: /^Assign to Me$/,
    imports: (write) => ({ '@features/security/services/securityService': { getSecurityFlags: async () => [{ id: 'flag-test', user_id: 'user-test', flag_type: 'test', severity: 'low', description: 'Test flag', triggered_at: timestamp, is_active: true }], getManualReviewQueue: async () => [{ id: 'review-test', user_id: 'user-test', reason: 'Test review', status: 'pending', created_at: timestamp }], resolveSecurityFlag: write, updateReviewQueueItemStatus: write } }),
  },
  {
    section: 'Notifications', capability: ['settings', 'edit'], labels: /^(Save Announcement Ticker|Save as Draft|🚀 Send Now)$/, positive: /^Save Announcement Ticker$/,
    imports: (write) => ({ '../../services/globalSettingsService': { GlobalSettingsService: { getSetting: async () => ({ value: { text: 'Persisted test announcement', active: false } }), getLastError: () => '', updateSetting: write } }, '../../services/broadcastAdminService': { listBroadcasts: async () => [{ id: 'broadcast-test', title: 'Test broadcast', body: 'Fixture only', status: 'draft', audience: 'all', createdAt: timestamp }], createBroadcast: write, sendBroadcast: write } }),
  },
  {
    section: 'Users', capability: ['users', 'ban'], labels: /^(Ban|Unban)$/, positive: /^Unban$/,
    imports: (write) => ({ '../../services/usersAdminService': { listUsers: async () => [false, true].map((isBanned) => ({ id: `user-test-${isBanned}`, firstName: 'Test', telegramId: '0', createdAt: timestamp, isBanned })), banUser: write, unbanUser: write } }),
  },
  {
    section: 'Spins', capability: ['settings', 'edit'], labels: /^(Save|Disable)$/, positive: /^Save$/,
    imports: (write) => ({ '../../services/spinRewardsAdminService': { listSpinRewards: async () => [{ id: 'reward-test', icon: '', label: 'Test reward', rewardType: 'currency', weight: 1, isActive: true }], updateSpinRewardWeight: write, setSpinRewardActive: write } }),
  },
  {
    section: 'RewardPools', capability: ['reward_pools', 'edit'], labels: /^(Create Pool|Increase allocation)$/, positive: /^Increase allocation$/,
    prepare: (tree) => find(tree, (node) => node.type === 'Input' && node.props['aria-label'] === 'Increase Test pool allocation in PAXI').props.onChange({ target: { value: '1' } }),
    imports: (write) => ({ '../../services/rewardPoolsAdminService': { listRewardPools: async () => [pool], createRewardPool: write, topUpRewardPool: write, listRewardPoolLedger: async () => ({ transactions: [], total: 0 }), getRewardPoolLedgerForExport: async () => [] } }),
  },
  {
    section: 'Promotions', capability: ['settings', 'edit'], labels: /^Save/, positive: /^Save/,
    imports: (write) => ({ '../../services/globalSettingsService': { GlobalSettingsService: { getSetting: async () => ({ value: { active: false, title: 'Test campaign', body: 'Fixture only', imageUrl: '/manus-storage/test.webp', altText: 'Test artwork', ctaLabel: 'Explore', ctaPath: '/marketplace' } }), getLastError: () => '', updateSetting: write } } }),
  },
];

for (const spec of fixtures) {
  test(`${spec.section}: view-only controls and closures reject writes; exact existing ${spec.capability.join('.')} capability permits the mock action`, async () => {
    let writable = false;
    const writes = [];
    const state = { sessionToken: 'synthetic-test-session', adminSession: { adminUserId: 'admin-test' }, hasPermission: (scope, action) => action === 'view' || writable && scope === spec.capability[0] && action === spec.capability[1] };
    const runner = await loadSection(`${spec.section}Section`, {
      '@/shared/components/ui': ui, '@stores/adminStore': store(state),
      '@/shared/utils/rewardCurrency': rewardCurrency,
      ...spec.imports(async (...args) => { writes.push(args); return {}; }),
    });
    runner.render(); await runner.flush(); let tree = runner.render();
    if (spec.prepare) { spec.prepare(tree); tree = runner.render(); }
    const actions = nodes(tree).filter((node) => ['Button', 'button'].includes(node.type) && spec.labels.test(text(node)));
    assert.ok(actions.length > 0, 'Fixture must expose actual mutation callbacks');
    for (const action of actions) {
      assert.equal(action.effectiveDisabled, true, `${text(action)} must be read-only`);
      await action.props.onClick();
    }
    await runner.flush();
    assert.equal(writes.length, 0, 'Even direct invocation of a disabled callback must not call a mutation service');
    if (spec.section === 'Users') assert.equal(find(tree, (node) => node.type === 'Button' && text(node) === 'Search').effectiveDisabled, false);
    if (spec.section === 'Spins') assert.equal(find(tree, (node) => node.type === 'button' && text(node).includes('Normal')).effectiveDisabled, false);
    if (spec.section === 'RewardPools') assert.equal(find(tree, (node) => node.type === 'Button' && text(node) === 'View Ledger').effectiveDisabled, false);
    writable = true; tree = runner.render();
    const action = find(tree, (node) => ['Button', 'button'].includes(node.type) && spec.positive.test(text(node)));
    assert.equal(action.effectiveDisabled, false, 'Correct existing capability must not be made unusable');
    await action.props.onClick(); await runner.flush();
    assert.equal(writes.length, 1);
  });
}

test('spin-only roles see the actual settings.view requirement without an unusable load or invented grant', async () => {
  let reads = 0;
  const runner = await loadSection('SpinsSection', {
    '@/shared/components/ui': ui,
    '@stores/adminStore': store({ sessionToken: 'synthetic', hasPermission: (scope) => scope === 'spins' }),
    '../../services/spinRewardsAdminService': { listSpinRewards: async () => { reads++; return []; }, updateSpinRewardWeight: async () => assert.fail('No write'), setSpinRewardActive: async () => assert.fail('No write') },
  });
  runner.render(); await runner.flush(); const tree = runner.render();
  assert.match(text(tree), /requires settings.view/); assert.equal(reads, 0);
});

test('notification ticker failed reads show unavailable state rather than sample economics and cannot be saved', async () => {
  const writes = [];
  const runner = await loadSection('NotificationsSection', {
    '@/shared/components/ui': ui,
    '@stores/adminStore': store({ sessionToken: 'synthetic', hasPermission: () => true }),
    '../../services/globalSettingsService': { GlobalSettingsService: { getSetting: async () => null, getLastError: () => 'Configuration unavailable', updateSetting: async (...args) => writes.push(args) } },
    '../../services/broadcastAdminService': { listBroadcasts: async () => [], createBroadcast: async () => {}, sendBroadcast: async () => {} },
  });
  runner.render(); await runner.flush(); const tree = runner.render();
  assert.match(text(tree), /Ticker configuration unavailable/);
  assert.equal(find(tree, (node) => node.type === 'Input' && node.props.label === 'Ticker Text').props.value, '');
  const save = find(tree, (node) => node.type === 'Button' && text(node) === 'Save Announcement Ticker');
  assert.equal(save.effectiveDisabled, true);
  await save.props.onClick(); assert.equal(writes.length, 0);
});

test('Streak recovery is policy-only, needs no users lookup, exposes no manual bypass, and preserves audit guidance', async () => {
  // No store, user service, recovery service or network import is supplied:
  // restoring the dead lookup/form causes this executable regression to fail.
  const runner = await loadSection('StreakRestoreSection', { '@/shared/components/ui': ui });
  const tree = runner.render(); await runner.flush();
  assert.match(text(tree), /Streak recovery/);
  assert.match(text(tree), /three verified ads/);
  assert.match(text(tree), /four recoveries per UTC calendar month/);
  assert.match(text(tree), /no admin bypass/);
  assert.match(text(tree), /release gat/);
  assert.match(text(tree), /disabled by default/);
  assert.match(text(tree), /provider-qualified rewarded shows/);
  assert.match(text(tree), /does not confirm that recovery is enabled/);
  assert.match(text(tree), /Historical administrator actions remain accessible in Audit Logs/);
  assert.equal(nodes(tree).some((node) => ['Button', 'button', 'Input', 'input', 'form'].includes(node.type)), false);
});

test('Lucky Draw blocks view-only configuration/settlement, keeps selection and preflight readable, and permits a scoped mock save', async () => {
  let writable = false; const writes = []; let previews = 0;
  const state = { sessionToken: 'synthetic-test-session', hasPermission: (scope, action) => action === 'view' || writable && scope === 'lucky_draw' && action === 'manage' };
  const event = { id: 'draw-test', name: 'Test draw', entryCostAmount: 1, entryCurrency: 'usdt', startsAt: timestamp, endsAt: timestamp, status: 'active', prizes: [{ id: 'prize-test', rank: 1, rewardConfigId: 'reward-test', rewardPoolId: 'pool-test', quantityAvailable: 1, isActive: true }] };
  const write = async (...args) => { writes.push(args); return {}; };
  const runner = await loadSection('LuckyDrawSection', {
    '@/shared/components/ui': ui, '@stores/adminStore': store(state),
    '../../services/luckyDrawAdminService': {
      listLuckyDrawEvents: async () => [event],
      listTicketBundles: async () => [{ id: 'bundle-test', quantity: 1, priceAmount: 1, priceCurrency: 'usdt', isActive: false }],
      listLuckyDrawPrizeOptions: async () => ({ rewardConfigs: [{ id: 'reward-test', label: 'Test reward', type: 'currency', currencyType: 'usdt', amount: 1 }], rewardPools: [{ id: 'pool-test', name: 'Test pool', currency: 'usdt', isActive: true, totalAllocated: 10, totalDistributed: 0 }] }),
      getLuckyDrawSettlementPreview: async () => { previews++; return { ready: true, canSettle: true, totalEntries: 1, prizeCount: 1, winnerSlots: 1, poolRequirements: [], reasons: [], confirmationText: 'TEST ONLY' }; },
      saveLuckyDrawEvent: write, saveTicketBundles: write, saveLuckyDrawPrizes: write, settleLuckyDraw: write,
    },
  });
  runner.render(); await runner.flush(); let tree = runner.render();
  const actions = nodes(tree).filter((node) => node.type === 'Button' && /^(Save|Add bundle|Create draw|Add prize tier|Save funded tiers)$/.test(text(node)));
  assert.ok(actions.length >= 5);
  for (const action of actions) { assert.equal(action.effectiveDisabled, true, text(action)); await action.props.onClick(); }
  assert.equal(writes.length, 0);
  assert.equal(find(tree, (node) => node.type === 'Select' && node.props.label === 'Selected draw').effectiveDisabled, false);
  const preflight = find(tree, (node) => node.type === 'Button' && text(node) === 'Run settlement preflight');
  assert.equal(preflight.effectiveDisabled, false);
  await preflight.props.onClick(); tree = runner.render();
  assert.equal(previews, 1);
  assert.match(text(tree), /Settlement preflight/);
  // A stale server response claiming canSettle must not expose a view-only write.
  assert.equal(nodes(tree).some((node) => node.type === 'Button' && /credit payouts/.test(text(node))), false);
  writable = true; tree = runner.render();
  const save = find(tree, (node) => node.type === 'Button' && text(node) === 'Save');
  assert.equal(save.effectiveDisabled, false); await save.props.onClick();
  assert.equal(writes.length, 1);
});
