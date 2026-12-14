import { UserProfile, VideoPost } from '../types';
import { isBackendProxyLikelyAvailable } from './tiktokSearchService';

export interface YouTubeSearchVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  channelAvatarUrl: string;
  thumbnailUrl: string;
  durationText: string;
  durationSec: number;
  viewsText: string;
  publishedText: string;
  watchUrl: string;
  embedUrl: string;
  isShort: boolean;
}

export interface YouTubeResolvedStreams {
  videoId: string;
  title: string;
  authorName: string;
  thumbnailUrl: string;
  durationSec: number;
  watchUrl: string;
  embedUrl: string;
  videoUrl: string;
  audioUrl: string;
  resolvedVia: string;
  fallbackRequired: boolean;
}

export interface YouTubeEditPreset {
  videoUrl?: string | null;
  file?: File | null;
  audioFile?: File | null;
  title: string;
  author: string;
  thumbUrl: string;
  durationSec: number;
  soundUrl?: string;
}

const DEFAULT_FALLBACK_THUMB = '/src/assets/images/sl_colombo_night_1796749677863.jpg';
const DEFAULT_FALLBACK_AVATAR = '/src/assets/images/sl_creator_avatar_1796749679195.jpg';

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  if (trimmed.startsWith('youtube://')) {
    const candidate = trimmed.slice(10).split(/[?#/]/)[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const pathMatch = parsed.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch?.[1]) return pathMatch[1];
    }
  } catch {
    // Not a valid URL
  }
  return null;
}

