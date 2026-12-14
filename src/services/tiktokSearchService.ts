import { MusicTrack, VideoPost } from '../types';

export interface TikTokSearchVideo {
  id: string;
  title: string;
  coverUrl: string;
  playUrl: string;
  hdPlayUrl: string;
  durationSec: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  musicTitle: string;
  musicUrl: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  tiktokWebUrl: string;
}

export interface TikTokSearchUser {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  verified: boolean;
  followersCount: number;
  likesCount: number;
  videoCount: number;
  tiktokProfileUrl: string;
}

export interface TikTokSearchResponse {
  videos: TikTokSearchVideo[];
  users: TikTokSearchUser[];
  query: string;
  usedDirectFallback?: boolean;
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'from',
  'video',
  'videos',
  'tiktok',
  'clip',
  'clips',
  'new',
  'song',
  'songs',
]);

const DEFAULT_FALLBACK_THUMB = '/src/assets/images/sl_colombo_night_1796749677863.jpg';
const DEFAULT_FALLBACK_AVATAR = '/src/assets/images/sl_creator_avatar_1796749679195.jpg';

const ALLOWED_TIKTOK_HOSTS = [
  'tiktok.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokcdn-in.com',
  'tiktokcdn-sg.com',
  'tiktokv.com',
  'tikwm.com',
  'muscdn.com',
  'ibytedtos.com',
  'ibyteimg.com',
  'byteoversea.com',
  'ttwstatic.com',
];

function normalizeTikTokHttpsUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    const ok = ALLOWED_TIKTOK_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
    return ok ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function extractTikTokQueryParts(rawQuery: string): {
  raw: string;
  directUrl: string | null;
  profileHandle: string | null;
  cleanKeyword: string;
  compactTag: string;
  words: string[];
  challengeCandidates: string[];
} {
  const raw = rawQuery.trim();
  let directUrl: string | null = null;
  let profileHandle: string | null = null;

  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.includes('tiktok.com') || parsed.hostname.includes('tikwm.com'))
    ) {
      const profileMatch = parsed.pathname.match(/^\/@([a-zA-Z0-9_.]+)\/?$/);
      if (profileMatch?.[1]) {
        profileHandle = profileMatch[1];
      } else {
        directUrl = parsed.toString();
      }
    }
  } catch {
    // Not a URL
  }

  const baseText = profileHandle || raw;
  const cleanKeyword = baseText.replace(/^[#@]+/, '').trim();
  const compactTag = cleanKeyword.replace(/\s+/g, '').toLowerCase();
  const words = cleanKeyword
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9_\u0d80-\u0dff]/gi, ''))
    .filter((w) => w.length >= 2);

  const meaningfulWords = words.filter((w) => !STOPWORDS.has(w));
  const candidateSource = [
    compactTag,
    cleanKeyword.toLowerCase(),
    ...meaningfulWords,
    ...words,
  ].filter(Boolean);

  const seen = new Set<string>();
  const challengeCandidates: string[] = [];
  for (const cand of candidateSource) {
    if (!seen.has(cand)) {
      seen.add(cand);
      challengeCandidates.push(cand);
    }
    if (challengeCandidates.length >= 5) break;
  }

  return {
    raw,
    directUrl,
    profileHandle,
    cleanKeyword,
    compactTag,
    words,
    challengeCandidates,
  };
}

export function scoreTikTokVideoMatch(video: TikTokSearchVideo, rawQuery: string): number {
  const parts = extractTikTokQueryParts(rawQuery);
  const clean = parts.cleanKeyword.toLowerCase();
  if (!clean) return video.viewsCount || 0;

  const title = (video.title || '').toLowerCase();
  const authorU = (video.authorUsername || '').toLowerCase();
  const authorD = (video.authorDisplayName || '').toLowerCase();
  const music = (video.musicTitle || '').toLowerCase();
  const hay = `${title} ${authorU} ${authorD} ${music}`;

  let score = 0;
  if (authorU === clean || authorU.includes(clean)) score += 120;
  if (authorD.includes(clean)) score += 90;
  if (title.includes(clean)) score += 100;
  if (music.includes(clean)) score += 60;

  for (const w of parts.words) {
    if (authorU.includes(w) || authorD.includes(w)) score += 45;
    if (title.includes(w)) score += 30;
    else if (hay.includes(w)) score += 18;
  }

  // Gentle popularity tie-breaker
  score += Math.min(25, Math.log10(Math.max(10, video.viewsCount || 10)) * 3);
  return score;
}

