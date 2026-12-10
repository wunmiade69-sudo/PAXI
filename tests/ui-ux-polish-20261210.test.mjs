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
const achievementService = read('../client/src/features/achievements/services/achievementService.ts');
const achievementEdge = read('../supabase/functions/achievement-board/index.ts');
const achievementHook = read('../client/src/features/achievements/hooks/useAchievements.ts');
const recoveryCard = read('../client/src/features/checkins/components/StreakRecoveryCard.tsx');
const guide = read('../client/src/features/onboarding/GettingStarted.tsx');
const inventory = read('../client/src/features/inventory/pages/InventoryPage.tsx');
const profilePhotos = read('../client/src/features/profile/services/profilePhotoService.ts');
const profilePhotoMigration = read('../supabase/migrations/20261210203000_user_profile_photos.sql');
const profilePhotoEditor = read('../client/src/features/profile/components/ProfilePhotoEditor.tsx');
const identityAvatar = read('../client/src/shared/components/common/EquippedIdentityAvatar.tsx');
const compactStreakBadges = read('../client/src/features/dashboard/components/StreakAchievementBadges.tsx');
const depositWallet = read('../client/src/features/wallet/pages/WalletPage.tsx');
const onchainWallet = read('../client/src/features/wallet/components/OnchainWalletPanel.tsx');
const rewardedAds = read('../client/src/features/ads/components/AdRewardCard.tsx');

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
  assert.ok(achievements.indexOf('Invite onboarding progress') < achievements.indexOf('We couldn’t load your achievements'), 'invite progress must remain visible even if the separate achievement feed fails');
  assert.match(referralMigration, /where relationship\.referrer_id = public\.current_user_id\(\)/);
  assert.match(referralMigration, /grant execute on function public\.get_my_referral_status_details\(\) to authenticated/);
});

test('legacy Achievement V2 entry point delegates to the live data-backed board', () => {
  assert.match(achievementsV2, /export \{ AchievementsPage, AchievementsPage as default \} from '\.\/AchievementsPage'/);
  assert.doesNotMatch(achievementsV2, /new Date\(\)\.toISOString\(\)|mockAchievements|sampleAchievements/i);
});


test('achievement sync includes its required server timestamp and cannot hide the primary list', () => {
  assert.match(achievementEdge, /syncedAt: new Date\(\)\.toISOString\(\)/);
  assert.match(achievementService, /let achievements = await getAchievements\(ownerId\)/);
  assert.match(achievementService, /Optional stage reconciliation must never hide/);
  assert.match(achievementHook, /refetchOnWindowFocus: true/);
  assert.match(achievementHook, /refetchOnReconnect: true/);
});

test('check-in page uses the shell scroll container and places recovery after the reward cycle', () => {
  assert.doesNotMatch(checkin, /h-full min-w-0 flex-col gap-5 overflow-y-auto/);
  assert.ok(checkin.indexOf('Reward cycle') < checkin.indexOf('<StreakRecoveryCard />'));
});

test('streak recovery hides unavailable actions and keeps the visible explanation short', () => {
  assert.match(recoveryCard, /No missed day can be restored right now/);
  assert.match(recoveryCard, /const canStart = Boolean\(snapshot\?\.available && snapshot\.eligible/);
  assert.doesNotMatch(recoveryCard, /Status: \{snapshot\.reason/);
  assert.doesNotMatch(recoveryCard, /closing the ad alone is not verification/);
  assert.match(guide, /Recover a missed check-in/);
  assert.match(guide, /Watch 3 ads one at a time/);
  assert.match(guide, /earlier day can no longer be restored/);
});

test('inventory uses a calm coming-soon artwork placeholder and profile photos are separate from Telegram data', () => {
  assert.match(inventory, /Artwork soon/);
  assert.doesNotMatch(inventory, /<ItemArtwork/);
  assert.match(profilePhotos, /user_profile_photos/);
  assert.match(profilePhotos, /paxi-profile-photos/);
  assert.match(profilePhotos, /createSignedUrl/);
  assert.doesNotMatch(profilePhotos, /getPublicUrl/);
  assert.match(profilePhotoMigration, /Users can upload their own PAXI profile photos/);
  assert.match(profilePhotoMigration, /current_user_id\(\)/);
  assert.match(read('../supabase/migrations/20261210210000_secure_profile_photo_storage.sql'), /set public = false/);
  assert.match(profilePhotoEditor, /Add profile photo/);
  assert.match(profilePhotoEditor, /Use Telegram photo/);
  assert.match(identityAvatar, /imageFailed/);
  assert.doesNotMatch(identityAvatar, /ItemArtwork/);
  assert.match(compactStreakBadges, /min-h-12/);
  assert.match(compactStreakBadges, /text-\[11px\] leading-4 text-mist/);
  assert.match(depositWallet, /Prepare your USDT deposit/);
  assert.match(depositWallet, /Our team reviews it/);
  assert.match(depositWallet, /Get amount/);
  assert.match(depositWallet, /Reference \{bscDepositClaim/);
  assert.doesNotMatch(depositWallet, /\bReserve\b|BSC deposit claim unavailable|Pending admin review/);
  assert.doesNotMatch(onchainWallet, /Binplorer API|View transaction on BscScan|Open full wallet history on BscScan/);
  assert.doesNotMatch(rewardedAds, /provider confirmation/i);
});
