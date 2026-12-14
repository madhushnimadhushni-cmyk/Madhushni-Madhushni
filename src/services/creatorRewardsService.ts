import { adjustLocalUserWallet } from './localAuthService';
import { appendLocalTransaction } from './localMonetizationService';

export interface DailyCheckInState {
  streakDays: number;
  lastClaimDate: string; // YYYY-MM-DD
  totalCoinsEarned: number;
  totalDiamondsEarned: number;
}

export interface CreatorMissionDef {
  id: string;
  titleEn: string;
  titleSi: string;
  descEn: string;
  descSi: string;
  target: number;
  rewardCoins: number;
  rewardDiamonds: number;
}

export interface CreatorRewardsProgress {
  checkIn: DailyCheckInState;
  missionCounts: Record<string, number>;
  claimedMissions: string[];
  referralCode: string;
  redeemedReferralCode: string;
  referredFriendsCount: number;
}

export const DAILY_STREAK_REWARDS = [
  { day: 1, coins: 10, diamonds: 1 },
  { day: 2, coins: 15, diamonds: 2 },
  { day: 3, coins: 20, diamonds: 2 },
  { day: 4, coins: 25, diamonds: 3 },
  { day: 5, coins: 35, diamonds: 4 },
  { day: 6, coins: 45, diamonds: 5 },
  { day: 7, coins: 75, diamonds: 10 },
];

export const CREATOR_MISSIONS: CreatorMissionDef[] = [
  {
    id: 'watch_videos',
    titleEn: 'Explore & Watch Reels',
    titleSi: 'වීඩියෝ 5ක් නරඹන්න',
    descEn: 'Watch 5 short videos to boost your creator feed streak',
    descSi: 'වීඩියෝ 5ක් නරඹා දෛනික ත්‍යාගය ලබා ගන්න',
    target: 5,
    rewardCoins: 20,
    rewardDiamonds: 2,
  },
  {
    id: 'like_creators',
    titleEn: 'Support Creators',
    titleSi: 'නිර්මාණකරුවන්ට Like කරන්න',
    descEn: 'Like 5 videos you enjoy to spread positive vibes',
    descSi: 'ඔබ කැමති වීඩියෝ 5කට Like කර ප්‍රසාදය පළ කරන්න',
    target: 5,
    rewardCoins: 25,
    rewardDiamonds: 3,
  },
  {
    id: 'publish_video',
    titleEn: 'Publish Original Video',
    titleSi: 'නව වීඩියෝවක් Upload කරන්න',
    descEn: 'Upload or create 1 video to grow your audience & ad revenue',
    descSi: 'වීඩියෝවක් Post කර ඔබේ ආදායම සහ Followers වැඩි කරගන්න',
    target: 1,
    rewardCoins: 50,
    rewardDiamonds: 10,
  },
  {
    id: 'share_video',
    titleEn: 'Share With Friends',
    titleSi: 'මිතුරන් සමඟ Share කරන්න',
    descEn: 'Share 2 videos or invite friends using your referral link',
    descSi: 'වීඩියෝ 2ක් Share කර හෝ මිතුරන්ට ආරාධනා කරන්න',
    target: 2,
    rewardCoins: 30,
    rewardDiamonds: 5,
  },
];

export const FEEL_GOOD_AFFIRMATIONS: Array<{ en: string; si: string }> = [
  {
    en: 'Every video you share can brighten someone’s entire day.',
    si: 'ඔබ බෙදාගන්නා පුංචි වීඩියෝවක් තවත් කෙනෙකුගේ දවසම සතුටින් පුරවන්න පුළුවන්.',
  },
  {
    en: 'Small daily steps build huge creator communities.',
    si: 'දිනපතා ගන්නා පුංචි පියවර විශාල සාර්ථකත්වයක ආරම්භයයි.',
  },
  {
    en: 'Your unique voice and Sri Lankan creativity matter here.',
    si: 'ඔබේ අද්විතීය නිර්මාණශීලී හැකියාව SL TIKTOK හි ඉතා වටිනවා.',
  },
  {
    en: 'Stay consistent, stay kind, and celebrate every milestone.',
    si: 'නොකඩවා ඉදිරියට යන්න — ඔබේ සෑම ජයග්‍රහණයක්ම වටිනවා.',
  },
];

export const REWARDS_PROGRESS_UPDATED_EVENT = 'sltiktok_rewards_progress_updated';

function storageKey(uid: string): string {
  return `sltiktok_creator_rewards_v1_${uid || 'guest'}`;
}

