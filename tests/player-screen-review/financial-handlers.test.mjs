import test from 'node:test';
import assert from 'node:assert/strict';
import { action, commonImports, hookHarness, loadFeature, nodes, text, userState } from './helpers.mjs';

const base = 'client/src/features/';
const failRefresh = async () => { throw new Error('Refresh unavailable'); };
const uiState = await loadFeature('client/src/shared/state/uiState.ts');
const balanceFormat = await loadFeature('client/src/shared/utils/balanceFormat.ts');
const depositErrors = await loadFeature(`${base}wallet/services/depositErrorMessages.ts`);

async function walletFixture({ refresh = failRefresh, verify = { success: true, message: 'Deposit pending independent review.' }, info,
  copy = async () => {}, request = async () => {}, convert = async () => ({ paxiCredited: 1.25 }) } = {}) {
  const harness = hookHarness();
  const state = userState(); state.refreshBootstrap = refresh;
  const calls = [];
  const claim = { id: 'claim', expectedAmount: '5.01', status: 'open', expiresAt: new Date(Date.now() + 3600000).toISOString() };
  const { WalletPage } = await loadFeature(`${base}wallet/pages/WalletPage.tsx`, {
    ...commonImports(harness, state),
    '../hooks/useUsdtQuote': { useUsdtQuote: () => ({ quote: null, loading: false }) },
    '../components/UsdtRateNote': { UsdtRateNote: 'UsdtRateNote' },
    '@/lib/supabase/supabaseClient': { supabase: { functions: { invoke: async (name) => {
      calls.push(name);
      if (name === 'bsc-deposit-info') return { data: info ?? { recipient: '0x' + 'a'.repeat(40), confirmationsRequired: 12 }, error: null };
      if (name === 'bsc-deposit-claim') return { data: { claim }, error: null };
      if (name === 'verify-deposit') return { data: verify, error: null };
      throw new Error(`Unexpected offline endpoint ${name}`);
    } } } },
    '@/shared/utils/balanceFormat': balanceFormat, '@/shared/state/uiState': uiState,
    '../services/depositErrorMessages': depositErrors, '@/lib/clipboard': { copyTextToClipboard: copy },
    '../services/withdrawService': {
      getWithdrawalConfig: async () => ({ minAmount: 2, maxAmount: null, requestLimit: null, feeFlat: 0, feePercentage: 0 }),
      getMyWithdrawalRequests: async () => [], requestWithdrawal: async (args) => { calls.push(['withdraw', args]); return request(args); },
    },
    '../services/pointsConversionService': {
      getConversionRate: async () => ({ isUnlocked: true, minPointsPerConversion: 1, ratePointsPerPaxi: 100 }),
      convertPointsToPaxi: async (amount) => { calls.push(['convert', amount]); return convert(amount); },
    },
    '../services/walletHistoryService': { getMyDeposits: async () => [], getMyWalletTransactions: async () => [] },
  });
  harness.mount(WalletPage); await harness.flush();
  return { harness, calls };
}

const fill = (tree, label, value) => {
  const input = nodes(tree, (node) => node.type === 'Input' && node.props.label === label)[0];
  assert.ok(input, `Missing input ${label}`);
  input.props.onChange({ target: { value } });
};

const walletTab = (tree, tab) => nodes(tree, (node) => node.type === 'button' && node.key === tab)[0];

test('Wallet withdrawal stays confirmed when post-commit balance refresh fails', async () => {
  const { harness, calls } = await walletFixture();
  walletTab(harness.tree, 'withdraw').props.onClick(); await harness.flush();
  fill(harness.tree, 'Recipient Address (BEP20)', '0x' + 'b'.repeat(40));
  fill(harness.tree, 'Amount', '5'); await harness.flush();
  await action(harness.tree, 'Request Withdrawal').props.onClick(); await harness.flush();
  assert.match(text(harness.tree), /Withdrawal request confirmed/);
  assert.match(text(harness.tree), /do not submit again/);
  assert.doesNotMatch(text(harness.tree), /Withdrawal request could not continue/);
  assert.equal(calls.filter((call) => Array.isArray(call) && call[0] === 'withdraw').length, 1);
  assert.equal(nodes(harness.tree, (node) => node.props.label === 'Amount')[0].props.value, '');
});