export function parseDurationLabelToSec(label: string): number {
  const clean = (label || '').trim();
  if (!clean) return 0;
  const parts = clean.split(':').map((p) => Number(p.trim()));
  if (parts.length < 2 || parts.length > 3) return 0;
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function formatYouTubeClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  opts?: { autoplay?: boolean; muted?: boolean; loop?: boolean }
): string {
  const cleanId = extractYouTubeVideoId(videoId) || videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 11);
  const params = new URLSearchParams({
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
    enablejsapi: '1',
  });
  if (opts?.autoplay) params.set('autoplay', '1');
  if (opts?.muted) params.set('mute', '1');
  if (opts?.loop && cleanId) {
    params.set('loop', '1');
    params.set('playlist', cleanId);
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(cleanId)}?${params.toString()}`;
}

export function buildYouTubeStreamDownloadUrl(
  rawMediaUrl: string,
  filename: string,
  useProxy = isBackendProxyLikelyAvailable()
): string {
  const clean = (rawMediaUrl || '').trim();
  if (!clean) return '';
  if (useProxy && clean.startsWith('https://')) {
    return `/api/youtube/stream?url=${encodeURIComponent(clean)}&download=1&filename=${encodeURIComponent(filename)}`;
  }
  return clean;
}

export function toYouTubeVideoPost(
  yt: YouTubeSearchVideo,
  creator?: Pick<UserProfile, 'uid' | 'username' | 'avatarUrl'> | null,
  options?: {
    resolvedStreamUrl?: string;
    resolvedAudioUrl?: string;
    caption?: string;
    visibility?: 'PUBLIC' | 'FRIENDS' | 'PRIVATE';
    useProxy?: boolean;
  }
): VideoPost {
  const useProxy = options?.useProxy ?? isBackendProxyLikelyAvailable();
  const cleanStream = (options?.resolvedStreamUrl || '').trim();
  const playableUrl = cleanStream
    ? useProxy && cleanStream.startsWith('https://')
      ? `/api/youtube/stream?url=${encodeURIComponent(cleanStream)}`
      : cleanStream
    : `youtube://${yt.videoId}`;

  const safeCreatorUsername = (
    creator?.username ||
    yt.channelTitle.replace(/[^a-zA-Z0-9_.]/g, '').toLowerCase() ||
    'youtube_creator'
  ).slice(0, 32);

  return {
    id: `yt_${yt.videoId}_${Date.now().toString(36)}`,
    creatorId: creator?.uid || `yt_ch_${yt.videoId}`,
    creatorUsername: safeCreatorUsername,
    creatorAvatarUrl: creator?.avatarUrl || yt.channelAvatarUrl || DEFAULT_FALLBACK_AVATAR,
    videoUrl: playableUrl,
    thumbnailUrl: yt.thumbnailUrl || `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg` || DEFAULT_FALLBACK_THUMB,
    caption: (options?.caption || `${yt.title} · ${yt.channelTitle} #youtube #sltiktok`).slice(0, 500),
    hashtags: ['youtube', 'sltiktok', ...(yt.isShort ? ['shorts'] : [])],
    soundTitle: `${yt.title} · ${yt.channelTitle}`.slice(0, 120),
    soundUrl: options?.resolvedAudioUrl || undefined,
    soundCoverUrl: yt.thumbnailUrl || undefined,
    durationMs: Math.max(5000, (yt.durationSec || 60) * 1000),
    viewsCount: 0,
    likesCount: 0,
    dislikesCount: 0,
    commentsCount: 0,
    savesCount: 0,
    visibility: options?.visibility || 'PUBLIC',
    status: 'ACTIVE',
    createdAt: null,
  };
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 9500): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json') && !ct.includes('text/javascript')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function searchPipedDirect(rawQuery: string): Promise<YouTubeSearchVideo[]> {
  const directId = extractYouTubeVideoId(rawQuery);
  if (directId) {
    const watchUrl = `https://www.youtube.com/watch?v=${directId}`;
    const oe = await fetchJsonSafe<{ title?: string; author_name?: string; thumbnail_url?: string }>(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      6500
    );
    return [
      {
        videoId: directId,
        title: oe?.title || `YouTube Video (${directId})`,
        channelTitle: oe?.author_name || 'YouTube',
        channelAvatarUrl: '',
        thumbnailUrl: oe?.thumbnail_url || `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
        durationText: '3:00',
        durationSec: 180,
        viewsText: '',
        publishedText: 'YouTube',
        watchUrl,
        embedUrl: `https://www.youtube.com/embed/${directId}`,
        isShort: rawQuery.includes('/shorts/'),
      },
    ];
  }

  const query = rawQuery.trim() || 'Sri Lanka trending songs music videos';
  const data = await fetchJsonSafe<{
    items?: Array<{
      url?: string;
      type?: string;
      title?: string;
      thumbnail?: string;
      uploaderName?: string;
      uploaderAvatar?: string;
      duration?: number;
      views?: number;
      uploadedDate?: string;
      isShort?: boolean;
    }>;
  }>(`https://api.piped.private.coffee/search?q=${encodeURIComponent(query)}&filter=all`, 9000);

  const list: YouTubeSearchVideo[] = [];
  const seen = new Set<string>();
  for (const item of data?.items || []) {
    if (item.type !== 'stream' || !item.url) continue;
    const m = item.url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    const videoId = m?.[1];
    if (!videoId || seen.has(videoId)) continue;
    seen.add(videoId);
    const sec = Math.max(0, Number(item.duration || 0));
    list.push({
      videoId,
      title: (item.title || 'YouTube Video').slice(0, 200),
      channelTitle: (item.uploaderName || 'YouTube').slice(0, 80),
      channelAvatarUrl: item.uploaderAvatar || '',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationText: sec > 0 ? formatYouTubeClock(sec) : '',
      durationSec: sec,
      viewsText: item.views ? `${Number(item.views).toLocaleString()} views` : '',
      publishedText: item.uploadedDate || '',
      watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      isShort: Boolean(item.isShort),
    });
  }
  return list.slice(0, 28);
}

