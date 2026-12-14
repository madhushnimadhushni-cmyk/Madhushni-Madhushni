import { CommentItem, VideoPost } from '../types';
import {
  deleteIdbUrl,
  deletePublishedVideoFromIdb,
  getAllPublishedVideosFromIdb,
  isIdbUrl,
  requestPersistentStorage,
  savePublishedVideoToIdb,
} from './indexedDbService';

const LOCAL_VIDEOS_KEY = 'sltiktok_local_videos_v1';
const DELETED_VIDEOS_KEY = 'sltiktok_deleted_videos_v1';
export const LOCAL_VIDEOS_UPDATED_EVENT = 'sltiktok_local_videos_updated';
export const LOCAL_SAVED_UPDATED_EVENT = 'sltiktok_local_saved_updated';
export const LOCAL_LIKED_UPDATED_EVENT = 'sltiktok_local_liked_updated';
export const LOCAL_COMMENTS_UPDATED_EVENT = 'sltiktok_local_comments_updated';

// In-memory cache synchronized with IndexedDB + localStorage so videos stay permanently until explicitly deleted
const sessionVideosMap = new Map<string, VideoPost>();
let idbHydrationPromise: Promise<void> | null = null;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // IndexedDB retains complete data even if localStorage quota is full
  }
}

export function getDeletedVideoIds(): Set<string> {
  return new Set(readJson<string[]>(DELETED_VIDEOS_KEY, []));
}

function markVideoDeletedLocally(videoId: string): void {
  if (!videoId) return;
  const set = getDeletedVideoIds();
  set.add(videoId);
  writeJson(DELETED_VIDEOS_KEY, Array.from(set).slice(-500));
}

function unmarkVideoDeletedLocally(videoId: string): void {
  if (!videoId) return;
  const arr = readJson<string[]>(DELETED_VIDEOS_KEY, []);
  if (!arr.includes(videoId)) return;
  writeJson(
    DELETED_VIDEOS_KEY,
    arr.filter((id) => id !== videoId)
  );
}

export async function hydrateLocalPublishedVideos(): Promise<void> {
  if (idbHydrationPromise) return idbHydrationPromise;
  idbHydrationPromise = (async () => {
    void requestPersistentStorage();
    const deleted = getDeletedVideoIds();
    const fromIdb = await getAllPublishedVideosFromIdb();
    const fromStorage = readJson<VideoPost[]>(LOCAL_VIDEOS_KEY, []);
    let changed = false;

    for (const post of [...fromStorage, ...fromIdb]) {
      if (!post?.id || deleted.has(post.id) || post.status === 'REMOVED') continue;
      if (!sessionVideosMap.has(post.id)) {
        sessionVideosMap.set(post.id, post);
        changed = true;
      }
    }

    // Backfill any localStorage-only posts into IndexedDB for long-term durability
    for (const post of fromStorage) {
      if (post?.id && !deleted.has(post.id) && post.status !== 'REMOVED' && !post.videoUrl.startsWith('blob:')) {
        void savePublishedVideoToIdb(post);
      }
    }

    if (changed) {
      window.dispatchEvent(new CustomEvent(LOCAL_VIDEOS_UPDATED_EVENT));
    }
  })();
  return idbHydrationPromise;
}

export function saveLocalPublishedVideo(post: VideoPost): void {
  void requestPersistentStorage();
  unmarkVideoDeletedLocally(post.id);
  const durablePost: VideoPost = {
    ...post,
    status: 'ACTIVE',
  };
  sessionVideosMap.set(durablePost.id, durablePost);

  // Persist server URLs, data URLs, reel://, and persistent idb:// references across reloads without arbitrary 60-item pruning
  if (!durablePost.videoUrl.startsWith('blob:')) {
    const existing = readJson<VideoPost[]>(LOCAL_VIDEOS_KEY, []).filter((v) => v.id !== durablePost.id);
    existing.unshift(durablePost);
    writeJson(LOCAL_VIDEOS_KEY, existing);
    void savePublishedVideoToIdb(durablePost);
  }

  window.dispatchEvent(new CustomEvent(LOCAL_VIDEOS_UPDATED_EVENT));
}

