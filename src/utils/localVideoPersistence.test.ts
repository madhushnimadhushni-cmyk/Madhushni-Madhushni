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

import type { VideoPost } from '../types';
import {
  claimGuestVideosForUser,
  deleteLocalPublishedVideo,
  getLocalPublishedVideos,
  saveLocalPublishedVideo,
} from '../services/localVideoService';

function makePost(id: string, creatorId = 'local_guest_test'): VideoPost {
  return {
    id,
    creatorId,
    creatorUsername: 'sl_creator',
    creatorAvatarUrl: '/src/assets/images/sl_creator_avatar_1796749679195.jpg',
    videoUrl: `idb://media_${id}`,
    thumbnailUrl: '/src/assets/images/sl_colombo_night_1796749677863.jpg',
    caption: `Video ${id}`,
    hashtags: ['srilanka'],
    soundTitle: 'Original Sound',
    durationMs: 10000,
    viewsCount: 0,
    likesCount: 0,
    dislikesCount: 0,
    commentsCount: 0,
    savesCount: 0,
    visibility: 'PUBLIC',
    status: 'ACTIVE',
    createdAt: null,
  };
}

test('published videos stay saved beyond 60 items and are only removed on explicit delete', () => {
  store.clear();
  for (let i = 1; i <= 75; i += 1) {
    saveLocalPublishedVideo(makePost(`vid_${i}`, 'local_creator_1'));
  }

  const saved = getLocalPublishedVideos('local_creator_1');
  assert.equal(saved.length, 75);
  assert.ok(saved.some((v) => v.id === 'vid_1'));
  assert.ok(saved.some((v) => v.id === 'vid_75'));

  deleteLocalPublishedVideo('vid_10');
  const afterDelete = getLocalPublishedVideos('local_creator_1');
  assert.equal(afterDelete.length, 74);
  assert.equal(afterDelete.some((v) => v.id === 'vid_10'), false);
});

test('claimGuestVideosForUser preserves guest uploads when user signs in', () => {
  store.clear();
  saveLocalPublishedVideo(makePost('guest_vid_1', 'local_guest_abc'));
  claimGuestVideosForUser('signed_in_uid_99');

  const mine = getLocalPublishedVideos('signed_in_uid_99');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, 'guest_vid_1');
  assert.equal(mine[0].creatorId, 'signed_in_uid_99');
});