export async function searchYouTube(rawQuery: string): Promise<{
  videos: YouTubeSearchVideo[];
  query: string;
  usedDirectFallback: boolean;
}> {
  const trimmed = rawQuery.trim();
  if (isBackendProxyLikelyAvailable()) {
    const res = await fetchJsonSafe<{ videos?: YouTubeSearchVideo[]; query?: string }>(
      `/api/youtube/search?q=${encodeURIComponent(trimmed)}`,
      10000
    );
    if (res && Array.isArray(res.videos)) {
      if (res.videos.length > 0) {
        return { videos: res.videos, query: trimmed, usedDirectFallback: false };
      }
    }
  }

  const direct = await searchPipedDirect(trimmed);
  return { videos: direct, query: trimmed, usedDirectFallback: true };
}

export async function fetchYouTubeTrending(): Promise<YouTubeSearchVideo[]> {
  const res = await searchYouTube('Sri Lanka trending songs music videos');
  return res.videos;
}

export async function resolveYouTubeStreams(
  videoIdOrUrl: string,
  mode: 'video' | 'audio' = 'video'
): Promise<YouTubeResolvedStreams> {
  const extracted = extractYouTubeVideoId(videoIdOrUrl) || videoIdOrUrl.trim();
  const watchUrl = `https://www.youtube.com/watch?v=${extracted}`;

  if (isBackendProxyLikelyAvailable()) {
    const res = await fetchJsonSafe<YouTubeResolvedStreams>(
      `/api/youtube/resolve?videoId=${encodeURIComponent(extracted)}&mode=${mode}`,
      12000
    );
    if (res && res.videoId) {
      return res;
    }
    return {
      videoId: extracted,
      title: `YouTube Video (${extracted})`,
      authorName: 'YouTube',
      thumbnailUrl: `https://i.ytimg.com/vi/${extracted}/hqdefault.jpg`,
      durationSec: 0,
      watchUrl,
      embedUrl: `https://www.youtube.com/embed/${extracted}`,
      videoUrl: '',
      audioUrl: '',
      resolvedVia: '',
      fallbackRequired: true,
    };
  }

  // Direct client-side Piped attempt (especially useful in standalone APK on device IP)
  const pipedHosts = ['https://api.piped.private.coffee', 'https://pipedapi.kavin.rocks'];
  for (const host of pipedHosts) {
    const data = await fetchJsonSafe<{
      title?: string;
      uploader?: string;
      thumbnailUrl?: string;
      duration?: number;
      videoStreams?: Array<{ url?: string; videoOnly?: boolean; mimeType?: string }>;
      audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
    }>(`${host}/streams/${encodeURIComponent(extracted)}`, 7000);

    if (data && (data.videoStreams?.length || data.audioStreams?.length)) {
      const muxed = (data.videoStreams || []).find(
        (s) => !s.videoOnly && s.url && (s.mimeType || '').includes('mp4')
      );
      const audio = (data.audioStreams || [])
        .filter((s) => s.url)
        .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0];
      const videoUrl = muxed?.url || '';
      const audioUrl = audio?.url || '';
      if (videoUrl || audioUrl) {
        return {
          videoId: extracted,
          title: data.title || `YouTube Video (${extracted})`,
          authorName: data.uploader || 'YouTube',
          thumbnailUrl: data.thumbnailUrl || `https://i.ytimg.com/vi/${extracted}/hqdefault.jpg`,
          durationSec: Number(data.duration || 0),
          watchUrl,
          embedUrl: `https://www.youtube.com/embed/${extracted}`,
          videoUrl,
          audioUrl,
          resolvedVia: 'piped-client',
          fallbackRequired: false,
        };
      }
    }
  }

  return {
    videoId: extracted,
    title: `YouTube Video (${extracted})`,
    authorName: 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${extracted}/hqdefault.jpg`,
    durationSec: 0,
    watchUrl,
    embedUrl: `https://www.youtube.com/embed/${extracted}`,
    videoUrl: '',
    audioUrl: '',
    resolvedVia: '',
    fallbackRequired: true,
  };
}