export function deleteLocalPublishedVideo(videoId: string): void {
  markVideoDeletedLocally(videoId);
  const cached = sessionVideosMap.get(videoId);
  if (cached) {
    if (cached.videoUrl && !cached.videoUrl.startsWith('blob:')) void deleteIdbUrl(cached.videoUrl);
    if (isIdbUrl(cached.thumbnailUrl)) void deleteIdbUrl(cached.thumbnailUrl);
  }
  sessionVideosMap.delete(videoId);
  const existing = readJson<VideoPost[]>(LOCAL_VIDEOS_KEY, []);
  const target = existing.find((v) => v.id === videoId);
  if (target) {
    if (target.videoUrl && !target.videoUrl.startsWith('blob:')) void deleteIdbUrl(target.videoUrl);
    if (isIdbUrl(target.thumbnailUrl)) void deleteIdbUrl(target.thumbnailUrl);
  }
  const next = existing.filter((v) => v.id !== videoId);
  if (next.length !== existing.length) {
    writeJson(LOCAL_VIDEOS_KEY, next);
  }
  void deletePublishedVideoFromIdb(videoId);
  window.dispatchEvent(new CustomEvent(LOCAL_VIDEOS_UPDATED_EVENT));
}

export function claimGuestVideosForUser(targetUid: string): void {
  if (!targetUid || targetUid.startsWith('local_guest_')) return;
  const deleted = getDeletedVideoIds();
  let changed = false;

  const migratePost = (post: VideoPost): VideoPost => {
    if (post.creatorId && post.creatorId.startsWith('local_guest_') && post.creatorId !== targetUid) {
      changed = true;
      const updated = { ...post, creatorId: targetUid };
      void savePublishedVideoToIdb(updated);
      return updated;
    }
    return post;
  };

  for (const [id, post] of sessionVideosMap.entries()) {
    if (!deleted.has(id)) {
      sessionVideosMap.set(id, migratePost(post));
    }
  }

  const stored = readJson<VideoPost[]>(LOCAL_VIDEOS_KEY, []);
  const migratedStored = stored.map((p) => (deleted.has(p.id) ? p : migratePost(p)));
  if (changed) {
    writeJson(LOCAL_VIDEOS_KEY, migratedStored);
    window.dispatchEvent(new CustomEvent(LOCAL_VIDEOS_UPDATED_EVENT));
  }
}

export function getLocalPublishedVideos(creatorId?: string): VideoPost[] {
  const deleted = getDeletedVideoIds();
  const map = new Map<string, VideoPost>();
  for (const post of sessionVideosMap.values()) {
    if (!deleted.has(post.id)) {
      map.set(post.id, post);
    }
  }
  for (const post of readJson<VideoPost[]>(LOCAL_VIDEOS_KEY, [])) {
    if (!deleted.has(post.id) && !map.has(post.id)) {
      map.set(post.id, post);
    }
  }
  const all = Array.from(map.values()).filter((v) => v.status !== 'REMOVED');
  if (creatorId) {
    return all.filter((v) => v.creatorId === creatorId);
  }
  return all;
}

export function mergeVideoLists(primary: VideoPost[], secondary: VideoPost[]): VideoPost[] {
  const deleted = getDeletedVideoIds();
  const seen = new Set<string>();
  const merged: VideoPost[] = [];
  for (const v of [...primary, ...secondary]) {
    if (!v || !v.id || seen.has(v.id) || deleted.has(v.id) || v.status === 'REMOVED') continue;
    seen.add(v.id);
    merged.push(v);
  }
  return merged;
}

// ============================================================================
// LOCAL SAVED / FAVORITES PERSISTENCE
// ============================================================================
export function getLocalSavedVideos(uid: string): VideoPost[] {
  if (!uid) return [];
  return readJson<VideoPost[]>(`sltiktok_local_saved_v1_${uid}`, []);
}

export function getLocalSavedVideoIds(uid: string): Set<string> {
  return new Set(getLocalSavedVideos(uid).map((v) => v.id));
}

export function toggleLocalSavedVideo(uid: string, post: VideoPost): boolean {
  if (!uid) return false;
  const key = `sltiktok_local_saved_v1_${uid}`;
  const current = readJson<VideoPost[]>(key, []);
  const exists = current.some((v) => v.id === post.id);
  const next = exists
    ? current.filter((v) => v.id !== post.id)
    : [post, ...current.filter((v) => v.id !== post.id)];
  writeJson(key, next);
  window.dispatchEvent(new CustomEvent(LOCAL_SAVED_UPDATED_EVENT));
  return !exists;
}

