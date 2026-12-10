import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const checkin = read('../client/src/features/checkins/pages/CheckInPage.tsx');
const checkinService = read('../client/src/features/checkins/services/checkinService.ts');
const tabs = read('../client/src/shared/components/ui/Tabs.tsx');
const guild = read('../client/src/features/guilds/pages/GuildBoardPage.tsx');
const ad = read('../client/src/features/ads/components/AdRewardCard.tsx');
const mystery = read('../client/src/features/mystery-boxes/pages/MysteryBoxPage.tsx');
const referralService = read('../client/src/features/referrals/services/referralService.ts');
const referralBoard = read('../client/src/features/referrals/components/ReferralProgressBoard.tsx');
const achievements = read('../client/src/features/achievements/pages/AchievementsPage.tsx');
const achievementsCard = read('../client/src/features/achievements/components/StageAchievementCard.tsx');
const referralPage = read('../client/src/features/referrals/pages/ReferralPage.tsx');
const achievementsV2 = read('../client/src/features/achievements/pages/AchievementsPageV2.tsx');
const globalCss = read('../client/src/styles/index.css');
const referralMigration = read('../supabase/migrations/20261210180000_referral_onboarding_status_details.sql');

test('check-in uses exact configured streak-day rewards and never extrapolates Day 1', () => {
  assert.match(checkin, /rewardTable\?\.find\(\(reward\) => reward\.dayNumber === highlightedCycleDay\)/);
  assert.match(checkin, /nextConfiguredReward\.amount/);
  assert.match(checkinService, /reward:reward_config_id\(label, amount, currency_type\)/);
  assert.doesNotMatch(checkin, /nextStreak\s*\*\s*baseRewardAmount/);
  assert.match(checkin, /paxi-checkin-orbit/);
  assert.match(globalCss, /prefers-reduced-motion/);
  assert.match(globalCss, /paxi-checkin-glow/);
});

test('Guild tab list wraps and the chat header stacks its controls on narrow viewports', () => {
  assert.match(tabs, /flex min-w-0 flex-wrap gap-2/);
  assert.match(tabs, /min-h-11 shrink-0 whitespace-nowrap/);
  assert.match(tabs, /ArrowRight/);
  assert.match(tabs, /ArrowLeft/);
  assert.match(guild, /flex min-w-0 flex-col gap-3 rounded-xl[\s\S]*sm:flex-row/);
  assert.match(guild, /grid w-full grid-cols-2 gap-2 sm:w-auto/);
  assert.match(guild, /\[overflow-wrap:anywhere\]/);
});

test('rewarded ad completion remains provider-confirmed and user-initiated', () => {
  assert.match(ad, /prepareRewardedAd/);
  assert.match(ad, /startAdRewardSession/);
  assert.match(ad, /getAdRewardSession/);
  assert.match(ad, /provider confirms an eligible view/);
  assert.match(ad, /No auto-play/);
  assert.match(ad, /status === "success"/);
});

test('mystery reward opening starts with the server request and reveal is an accessible confirmed dialog', () => {
  assert.match(mystery, /const openingRequest = MysteryBoxService\.openBox\(box\.boxItemId\)/);
  assert.match(mystery, /Promise\.all\(\[openingRequest, minimumReveal\]\)/);
  assert.match(mystery, /Dialog\.Root/);
  assert.match(mystery, /Dialog\.Title/);
  assert.match(mystery, /loadBoxes\(\{ silent: true \}\)/);
  assert.match(mystery, /background reconciliation after an opened drop/);
  assert.match(mystery, /Reward drop confirmed/);
  assert.match(mystery, /not an on-chain token transfer/);
});

test('referral progress exposes both named requirements, 0/2–2/2 and confirmed/syncing states', () => {
  assert.match(referralService, /get_my_referral_status_details/);
  assert.match(referralService, /dailyCheckinCompleted/);
  assert.match(referralService, /miningClaimCompleted/);
  assert.match(referralBoard, /Daily check-in/);
  assert.match(referralBoard, /Mining claim/);
  assert.match(referralBoard, /requirements/);
  assert.match(referralBoard, /2\/2 · Verifying/);
  assert.match(referralBoard, /Complete/);
  assert.match(referralBoard, /Math\.max\(referral\.qualifyingActivityCount/);
  assert.match(referralPage, /window\.setInterval\(refreshWhenVisible, 30_000\)/);
  assert.match(referralPage, /hasLoadedAccountRef/);
  assert.match(achievementsCard, /paxi-achievement-progress/);
  assert.match(globalCss, /paxi-achievement-progress::-webkit-progress-value/);
  assert.match(achievements, /Invite onboarding progress/);
  assert.match(achievements, /ReferralProgressBoard/);
  assert.ok(achievements.indexOf('Invite onboarding progress') < achievements.indexOf('Achievements unavailable'), 'invite progress must remain visible even if the separate achievement feed fails');
  assert.match(referralMigration, /where relationship\.referrer_id = public\.current_user_id\(\)/);
  assert.match(referralMigration, /grant execute on function public\.get_my_referral_status_details\(\) to authenticated/);
});

test('legacy Achievement V2 entry point delegates to the live data-backed board', () => {
  assert.match(achievementsV2, /export \{ AchievementsPage, AchievementsPage as default \} from '\.\/AchievementsPage'/);
  assert.doesNotMatch(achievementsV2, /new Date\(\)\.toISOString\(\)|mockAchievements|sampleAchievements/i);
});