test('Wallet conversion stays successful when wallet refresh fails', async () => {
  const { harness, calls } = await walletFixture();
  walletTab(harness.tree, 'swap').props.onClick(); await harness.flush();
  fill(harness.tree, 'Points to convert', '100'); await harness.flush();
  await action(harness.tree, 'Convert').props.onClick(); await harness.flush();
  assert.match(text(harness.tree), /Conversion confirmed: \+1\.2500 PAXI/);
  assert.match(text(harness.tree), /do not convert again/);
  assert.equal(calls.filter((call) => Array.isArray(call) && call[0] === 'convert').length, 1);
});

test('Wallet deposit submission keeps server-confirmed pending review distinct from credit/refresh failure', async () => {
  const { harness, calls } = await walletFixture();
  walletTab(harness.tree, 'deposit').props.onClick(); await harness.flush();
  const hashInput = nodes(harness.tree, (node) => node.type === 'Input' && node.props.placeholder?.startsWith('Enter BSC Transaction'))[0];
  hashInput.props.onChange({ target: { value: '0x' + 'c'.repeat(64) } }); await harness.flush();
  await action(harness.tree, 'Verify Reserved Transaction').props.onClick(); await harness.flush();
  assert.match(text(harness.tree), /Deposit pending independent review/);
  assert.match(text(harness.tree), /History or balance is still updating/);
  assert.equal(calls.filter((name) => name === 'verify-deposit').length, 1);
});

test('Wallet rejects a truthy string deposit success instead of announcing confirmation', async () => {
  const { harness } = await walletFixture({ verify: { success: 'true', message: 'Misleading confirmation' } });
  walletTab(harness.tree, 'deposit').props.onClick(); await harness.flush();
  nodes(harness.tree, (node) => node.type === 'Input' && node.props.placeholder?.startsWith('Enter BSC Transaction'))[0]
    .props.onChange({ target: { value: '0x' + 'd'.repeat(64) } }); await harness.flush();
  await action(harness.tree, 'Verify Reserved Transaction').props.onClick(); await harness.flush();
  assert.doesNotMatch(text(harness.tree), /Misleading confirmation/);
  assert.match(text(harness.tree), /could not|unable|try again/i);
});

for (const info of [{ recipient: 'not-an-address', confirmationsRequired: 12 }, { recipient: '0x' + 'a'.repeat(40), confirmationsRequired: 0 }]) {
  test(`Wallet withholds malformed deposit instruction ${info.recipient === 'not-an-address' ? 'address' : 'confirmations'}`, async () => {
    const { harness } = await walletFixture({ info });
    walletTab(harness.tree, 'deposit').props.onClick(); await harness.flush();
    assert.match(text(harness.tree), /Do not send funds/);
  });
}

test('Wallet clipboard feedback awaits success and does not claim a failed copy succeeded', async () => {
  let finish;
  const { harness } = await walletFixture({ copy: () => new Promise((resolve, reject) => { finish = reject; }) });
  walletTab(harness.tree, 'deposit').props.onClick(); await harness.flush();
  const copyButton = nodes(harness.tree, (node) => typeof node.props.onClick === 'function' && /Copy/i.test(text(node)))[0];
  const pending = copyButton.props.onClick(); await harness.flush();
  assert.doesNotMatch(text(harness.tree), /Copied to clipboard/);
  finish(new Error('WebView clipboard blocked')); await pending; await harness.flush();
  assert.match(text(harness.tree), /Copy is unavailable here/);
  assert.doesNotMatch(text(harness.tree), /Copied to clipboard/);
});