export function setLocalSavedVideo(uid: string, post: VideoPost, saved: boolean): void {
  if (!uid) return;
  const key = `sltiktok_local_saved_v1_${uid}`;
  const current = readJson<VideoPost[]>(key, []);
  const next = saved
    ? [post, ...current.filter((v) => v.id !== post.id)]
    : current.filter((v) => v.id !== post.id);
  writeJson(key, next);
  window.dispatchEvent(new CustomEvent(LOCAL_SAVED_UPDATED_EVENT));
}

// ============================================================================
// LOCAL LIKED / REACTIONS PERSISTENCE
// ============================================================================
export function getLocalReactionsMap(uid: string): Record<string, 'LIKE' | 'DISLIKE' | null> {
  if (!uid) return {};
  return readJson<Record<string, 'LIKE' | 'DISLIKE' | null>>(`sltiktok_local_reactions_v1_${uid}`, {});
}

export function getLocalLikedVideos(uid: string): VideoPost[] {
  if (!uid) return [];
  return readJson<VideoPost[]>(`sltiktok_local_liked_v1_${uid}`, []);
}

export function setLocalReaction(
  uid: string,
  post: VideoPost,
  reaction: 'LIKE' | 'DISLIKE' | null
): void {
  if (!uid) return;
  const reactionsKey = `sltiktok_local_reactions_v1_${uid}`;
  const map = getLocalReactionsMap(uid);
  map[post.id] = reaction;
  writeJson(reactionsKey, map);

  const likedKey = `sltiktok_local_liked_v1_${uid}`;
  const liked = readJson<VideoPost[]>(likedKey, []);
  const nextLiked =
    reaction === 'LIKE'
      ? [post, ...liked.filter((v) => v.id !== post.id)]
      : liked.filter((v) => v.id !== post.id);
  writeJson(likedKey, nextLiked);
  window.dispatchEvent(new CustomEvent(LOCAL_LIKED_UPDATED_EVENT));
}

// ============================================================================
// LOCAL FOLLOWING PERSISTENCE
// ============================================================================
export function getLocalFollowingIds(uid: string): Set<string> {
  if (!uid) return new Set();
  const arr = readJson<string[]>(`sltiktok_local_following_v1_${uid}`, []);
  return new Set(arr);
}

export function setLocalFollowingId(uid: string, targetUid: string, following: boolean): void {
  if (!uid || !targetUid) return;
  const set = getLocalFollowingIds(uid);
  if (following) set.add(targetUid);
  else set.delete(targetUid);
  writeJson(`sltiktok_local_following_v1_${uid}`, Array.from(set));
}

// ============================================================================
// LOCAL COMMENTS & COMMENT LIKES PERSISTENCE
// ============================================================================
export function getLocalComments(videoId: string): CommentItem[] {
  if (!videoId) return [];
  return readJson<CommentItem[]>(`sltiktok_local_comments_v1_${videoId}`, []);
}

export function addLocalComment(videoId: string, comment: CommentItem): CommentItem[] {
  const key = `sltiktok_local_comments_v1_${videoId}`;
  const current = getLocalComments(videoId);
  const next = [comment, ...current.filter((c) => c.id !== comment.id)].slice(0, 100);
  writeJson(key, next);
  window.dispatchEvent(new CustomEvent(LOCAL_COMMENTS_UPDATED_EVENT, { detail: { videoId } }));
  return next;
}

export function getLocalLikedCommentIds(uid: string): Set<string> {
  if (!uid) return new Set();
  return new Set(readJson<string[]>(`sltiktok_local_comment_likes_v1_${uid}`, []));
}

export function setLocalCommentLiked(
  uid: string,
  videoId: string,
  commentId: string,
  liked: boolean
): void {
  if (!uid || !commentId) return;
  const likesKey = `sltiktok_local_comment_likes_v1_${uid}`;
  const set = getLocalLikedCommentIds(uid);
  const had = set.has(commentId);
  if (liked) set.add(commentId);
  else set.delete(commentId);
  writeJson(likesKey, Array.from(set));

  if (had !== liked && videoId) {
    const commentsKey = `sltiktok_local_comments_v1_${videoId}`;
    const current = getLocalComments(videoId);
    let changed = false;
    const next = current.map((c) => {
      if (c.id !== commentId) return c;
      changed = true;
      return { ...c, likesCount: Math.max(0, (c.likesCount || 0) + (liked ? 1 : -1)) };
    });
    if (changed) {
      writeJson(commentsKey, next);
      window.dispatchEvent(new CustomEvent(LOCAL_COMMENTS_UPDATED_EVENT, { detail: { videoId } }));
    }
  }
}
