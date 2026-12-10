import test from 'node:test';
import assert from 'node:assert/strict';
import { action, commonImports, hookHarness, loadFeature, nodes, text, userState } from './helpers.mjs';

const base = 'client/src/features/';
const unavailable = async () => { throw new Error('offline read failed'); };
const readyQuery = (data, extra = {}) => ({ data, isLoading: false, isError: false, refetch() {}, ...extra });

test('Achievements separates failed query from successful empty data and offers refetch', async () => {
  const harness = hookHarness();
  let retried = 0;
  const query = readyQuery(undefined, { isError: true, refetch: () => retried++ });
  const catalogue = await loadFeature(`${base}achievements/stageCatalogue.ts`);
  const { AchievementsPage } = await loadFeature(`${base}achievements/pages/AchievementsPage.tsx`, {
    ...commonImports(harness), '../hooks/useAchievements': { useAchievementBoard: () => query, useClaimAchievement: () => ({}) },
    '../stageCatalogue': catalogue,
    '../components/StageAchievementCard': { StageAchievementCard: 'StageAchievementCard' },
  });
  harness.mount(AchievementsPage);
  const error = nodes(harness.tree, (node) => node.type === 'EmptyState')[0];
  assert.equal(error.props.title, 'Achievements unavailable');
  error.props.action.onClick();
  assert.equal(retried, 1);
  assert.doesNotMatch(text(harness.tree), /0 of 12|Stage preview/);
  query.isError = false; query.data = { achievements: [], syncStatus: 'not_published', syncedAt: null };
  harness.render();
  assert.equal(nodes(harness.tree, (node) => node.type === 'EmptyState').length, 0);
  assert.match(text(harness.tree), /0 of 12 stage badges earned/);
  assert.match(text(harness.tree), /Some stages are not published yet/);
  const stages = nodes(harness.tree, (node) => node.type === 'StageAchievementCard');
  assert.equal(stages.length, 12);
  assert.ok(stages.every(node => node.props.stage.state === 'preview' && node.props.stage.achievementId === null));
});

test('Level progress/history errors are actionable rather than endless loading or false empty history', async () => {
  const harness = hookHarness();
  const retried = [];
  const { LevelProgressPage } = await loadFeature(`${base}dashboard/pages/LevelProgressPage.tsx`, {
    ...commonImports(harness), '../hooks/useLevelProgress': {
      useLevelProgress: () => readyQuery(undefined, { isError: true, refetch: () => retried.push('progress') }),
      useLevelUpHistory: () => readyQuery(undefined, { isError: true, refetch: () => retried.push('history') }),
    },
  });
  harness.mount(LevelProgressPage);
  const errors = nodes(harness.tree, (node) => node.type === 'EmptyState');
  assert.deepEqual(errors.map((node) => node.props.title), ['Level progress unavailable', 'Level history unavailable']);
  for (const node of errors) node.props.action.onClick();
  assert.deepEqual(retried, ['progress', 'history']);
  assert.equal(nodes(harness.tree, (node) => node.type === 'SkeletonLoader').length, 0);
});

for (const scenario of ['session-error', 'tiers-error', 'active-with-tier-error']) {
  test(`Mining ${scenario}: unknown start conditions are blocked but a known session remains usable`, async () => {
    const harness = hookHarness();
    const active = scenario === 'active-with-tier-error' ? {
      id: 'session', status: 'active', startsAt: new Date(Date.now() - 3600000).toISOString(),
      endsAt: new Date(Date.now() + 3600000).toISOString(), currencySnapshot: 'usdt', rateSnapshot: 0.1,
    } : null;
    const { MiningDashboardPage } = await loadFeature(`${base}mining/pages/MiningDashboardPage.tsx`, {
      ...commonImports(harness), '../hooks/useMining': {
        useActiveMiningSession: () => readyQuery(active, { isError: scenario === 'session-error' }),
        useAvailableMiningTiers: () => readyQuery(undefined, { isError: true }),
        useMiningHistory: () => readyQuery(undefined, { isError: true }),
        useStartMining: () => ({}), useClaimMining: () => ({}),
      }, '../hooks/useCountdown': { useCountdown: () => ({ isFinished: false, remainingMs: 3600000 }) },
      '../services/miningService': { getAccruedMiningAmount: () => 0.1 },
      '../utils/miningCurrency': { getMiningCurrencyLabel: (currency) => currency === 'usdt' ? 'USDT' : 'PTS' },
    });
    harness.mount(MiningDashboardPage);
    assert.equal(/Mining unavailable/.test(text(harness.tree)), !active);
    assert.doesNotMatch(text(harness.tree), /Start Mining/);
    assert.match(text(harness.tree), /Mining history unavailable/);
    if (active) assert.match(text(harness.tree), /USDT/);
  });
}