test('Booster purchase remains confirmed after refresh failure and locks concurrent catalogue actions', async () => {
  const harness = hookHarness();
  const state = userState(); state.refreshBootstrap = failRefresh;
  let resolvePurchase; let purchases = 0;
  const booster = { id: 'b1', name: 'Boost', effectType: 'mining_rate', multiplier: 2, priceUsdt: 1, durationMinutes: 60 };
  const { BoostersPage } = await loadFeature(`${base}boosters/pages/BoostersPage.tsx`, {
    ...commonImports(harness, state), '../services/boosterService': {
      getAllBoosters: async () => [booster, { ...booster, id: 'b2' }], boosterEffectLabel: () => 'Mining',
      purchaseBooster: () => { purchases++; return new Promise((resolve) => { resolvePurchase = resolve; }); },
    },
  });
  harness.mount(BoostersPage); await harness.flush();
  const pending = nodes(harness.tree, (node) => node.type === 'Button' && text(node) === 'Buy')[0].props.onClick();
  await harness.flush();
  assert.ok(nodes(harness.tree, (node) => node.type === 'Button' && text(node) === 'Buy').every((node) => node.props.disabled));
  resolvePurchase(); await pending; await harness.flush();
  assert.equal(purchases, 1);
  assert.match(text(harness.tree), /purchase confirmed/);
  assert.equal(nodes(harness.tree, (node) => node.props.role === 'alert').length, 0);
});

test('VIP purchase refreshes membership, availability and bootstrap without misreporting committed failure', async () => {
  const harness = hookHarness();
  const calls = []; const state = userState();
  state.refreshBootstrap = async () => { calls.push('bootstrap'); throw new Error('offline'); };
  const { VipPage } = await loadFeature(`${base}vip/pages/VipPage.tsx`, {
    ...commonImports(harness, state), '../services/vipService': {
      getMyVipStatus: async () => { calls.push('status'); return { isActive: false }; },
      getVipTierAvailability: async () => { calls.push('availability'); return {}; },
      getVipTiers: async () => [{ id: 'gold', code: 'gold', name: 'Gold', priceUsdt: 10, durationDays: 30, perks: {} }],
      purchaseVipTier: async () => { calls.push('purchase'); },
    },
  });
  harness.mount(VipPage); await harness.flush(); calls.length = 0;
  await action(harness.tree, 'Unlock Gold').props.onClick(); await harness.flush();
  assert.deepEqual(calls, ['purchase', 'status', 'availability', 'bootstrap']);
  assert.match(text(harness.tree), /Gold purchase confirmed/);
  assert.equal(nodes(harness.tree, (node) => node.props.role === 'alert').length, 0);
  const crest = nodes(harness.tree, (node) => typeof node.type === 'function' && node.type.name === 'VipCrest')[0];
  const svg = crest.type(crest.props);
  const core = nodes(svg, (node) => node.type === 'radialGradient' && node.props.id.endsWith('-core'))[0];
  assert.ok(nodes(svg, (node) => node.type === 'path' && node.props.fill === `url(#${core.props.id})`).length);
});