export function extractUniqueTikTokSounds(videos: TikTokSearchVideo[]): MusicTrack[] {
  const seen = new Set<string>();
  const tracks: MusicTrack[] = [];

  for (const tv of videos) {
    if (!tv.musicUrl || !tv.musicTitle) continue;
    const key = `${tv.musicTitle.toLowerCase()}|${tv.musicUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const [rawTitle, rawArtist] = tv.musicTitle.split('·').map((s) => s.trim());
    tracks.push({
      id: `tt_sound_${tv.id}`,
      title: rawTitle || tv.musicTitle,
      artist: rawArtist || `@${tv.authorUsername}`,
      coverUrl: tv.authorAvatarUrl || tv.coverUrl || DEFAULT_FALLBACK_AVATAR,
      previewUrl: tv.musicUrl,
      durationMs: Math.max(5000, (tv.durationSec || 15) * 1000),
    });
  }

  return tracks;
}

let cachedBackendAvailable: boolean | null = null;

export function isBackendProxyLikelyAvailable(): boolean {
  if (cachedBackendAvailable !== null) return cachedBackendAvailable;
  if (typeof window === 'undefined') return true;
  const proto = window.location?.protocol || '';
  const host = window.location?.hostname || '';
  // Capacitor Android / iOS native WebView runs from capacitor:// or http(s)://localhost without Express API routes
  if (proto === 'capacitor:' || proto === 'file:') return false;
  if (
    host === 'localhost' &&
    typeof (window as unknown as { Capacitor?: unknown }).Capacitor !== 'undefined'
  ) {
    return false;
  }
  return true;
}

export function toExternalVideoPost(
  tv: TikTokSearchVideo,
  options?: { useProxy?: boolean }
): VideoPost {
  const bestStream = tv.hdPlayUrl || tv.playUrl;
  const useProxy = options?.useProxy ?? isBackendProxyLikelyAvailable();
  const playableUrl =
    useProxy && bestStream
      ? `/api/tiktok/stream?url=${encodeURIComponent(bestStream)}`
      : bestStream;

  return {
    id: `tt_${tv.id}`,
    creatorId: `tt_${tv.authorId}`,
    creatorUsername: tv.authorUsername || 'tiktok_creator',
    creatorAvatarUrl: tv.authorAvatarUrl || DEFAULT_FALLBACK_AVATAR,
    videoUrl: playableUrl,
    thumbnailUrl: tv.coverUrl || DEFAULT_FALLBACK_THUMB,
    caption: tv.title || `TikTok clip by @${tv.authorUsername}`,
    hashtags: ['tiktok'],
    soundTitle: tv.musicTitle || `Original Sound - @${tv.authorUsername}`,
    soundUrl: tv.musicUrl || undefined,
    durationMs: Math.max(1000, (tv.durationSec || 15) * 1000),
    viewsCount: tv.viewsCount || 0,
    likesCount: tv.likesCount || 0,
    dislikesCount: 0,
    commentsCount: tv.commentsCount || 0,
    savesCount: 0,
    visibility: 'PUBLIC',
    status: 'ACTIVE',
    createdAt: null,
  };
}

interface RawTikwmVideo {
  video_id?: string;
  id?: string;
  title?: string;
  cover?: string;
  origin_cover?: string;
  play?: string;
  hdplay?: string;
  wmplay?: string;
  duration?: number;
  play_count?: number;
  digg_count?: number;
  comment_count?: number;
  share_count?: number;
  music?: string;
  music_info?: {
    title?: string;
    author?: string;
    play?: string;
  };
  author?: {
    id?: string;
    unique_id?: string;
    nickname?: string;
    avatar?: string;
  };
}

function mapRawTikwmVideo(v: RawTikwmVideo): TikTokSearchVideo | null {
  const rawId = String(v.video_id || v.id || '').trim();
  const playUrl = normalizeTikTokHttpsUrl(v.play || v.hdplay || v.wmplay);
  const hdPlayUrl = normalizeTikTokHttpsUrl(v.hdplay || v.play || v.wmplay);
  if (!rawId || !playUrl) return null;

  const uniqueId =
    String(v.author?.unique_id || 'tiktok_creator')
      .replace(/[^a-zA-Z0-9_.]/g, '')
      .slice(0, 40) || 'tiktok_creator';

  const musicTitle = v.music_info?.title
    ? v.music_info.author
      ? `${v.music_info.title} · ${v.music_info.author}`
      : v.music_info.title
    : `Original Sound - @${uniqueId}`;

  return {
    id: rawId,
    title: String(v.title || '').trim().slice(0, 300),
    coverUrl: normalizeTikTokHttpsUrl(v.cover || v.origin_cover),
    playUrl,
    hdPlayUrl: hdPlayUrl || playUrl,
    durationSec: Math.max(1, Number(v.duration || 15)),
    viewsCount: Math.max(0, Number(v.play_count || 0)),
    likesCount: Math.max(0, Number(v.digg_count || 0)),
    commentsCount: Math.max(0, Number(v.comment_count || 0)),
    sharesCount: Math.max(0, Number(v.share_count || 0)),
    musicTitle: musicTitle.slice(0, 120),
    musicUrl: normalizeTikTokHttpsUrl(v.music_info?.play || v.music),
    authorId: String(v.author?.id || uniqueId).slice(0, 64),
    authorUsername: uniqueId,
    authorDisplayName: String(v.author?.nickname || uniqueId).slice(0, 64),
    authorAvatarUrl: normalizeTikTokHttpsUrl(v.author?.avatar),
    tiktokWebUrl: `https://www.tiktok.com/@${encodeURIComponent(uniqueId)}/video/${encodeURIComponent(rawId)}`,
  };
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 8500): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json') && !ct.includes('text/javascript')) {
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function searchDirectTikwm(rawQuery: string): Promise<TikTokSearchResponse> {
  const parts = extractTikTokQueryParts(rawQuery);
  if (parts.directUrl) {
    const info = await fetchJsonSafe<{ code?: number; data?: RawTikwmVideo }>(
      `https://www.tikwm.com/api/?url=${encodeURIComponent(parts.directUrl)}`
    );
    const mapped = info?.code === 0 && info.data ? mapRawTikwmVideo(info.data) : null;
    const users: TikTokSearchUser[] = mapped
      ? [
          {
            uid: `tt_user_${mapped.authorId}`,
            username: mapped.authorUsername,
            displayName: mapped.authorDisplayName,
            avatarUrl: mapped.authorAvatarUrl,
            bio: 'TikTok Creator',
            verified: false,
            followersCount: 0,
            likesCount: mapped.likesCount,
            videoCount: 1,
            tiktokProfileUrl: `https://www.tiktok.com/@${encodeURIComponent(mapped.authorUsername)}`,
          },
        ]
      : [];
    return {
      videos: mapped ? [mapped] : [],
      users,
      query: rawQuery,
      usedDirectFallback: true,
    };
  }

  const userKeyword = parts.profileHandle || parts.cleanKeyword;
  const [userPayload, ...challengePayloads] = await Promise.all([
    fetchJsonSafe<{
      data?: {
        user_list?: Array<{
          user?: {
            id?: string;
            uniqueId?: string;
            nickname?: string;
            avatarLarger?: string;
            avatarMedium?: string;
            signature?: string;
            verified?: boolean;
          };
          stats?: {
            followerCount?: number;
            heartCount?: number;
            videoCount?: number;
          };
        }>;
      };
    }>(`https://www.tikwm.com/api/user/search?keywords=${encodeURIComponent(userKeyword)}&count=12`),
    ...parts.challengeCandidates.slice(0, 3).map((cand) =>
      fetchJsonSafe<{ data?: { challenge_list?: Array<{ id?: string; cha_name?: string }> } }>(
        `https://www.tikwm.com/api/challenge/search?keywords=${encodeURIComponent(cand)}&count=4`
      )
    ),
  ]);

  const users: TikTokSearchUser[] = (userPayload?.data?.user_list || [])
    .filter((item) => item?.user?.uniqueId)
    .map((item) => {
      const u = item.user!;
      const uname = String(u.uniqueId || '').slice(0, 48);
      return {
        uid: `tt_user_${String(u.id || uname).slice(0, 64)}`,
        username: uname,
        displayName: String(u.nickname || uname).slice(0, 64),
        avatarUrl: normalizeTikTokHttpsUrl(u.avatarLarger || u.avatarMedium),
        bio: String(u.signature || '').slice(0, 180),
        verified: Boolean(u.verified),
        followersCount: Math.max(0, Number(item.stats?.followerCount || 0)),
        likesCount: Math.max(0, Number(item.stats?.heartCount || 0)),
        videoCount: Math.max(0, Number(item.stats?.videoCount || 0)),
        tiktokProfileUrl: `https://www.tiktok.com/@${encodeURIComponent(uname)}`,
      };
    });

  const challengeIdSet = new Set<string>();
  for (const cp of challengePayloads) {
    for (const c of cp?.data?.challenge_list || []) {
      const cid = String(c?.id || '').trim();
      if (cid) challengeIdSet.add(cid);
      if (challengeIdSet.size >= 4) break;
    }
    if (challengeIdSet.size >= 4) break;
  }

  const postsList = await Promise.all(
    Array.from(challengeIdSet)
      .slice(0, 3)
      .map((cid) =>
        fetchJsonSafe<{ data?: { videos?: RawTikwmVideo[] } }>(
          `https://www.tikwm.com/api/challenge/posts?challenge_id=${encodeURIComponent(cid)}&count=12`
        )
      )
  );

  const videoMap = new Map<string, TikTokSearchVideo>();
  for (const pl of postsList) {
    for (const rawVid of pl?.data?.videos || []) {
      const mapped = mapRawTikwmVideo(rawVid);
      if (mapped && !videoMap.has(mapped.id)) {
        videoMap.set(mapped.id, mapped);
      }
    }
  }

  if (videoMap.size < 6) {
    const [lkFeed, usFeed] = await Promise.all([
      fetchJsonSafe<{ data?: RawTikwmVideo[] }>(
        'https://www.tikwm.com/api/feed/list?region=LK&count=20'
      ),
      fetchJsonSafe<{ data?: RawTikwmVideo[] }>(
        'https://www.tikwm.com/api/feed/list?region=US&count=20'
      ),
    ]);
    const terms = parts.words.length > 0 ? parts.words : [parts.cleanKeyword.toLowerCase()];
    for (const rawVid of [...(lkFeed?.data || []), ...(usFeed?.data || [])]) {
      const mapped = mapRawTikwmVideo(rawVid);
      if (!mapped || videoMap.has(mapped.id)) continue;
      const hay = `${mapped.title} ${mapped.authorUsername} ${mapped.authorDisplayName} ${mapped.musicTitle}`.toLowerCase();
      if (terms.some((t) => t && hay.includes(t))) {
        videoMap.set(mapped.id, mapped);
      }
    }
  }

  const sortedVideos = Array.from(videoMap.values())
    .sort((a, b) => scoreTikTokVideoMatch(b, rawQuery) - scoreTikTokVideoMatch(a, rawQuery))
    .slice(0, 24);

  return {
    videos: sortedVideos,
    users: users.slice(0, 15),
    query: rawQuery,
    usedDirectFallback: true,
  };
}