const readPages = [
  ['boosters/pages/BoostersPage.tsx', 'BoostersPage', '../services/boosterService', {
    getAllBoosters: unavailable, purchaseBooster: async () => {}, boosterEffectLabel: () => 'Boost',
  }, 'Boosters unavailable', 'No boosters available'],
  ['jackpot/pages/JackpotPage.tsx', 'JackpotPage', '../services/jackpotService', {
    getActiveJackpotPools: unavailable, getRecentJackpotWinners: async () => [],
  }, 'Jackpot unavailable', 'No Active Jackpot'],
  ['vip/pages/VipPage.tsx', 'VipPage', '../services/vipService', {
    getMyVipStatus: unavailable, getVipTiers: async () => [], getVipTierAvailability: async () => ({}), purchaseVipTier: async () => {},
  }, 'VIP data unavailable', 'No active monthly tier'],
];
for (const [file, name, specifier, service, errorTitle, emptyCopy] of readPages) {
  test(`${name} distinguishes failed catalogue/status reads and wires a retry`, async () => {
    const harness = hookHarness();
    const module = await loadFeature(base + file, { ...commonImports(harness), [specifier]: service });
    harness.mount(module[name]);
    assert.ok(nodes(harness.tree, (node) => node.type === 'SkeletonLoader').length);
    await harness.flush();
    const error = nodes(harness.tree, (node) => node.type === 'EmptyState' && node.props.title === errorTitle)[0];
    assert.ok(error);
    assert.equal(typeof error.props.action.onClick, 'function');
    assert.doesNotMatch(text(harness.tree), new RegExp(emptyCopy));
    error.props.action.onClick();
    await harness.flush();
    assert.match(text(harness.tree), new RegExp(errorTitle));
  });
}

test('Leaderboard failed metric switch clears the old metric/rank instead of relabeling stale data', async () => {
  const harness = hookHarness();
  const { LeaderboardPage } = await loadFeature(`${base}leaderboard/pages/LeaderboardPage.tsx`, {
    ...commonImports(harness), '../services/leaderboardService': {
      getLeaderboard: async (metric) => { if (metric === 'xp') return [{ userId: 'p1', displayName: 'Prior metric', rank: 1, value: 50 }]; throw new Error('offline'); },
      getMyLeaderboardRank: async (metric) => { if (metric === 'xp') return { rank: 1, value: 50 }; throw new Error('offline'); },
    },
    '@/shared/components/common/EquippedIdentityAvatar': { EquippedIdentityAvatar: 'EquippedIdentityAvatar' },
    '@/shared/services/equippedCosmeticService': { getEquippedAvatarCosmetics: async () => new Map() },
  });
  harness.mount(LeaderboardPage); await harness.flush();
  assert.match(text(harness.tree), /Your Rank/);
  const tabs = nodes(harness.tree, (node) => node.type === 'button');
  tabs.find((node) => /PAXI/.test(text(node))).props.onClick();
  await harness.flush();
  assert.match(text(harness.tree), /Leaderboard unavailable/);
  assert.doesNotMatch(text(harness.tree), /Your Rank|Prior metric/);
});

test('Inventory load failure shows retry without claiming empty ownership', async () => {
  const harness = hookHarness();
  const { InventoryPage } = await loadFeature(`${base}inventory/pages/InventoryPage.tsx`, {
    ...commonImports(harness), '../services/inventoryService': { getMyInventory: unavailable, equipCosmetic() {}, unequipCosmetic() {} },
    '@/shared/components/common/ItemArtwork': { ItemArtwork: 'ItemArtwork' },
  });
  harness.mount(InventoryPage); await harness.flush();
  assert.ok(nodes(harness.tree, (node) => node.props.role === 'alert').length);
  assert.doesNotMatch(text(harness.tree), /Inventory is empty/);
  assert.equal(typeof action(harness.tree, 'Refresh inventory').props.onClick, 'function');
});