test('Mystery Box confirmed reward survives failed wallet/inventory refresh and has no outer clickable card', async () => {
  const harness = hookHarness(); const state = userState(); state.refreshBootstrap = failRefresh;
  let inventoryReads = 0; let reveal;
  const box = { id: 'owned', boxItemId: 'box', rarity: 'bronze', name: 'Bronze', quantity: 1, requiresKey: false, hasKey: true };
  const { MysteryBoxPage } = await loadFeature(`${base}mystery-boxes/pages/MysteryBoxPage.tsx`, {
    ...commonImports(harness, state), '../services/mysteryBoxService': { MysteryBoxService: {
      getUserBoxes: async () => { if (inventoryReads++) throw new Error('offline'); return [box]; },
      openBox: async () => ({ openingId: 'opening', rewardLabel: '3 PTS', reward: { type: 'currency', label: '3 PTS', currencyType: 'points', amount: 3 } }),
    } },
  }, { setTimeout: (fn) => { reveal = fn; return 1; }, clearTimeout() {} });
  harness.mount(MysteryBoxPage); await harness.flush();
  const card = nodes(harness.tree, (node) => typeof node.type === 'function' && node.type.name === 'MysteryBoxCard')[0];
  assert.equal(card.type(card.props).props.onClick, undefined);
  await card.props.onOpen(box); await harness.flush(); await reveal(); await harness.flush();
  assert.match(text(harness.tree), /3 PTS/);
  assert.match(text(harness.tree), /Opening confirmed.*still refreshing/);
  assert.doesNotMatch(text(harness.tree), /Your balance, inventory, XP, and tickets are updated/);
});

async function drawFixture({ entryFails = false, expired = false, reReadFails = false } = {}) {
  const harness = hookHarness(); const state = userState(); state.refreshBootstrap = failRefresh;
  let entries = 0; let reads = 0;
  const entry = { id: 'entry', entryCount: 1, totalPaid: 1, currency: 'tokens' };
  const numberUtils = await loadFeature('client/src/shared/utils/numberUtils.ts');
  const { LuckyDrawPage } = await loadFeature(`${base}lucky-draw/pages/LuckyDrawPage.tsx`, {
    ...commonImports(harness, state), '@/lib/config/configService': { configService: { get: () => true } },
    '@/shared/utils/numberUtils': numberUtils,
    '../components/TicketBundlesCard': { TicketBundlesCard: 'TicketBundlesCard' },
    '../components/LuckyTicketGlyph': { LuckyTicketGlyph: 'LuckyTicketGlyph' },
    '../services/ticketBundleService': { getMyTicketBalance: async () => 10 },
    '../services/luckyDrawService': { LuckyDrawService: {
      getActiveEvent: async () => ({ id: 'draw', name: 'Configured Draw', entryCostAmount: 1, entryCurrency: 'tokens', totalEntries: 2,
        maxEntriesPerUser: 10, totalPrizePool: 123456, endsAt: new Date(Date.now() + (expired ? -1000 : 3600000)).toISOString() }),
      getEventPrizes: async () => [{ id: 'prize', rank: 1, label: '3 PAXI', value: 3, currencyType: 'tokens' }],
      getUserEntry: async () => { if (entryFails || reReadFails && reads++ > 0) throw new Error('offline'); return entry; },
      getTopEntrants: async () => [], calculateTimeLeft: () => ({ formatted: '01:00:00', seconds: expired ? 0 : 3600 }),
      enterDraw: async () => { entries++; return { success: true, entry }; },
      enterDrawWithTicketCredits: async () => { entries++; return { success: true, entry }; },
    } },
  }, { setTimeout: () => 1, setInterval: () => 1, clearInterval() {} });
  harness.mount(LuckyDrawPage); await harness.flush();
  return { harness, entries: () => entries };
}

const walletTicketButton = (tree) => nodes(tree, (node) => node.type === 'button' && /^1 Ticket 1 PAXI$/.test(text(node)))[0];

test('Lucky Draw tokens use PAXI and no mixed-currency dollar aggregate is rendered', async () => {
  const { harness } = await drawFixture();
  assert.match(text(harness.tree), /See prize tiers below/);
  assert.doesNotMatch(text(harness.tree), /123,456|123456/);
  assert.ok(walletTicketButton(harness.tree));
});