export function getTodayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayIsoDate(now = new Date()): string {
  const prev = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return getTodayIsoDate(prev);
}

export function buildUserReferralCode(uid: string): string {
  const clean = (uid || 'CREATOR').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(-6).padStart(6, 'X');
  return `SL${suffix}`;
}

function defaultProgress(uid: string): CreatorRewardsProgress {
  return {
    checkIn: {
      streakDays: 0,
      lastClaimDate: '',
      totalCoinsEarned: 0,
      totalDiamondsEarned: 0,
    },
    missionCounts: {},
    claimedMissions: [],
    referralCode: buildUserReferralCode(uid),
    redeemedReferralCode: '',
    referredFriendsCount: 0,
  };
}

export function loadCreatorRewardsProgress(uid: string): CreatorRewardsProgress {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CreatorRewardsProgress>;
      const base = defaultProgress(uid);
      return {
        checkIn: {
          streakDays: Number(parsed.checkIn?.streakDays || 0),
          lastClaimDate: String(parsed.checkIn?.lastClaimDate || ''),
          totalCoinsEarned: Number(parsed.checkIn?.totalCoinsEarned || 0),
          totalDiamondsEarned: Number(parsed.checkIn?.totalDiamondsEarned || 0),
        },
        missionCounts: parsed.missionCounts || {},
        claimedMissions: Array.isArray(parsed.claimedMissions) ? parsed.claimedMissions : [],
        referralCode: parsed.referralCode || base.referralCode,
        redeemedReferralCode: String(parsed.redeemedReferralCode || ''),
        referredFriendsCount: Number(parsed.referredFriendsCount || 0),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return defaultProgress(uid);
}

function saveCreatorRewardsProgress(uid: string, progress: CreatorRewardsProgress): void {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REWARDS_PROGRESS_UPDATED_EVENT, { detail: { uid } }));
  }
}

export function canClaimDailyCheckIn(progress: CreatorRewardsProgress, now = new Date()): boolean {
  return progress.checkIn.lastClaimDate !== getTodayIsoDate(now);
}

export function getNextCheckInReward(progress: CreatorRewardsProgress, now = new Date()): {
  nextDay: number;
  coins: number;
  diamonds: number;
} {
  const today = getTodayIsoDate(now);
  const yesterday = getYesterdayIsoDate(now);
  const currentStreak = progress.checkIn.streakDays;
  let nextStreak = 1;
  if (progress.checkIn.lastClaimDate === today) {
    nextStreak = Math.max(1, currentStreak);
  } else if (progress.checkIn.lastClaimDate === yesterday) {
    nextStreak = currentStreak >= 7 ? 1 : currentStreak + 1;
  }
  const slot = DAILY_STREAK_REWARDS[(nextStreak - 1) % DAILY_STREAK_REWARDS.length];
  return {
    nextDay: nextStreak,
    coins: slot.coins,
    diamonds: slot.diamonds,
  };
}

export function claimDailyCheckIn(
  uid: string,
  now = new Date()
): {
  ok: boolean;
  alreadyClaimed?: boolean;
  day: number;
  coins: number;
  diamonds: number;
  progress: CreatorRewardsProgress;
} {
  const curr = loadCreatorRewardsProgress(uid);
  const today = getTodayIsoDate(now);
  if (curr.checkIn.lastClaimDate === today) {
    return {
      ok: false,
      alreadyClaimed: true,
      day: curr.checkIn.streakDays || 1,
      coins: 0,
      diamonds: 0,
      progress: curr,
    };
  }

  const reward = getNextCheckInReward(curr, now);
  const next: CreatorRewardsProgress = {
    ...curr,
    checkIn: {
      streakDays: reward.nextDay,
      lastClaimDate: today,
      totalCoinsEarned: curr.checkIn.totalCoinsEarned + reward.coins,
      totalDiamondsEarned: curr.checkIn.totalDiamondsEarned + reward.diamonds,
    },
  };
  saveCreatorRewardsProgress(uid, next);
  adjustLocalUserWallet(uid, {
    coinsDelta: reward.coins,
    diamondsDelta: reward.diamonds,
  });
  appendLocalTransaction({
    id: `tx_checkin_${uid}_${today}`,
    userId: uid,
    targetUserId: uid,
    type: 'CREATOR_REWARD_EARNED',
    amountCoins: reward.coins,
    amountDiamonds: reward.diamonds,
    amountUsd: 0,
    platformFeeUsd: 0,
    description: `Daily Check-in Day ${reward.nextDay} Bonus`,
  });

  return {
    ok: true,
    day: reward.nextDay,
    coins: reward.coins,
    diamonds: reward.diamonds,
    progress: next,
  };
}