test('Notification rows are semantic buttons, pending controls lock and confirmed read updates locally', async () => {
  const harness = hookHarness();
  let finish;
  let marked;
  const { default: NotificationList } = await loadFeature(`${base}notifications/components/NotificationList.tsx`, {
    ...commonImports(harness), '../services/notificationService': {
      getUserNotifications: async () => [{ id: 'n1', title: 'Reward', body: 'Server message', is_read: false, created_at: '2026-12-03', type_name: 'reward' }],
      markNotificationAsRead: (id) => { marked = id; return new Promise((resolve) => { finish = resolve; }); },
      markAllNotificationsAsRead: async () => {},
    },
  });
  harness.mount(NotificationList); await harness.flush();
  const row = nodes(harness.tree, (node) => node.props['aria-label'] === 'Mark Reward as read')[0];
  assert.equal(row.type, 'button');
  row.props.onClick(); await harness.flush();
  assert.equal(marked, 'n1');
  assert.equal(nodes(harness.tree, (node) => node.props['aria-label'] === 'Mark Reward as read')[0].props.disabled, true);
  assert.equal(action(harness.tree, 'Mark All as Read').props.disabled, true);
  finish(); await harness.flush();
  assert.equal(nodes(harness.tree, (node) => node.props['aria-label'] === 'Reward, read')[0].props.disabled, true);
});

test('Notifications without an authenticated profile do not remain loading or call a user service', async () => {
  const harness = hookHarness();
  const { default: NotificationList } = await loadFeature(`${base}notifications/components/NotificationList.tsx`, {
    ...commonImports(harness, { bootstrap: null }), '../services/notificationService': {
      getUserNotifications() { throw new Error('Must not request without a profile'); }, markNotificationAsRead() {}, markAllNotificationsAsRead() {},
    },
  });
  harness.mount(NotificationList); await harness.flush();
  assert.equal(nodes(harness.tree, (node) => node.type === 'SkeletonLoader').length, 0);
});

test('Dashboard identity links route notifications/level and omit an unknown XP denominator', async () => {
  const harness = hookHarness();
  const { UserProfileCard } = await loadFeature(`${base}dashboard/components/UserProfileCard.tsx`, {
    ...commonImports(harness), 'lucide-react': { Bell: 'Bell', Flame: 'Flame' },
    '@/shared/components/common/EquippedIdentityAvatar': { EquippedIdentityAvatar: 'EquippedIdentityAvatar' },
  });
  harness.mount(UserProfileCard, { username: 'Player', level: 2, xp: 120, vipStatus: null, notificationCount: 0 });
  assert.equal(nodes(harness.tree, (node) => node.type === 'Link' && node.props.to === '/notifications').length, 1);
  assert.equal(nodes(harness.tree, (node) => node.type === 'Link' && node.props.to === '/level').length, 1);
  assert.equal(nodes(harness.tree, (node) => node.type === 'ProgressBar').length, 0);
  assert.doesNotMatch(text(harness.tree), /10000|10,000/);
});

test('Daily progress does not invent task/check-in rewards or show zero tasks as complete', async () => {
  const harness = hookHarness();
  const { DailyProgressCard } = await loadFeature(`${base}dashboard/components/DailyProgressCard.tsx`, {
    ...commonImports(harness), 'lucide-react': { CalendarCheck: 'CalendarCheck', ClipboardCheck: 'ClipboardCheck', Tv: 'Tv' },
  });
  harness.mount(DailyProgressCard, { checkInCompleted: false, tasksCompleted: 0, totalTasks: 0, miningActive: false });
  const missions = nodes(harness.tree, (node) => typeof node.type === 'function' && node.type.name === 'MissionTile');
  const tasks = missions.find((node) => node.props.path === '/tasks');
  assert.equal(tasks.props.done, false);
  assert.equal(tasks.props.total, 0);
  assert.equal(tasks.props.reward, 'View task rewards');
  assert.equal(missions.find((node) => node.props.path === '/checkin').props.reward, 'View check-in reward');
  const child = tasks.type(tasks.props);
  assert.match(text(child), /No tasks available/);
  assert.equal(nodes(child, (node) => node.type === 'ProgressBar').length, 0);
});

