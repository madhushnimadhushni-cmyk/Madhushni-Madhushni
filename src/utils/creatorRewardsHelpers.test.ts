import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
};

(globalThis as unknown as { window: { dispatchEvent: () => boolean } }).window = {
  dispatchEvent: () => true,
};
if (typeof globalThis.CustomEvent === 'undefined') {
  (globalThis as unknown as { CustomEvent: typeof CustomEvent }).CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  } as unknown as typeof CustomEvent;
}

import {
  canClaimDailyCheckIn,
  claimDailyCheckIn,
  claimMissionReward,
  loadCreatorRewardsProgress,
  recordMissionActivity,
  redeemReferralInviteCode,
} from '../services/creatorRewardsService';

test('daily check-in rewards increment streak on consecutive days and prevent duplicate claims same day', () => {
  store.clear();
  const uid = 'creator_rewards_u1';
  const day1 = new Date('2026-12-10T10:00:00Z');
  const day2 = new Date('2026-12-11T10:00:00Z');

  assert.equal(canClaimDailyCheckIn(loadCreatorRewardsProgress(uid), day1), true);
  const res1 = claimDailyCheckIn(uid, day1);
  assert.equal(res1.ok, true);
  assert.equal(res1.day, 1);
  assert.equal(res1.coins, 10);

  // Duplicate same day fails cleanly
  const dup = claimDailyCheckIn(uid, day1);
  assert.equal(dup.ok, false);
  assert.equal(dup.alreadyClaimed, true);

  // Next day increments streak to Day 2
  const res2 = claimDailyCheckIn(uid, day2);
  assert.equal(res2.ok, true);
  assert.equal(res2.day, 2);
  assert.equal(res2.coins, 15);
});

test('missions unlock and pay out coins and diamonds once target is met', () => {
  store.clear();
  const uid = 'creator_rewards_u2';

  const early = claimMissionReward(uid, 'watch_videos');
  assert.equal(early.ok, false);

  recordMissionActivity(uid, 'watch_videos', 5);
  const claimed = claimMissionReward(uid, 'watch_videos');
  assert.equal(claimed.ok, true);
  assert.equal(claimed.coins, 20);
  assert.equal(claimed.diamonds, 2);

  const repeat = claimMissionReward(uid, 'watch_videos');
  assert.equal(repeat.ok, false);
});

test('referral code rejects self-redemption and pays welcome bonus once', () => {
  store.clear();
  const uid = 'creator_rewards_u3';
  const own = loadCreatorRewardsProgress(uid).referralCode;

  const selfRes = redeemReferralInviteCode(uid, own);
  assert.equal(selfRes.ok, false);

  const okRes = redeemReferralInviteCode(uid, 'SLFRIEND9');
  assert.equal(okRes.ok, true);

  const dupRes = redeemReferralInviteCode(uid, 'SLOTHER8');
  assert.equal(dupRes.ok, false);
});