export function recordMissionActivity(uid: string, missionId: string, incrementBy = 1): void {
  if (!uid || !missionId) return;
  const curr = loadCreatorRewardsProgress(uid);
  const prevCount = Number(curr.missionCounts[missionId] || 0);
  const next: CreatorRewardsProgress = {
    ...curr,
    missionCounts: {
      ...curr.missionCounts,
      [missionId]: prevCount + Math.max(1, incrementBy),
    },
  };
  saveCreatorRewardsProgress(uid, next);
}

export function claimMissionReward(
  uid: string,
  missionId: string
): {
  ok: boolean;
  error?: string;
  coins: number;
  diamonds: number;
  progress: CreatorRewardsProgress;
} {
  const def = CREATOR_MISSIONS.find((m) => m.id === missionId);
  const curr = loadCreatorRewardsProgress(uid);
  if (!def) {
    return { ok: false, error: 'Unknown mission', coins: 0, diamonds: 0, progress: curr };
  }
  if (curr.claimedMissions.includes(missionId)) {
    return { ok: false, error: 'Reward already claimed', coins: 0, diamonds: 0, progress: curr };
  }
  const count = Number(curr.missionCounts[missionId] || 0);
  if (count < def.target) {
    return {
      ok: false,
      error: `Progress ${count}/${def.target}`,
      coins: 0,
      diamonds: 0,
      progress: curr,
    };
  }

  const next: CreatorRewardsProgress = {
    ...curr,
    claimedMissions: [...curr.claimedMissions, missionId],
    checkIn: {
      ...curr.checkIn,
      totalCoinsEarned: curr.checkIn.totalCoinsEarned + def.rewardCoins,
      totalDiamondsEarned: curr.checkIn.totalDiamondsEarned + def.rewardDiamonds,
    },
  };
  saveCreatorRewardsProgress(uid, next);
  adjustLocalUserWallet(uid, {
    coinsDelta: def.rewardCoins,
    diamondsDelta: def.rewardDiamonds,
  });
  appendLocalTransaction({
    id: `tx_mission_${uid}_${missionId}_${Date.now()}`,
    userId: uid,
    targetUserId: uid,
    type: 'CREATOR_REWARD_EARNED',
    amountCoins: def.rewardCoins,
    amountDiamonds: def.rewardDiamonds,
    amountUsd: 0,
    platformFeeUsd: 0,
    description: `Mission Completed: ${def.titleEn}`,
  });

  return {
    ok: true,
    coins: def.rewardCoins,
    diamonds: def.rewardDiamonds,
    progress: next,
  };
}

export function redeemReferralInviteCode(
  uid: string,
  rawCode: string
): { ok: boolean; error?: string; progress: CreatorRewardsProgress } {
  const code = rawCode.trim().toUpperCase();
  const curr = loadCreatorRewardsProgress(uid);
  if (!code || code.length < 4) {
    return { ok: false, error: 'Enter a valid referral code (e.g. SL123456).', progress: curr };
  }
  if (code === curr.referralCode) {
    return { ok: false, error: 'You cannot redeem your own referral code.', progress: curr };
  }
  if (curr.redeemedReferralCode) {
    return { ok: false, error: 'Referral welcome bonus already claimed.', progress: curr };
  }

  const bonusCoins = 40;
  const bonusDiamonds = 15;
  const next: CreatorRewardsProgress = {
    ...curr,
    redeemedReferralCode: code,
    checkIn: {
      ...curr.checkIn,
      totalCoinsEarned: curr.checkIn.totalCoinsEarned + bonusCoins,
      totalDiamondsEarned: curr.checkIn.totalDiamondsEarned + bonusDiamonds,
    },
  };
  saveCreatorRewardsProgress(uid, next);
  adjustLocalUserWallet(uid, {
    coinsDelta: bonusCoins,
    diamondsDelta: bonusDiamonds,
  });
  appendLocalTransaction({
    id: `tx_ref_${uid}_${code}`,
    userId: uid,
    targetUserId: uid,
    type: 'CREATOR_REWARD_EARNED',
    amountCoins: bonusCoins,
    amountDiamonds: bonusDiamonds,
    amountUsd: 0,
    platformFeeUsd: 0,
    description: `Referral Bonus (${code})`,
  });

  return { ok: true, progress: next };
}