export async function fetchOriginalTikTokTrending(): Promise<{
  videos: TikTokSearchVideo[];
  usedDirectFallback: boolean;
}> {
  if (isBackendProxyLikelyAvailable()) {
    const localJson = await fetchJsonSafe<{ videos?: TikTokSearchVideo[] }>(
      '/api/tiktok/trending',
      7000
    );
    if (localJson && Array.isArray(localJson.videos)) {
      cachedBackendAvailable = true;
      if (localJson.videos.length > 0) {
        return { videos: localJson.videos, usedDirectFallback: false };
      }
    } else {
      cachedBackendAvailable = false;
    }
  }

  const direct = await fetchJsonSafe<{ data?: RawTikwmVideo[] }>(
    'https://www.tikwm.com/api/feed/list?region=LK&count=16',
    9000
  );
  const videos = (direct?.data || [])
    .map(mapRawTikwmVideo)
    .filter((v): v is TikTokSearchVideo => v !== null);
  return { videos, usedDirectFallback: true };
}

export async function searchOriginalTikTok(rawQuery: string): Promise<TikTokSearchResponse> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    const trending = await fetchOriginalTikTokTrending();
    return {
      videos: trending.videos,
      users: [],
      query: '',
      usedDirectFallback: trending.usedDirectFallback,
    };
  }

  if (isBackendProxyLikelyAvailable()) {
    const backendRes = await fetchJsonSafe<TikTokSearchResponse>(
      `/api/tiktok/search?q=${encodeURIComponent(trimmed)}`,
      10000
    );
    if (backendRes && Array.isArray(backendRes.videos) && Array.isArray(backendRes.users)) {
      cachedBackendAvailable = true;
      return {
        ...backendRes,
        usedDirectFallback: false,
      };
    }
    cachedBackendAvailable = false;
  }

  return await searchDirectTikwm(trimmed);
}