for (const options of [{ entryFails: true }, { expired: true }]) {
  test(`Lucky Draw blocks wallet/credit entries for ${options.entryFails ? 'unknown saved totals' : 'an ended event'}`, async () => {
    const { harness, entries } = await drawFixture(options);
    walletTicketButton(harness.tree).props.onClick(); await harness.flush();
    assert.equal(nodes(harness.tree, (node) => node.type === 'Button' && text(node) === 'Confirm').length, 0);
    assert.equal(nodes(harness.tree, (node) => node.type === 'button' && /Redeem 1 credit$/.test(text(node)))[0].props.disabled, true);
    assert.equal(entries(), 0);
    assert.match(text(harness.tree), options.entryFails ? /saved entry total is unavailable/ : /draw has ended/);
  });
}

test('Lucky Draw confirmed entry stays confirmed when bootstrap refresh fails', async () => {
  const { harness, entries } = await drawFixture();
  walletTicketButton(harness.tree).props.onClick(); await harness.flush();
  await action(harness.tree, 'Confirm').props.onClick(); await harness.flush();
  assert.equal(entries(), 1);
  assert.match(text(harness.tree), /Entry confirmed/);
  assert.match(text(harness.tree), /do not enter again/);
  assert.doesNotMatch(text(harness.tree), /wallet was not changed/);
});

test('Lucky Draw uncertain saved-entry re-read blocks another purchase instead of inventing a total', async () => {
  const { harness, entries } = await drawFixture({ reReadFails: true });
  walletTicketButton(harness.tree).props.onClick(); await harness.flush();
  await action(harness.tree, 'Confirm').props.onClick(); await harness.flush();
  assert.equal(entries(), 1);
  assert.match(text(harness.tree), /saved total could not be re-read/);
  walletTicketButton(harness.tree).props.onClick(); await harness.flush();
  assert.equal(nodes(harness.tree, (node) => node.type === 'Button' && text(node) === 'Confirm').length, 0);
  assert.equal(entries(), 1);
});

for (const unknown of [false, true]) {
  test(`Spin ${unknown ? 'changed board' : 'reduced-motion landing'} keeps confirmed reward after failed wallet refresh`, async () => {
    const harness = hookHarness(); const state = userState(); state.refreshWallet = failRefresh;
    let frames = 0;
    const rotation = await loadFeature(`${base}spins/utils/wheelRotation.ts`);
    const { SpinWheelPage } = await loadFeature(`${base}spins/pages/SpinWheelPage.tsx`, {
      ...commonImports(harness, state), '../utils/wheelRotation': rotation,
      '../components/SpinPrizeReveal': { SpinPrizeReveal: 'SpinPrizeReveal' },
      '../services/spinService': { SpinService: {
        getSegments: async () => [{ id: 'r1', label: '3 PTS', color: '#ffbb00', rewardType: 'currency', currencyType: 'points', amount: 3 }],
        getWheelConfig: async () => ({ is_active: true, ticket_item_id: 'ticket', cooldown_minutes: 0 }), getLastSpinAt: async () => null,
        executeSpin: async () => ({ rewardConfigId: unknown ? 'removed' : 'r1', label: '3 PTS', rewardType: 'currency', currencyType: 'points', amount: 3 }),
      } },
    }, { window: { setInterval: () => 1, clearInterval() {}, matchMedia: () => ({ matches: true }) },
      requestAnimationFrame() { frames++; throw new Error('Reduced motion must not schedule frames'); }, cancelAnimationFrame() {} });
    harness.mount(SpinWheelPage); await harness.flush();
    assert.match(text(harness.tree), /Ticket required/);
    const spinButton = nodes(harness.tree, (node) => node.type === 'Button' && typeof node.props.onClick === 'function' && /Spin/i.test(text(node)))[0];
    await spinButton.props.onClick(); await harness.flush();
    assert.equal(frames, 0);
    assert.match(text(harness.tree), /3 PTS/);
    assert.match(text(harness.tree), /Spin confirmed.*still updating/);
    if (unknown) {
      const wheel = nodes(harness.tree, (node) => node.props.style?.transform?.startsWith('rotate('))[0];
      assert.equal(wheel.props.style.transform, 'rotate(0deg)');
    }
  });
}