test('Profile detail failures are unavailable, and account/inventory navigation uses Links', async () => {
  const harness = hookHarness();
  const miningCurrency = await loadFeature(`${base}mining/utils/miningCurrency.ts`);
  const { ProfilePage } = await loadFeature(`${base}profile/pages/ProfilePage.tsx`, {
    ...commonImports(harness), '@/shared/components/common/ItemArtwork': { ItemArtwork: 'ItemArtwork' },
    '@/features/onboarding/GettingStarted': { GettingStarted: 'GettingStarted' },
    '@/features/wallet/services/airdropPointsService': { getMyAirdropPoints: async () => 0 },
    '@/features/wallet/services/walletHistoryService': { getMyDeposits: async () => [], getMyWalletTransactions: async () => [] },
    '@/features/wallet/services/withdrawService': { getMyWithdrawalRequests: async () => [] },
    '@/features/inventory/services/inventoryService': { getMyInventory: unavailable },
    '@/features/mining/services/miningService': { getMiningStatistics: async () => null },
    '@/features/mining/utils/miningCurrency': miningCurrency,
    '@/features/dashboard/components/GuildWarContributorCard': { GuildWarContributorCard: 'GuildWarContributorCard' },
  }, { window: { addEventListener() {}, removeEventListener() {} } });
  harness.mount(ProfilePage); await harness.flush();
  const guide = nodes(harness.tree, (node) => node.type === 'GettingStarted');
  assert.equal(guide.length, 1);
  assert.equal(guide[0].props.ownerId, 'public-profile');
  assert.equal(guide[0].props.autoStart, false);
  assert.match(text(harness.tree), /Equipment is unavailable/);
  assert.match(text(harness.tree), /Wallet activity is unavailable/);
  assert.doesNotMatch(text(harness.tree), /No items currently equipped/);
  assert.ok(nodes(harness.tree, (node) => node.type === 'Link' && node.props.to === '/inventory').length);
  assert.equal(nodes(harness.tree, (node) => node.type === 'div' && node.props.onClick).length, 0);
});

test('Referral failure does not calculate milestone progress from an invented zero', async () => {
  const harness = hookHarness();
  let milestoneCalls = 0;
  const { ReferralPage } = await loadFeature(`${base}referrals/pages/ReferralPage.tsx`, {
    ...commonImports(harness), '@/lib/telegram/referralLink': { buildTelegramReferralLink: () => null, buildTelegramReferralShareLink: () => null },
    '@/lib/config/configService': { configService: { getConfig: () => ({ telegramBotUsername: '' }) } },
    '@/lib/clipboard': { copyTextToClipboard: async () => {} },
    '@/shared/components/common/EquippedIdentityAvatar': { EquippedIdentityAvatar: 'EquippedIdentityAvatar' },
    '@/shared/services/equippedCosmeticService': { getEquippedAvatarCosmetics: async () => new Map() },
    '../services/referralService': { getMyReferrals: unavailable, getMyReferralCode: async () => null,
      getMyMilestoneProgress: async () => { milestoneCalls++; return []; } },
  });
  harness.mount(ReferralPage); await harness.flush();
  assert.equal(milestoneCalls, 0);
  assert.match(text(harness.tree), /Referral history is unavailable/);
  assert.match(text(harness.tree), /Milestone progress is unavailable/);
  assert.doesNotMatch(text(harness.tree), /No milestones configured yet/);
});

test('Rewards does not show a fabricated full XP bar and retains a link to real level progress', async () => {
  const harness = hookHarness();
  const uiState = await loadFeature('client/src/shared/state/uiState.ts');
  const balanceFormat = await loadFeature('client/src/shared/utils/balanceFormat.ts');
  const { RewardsPage } = await loadFeature(`${base}rewards/pages/RewardsPage.tsx`, {
    ...commonImports(harness), '@/shared/state/uiState': uiState, '@/shared/utils/balanceFormat': balanceFormat,
    '../services/rewardsService': { RewardsService: { getRewardHistory: unavailable } },
  });
  harness.mount(RewardsPage); await harness.flush();
  assert.equal(nodes(harness.tree, (node) => node.type === 'ProgressBar').length, 0);
  assert.equal(nodes(harness.tree, (node) => node.type === 'Link' && node.props.to === '/level').length, 1);
  assert.ok(nodes(harness.tree, (node) => node.props.role === 'alert').length);
});
