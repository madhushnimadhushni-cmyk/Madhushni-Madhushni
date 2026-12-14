import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Music,
  Scissors,
  Send,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { UserProfile, VideoPost } from '../types';
import { useBackHandler } from '../utils/backNavigation';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeStreamDownloadUrl,
  formatYouTubeClock,
  resolveYouTubeStreams,
  toYouTubeVideoPost,
  YouTubeEditPreset,
  YouTubeSearchVideo,
} from '../services/youtubeSearchService';

interface YouTubeImportModalProps {
  video: YouTubeSearchVideo;
  currentUser: UserProfile | null;
  onClose: () => void;
  onPostDirectly: (post: VideoPost) => void;
  onEditMedia: (preset: YouTubeEditPreset) => void;
  onNotify: (msg: string) => void;
}

export function YouTubeImportModal({
  video,
  currentUser,
  onClose,
  onPostDirectly,
  onEditMedia,
  onNotify,
}: YouTubeImportModalProps) {
  useBackHandler(true, onClose, 60);

  const [caption, setCaption] = useState(
    `${video.title} · ${video.channelTitle} #youtube #sltiktok`.slice(0, 480)
  );
  const [resolvingAction, setResolvingAction] = useState<
    null | 'download_video' | 'download_audio' | 'post' | 'edit'
  >(null);
  const [fallbackModeOpen, setFallbackModeOpen] = useState(false);
  const [downloadStatusMsg, setDownloadStatusMsg] = useState<string | null>(null);

  const localEditFileRef = useRef<HTMLInputElement | null>(null);
  const localAudioFileRef = useRef<HTMLInputElement | null>(null);

  const triggerBrowserDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownload = async (mode: 'video' | 'audio') => {
    if (resolvingAction) return;
    setResolvingAction(mode === 'video' ? 'download_video' : 'download_audio');
    setDownloadStatusMsg(null);
    try {
      const resolved = await resolveYouTubeStreams(video.videoId, mode);
      const rawMediaUrl = mode === 'audio' ? resolved.audioUrl : resolved.videoUrl || resolved.audioUrl;
      if (rawMediaUrl) {
        const ext = mode === 'audio' ? 'm4a' : 'mp4';
        const safeBase = video.title.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 40) || video.videoId;
        const filename = `${safeBase}.${ext}`;
        const dlUrl = buildYouTubeStreamDownloadUrl(rawMediaUrl, filename);
        triggerBrowserDownload(dlUrl, filename);
        setDownloadStatusMsg(
          mode === 'audio'
            ? 'Song / Audio download started!'
            : 'MP4 Video download started!'
        );
        onNotify(mode === 'audio' ? 'Downloading YouTube audio...' : 'Downloading YouTube MP4...');
      } else {
        setFallbackModeOpen(true);
        setDownloadStatusMsg(
          'YouTube blocked direct stream extraction. Use Quick Save below, then pick the saved file to Edit or Upload.'
        );
      }
    } catch {
      setFallbackModeOpen(true);
      setDownloadStatusMsg('Tap Quick Save below to download, then pick the file into SL TIKTOK.');
    } finally {
      setResolvingAction(null);
    }
  };

  const handleDirectPost = async () => {
    if (resolvingAction) return;
    setResolvingAction('post');
    try {
      const resolved = await resolveYouTubeStreams(video.videoId, 'video').catch(() => null);
      const post = toYouTubeVideoPost(video, currentUser, {
        resolvedStreamUrl: resolved?.videoUrl || undefined,
        resolvedAudioUrl: resolved?.audioUrl || undefined,
        caption: caption.trim() || `${video.title} #youtube #sltiktok`,
      });
      onPostDirectly(post);
    } finally {
      setResolvingAction(null);
    }
  };

  const handleOpenInEditor = async () => {
    if (resolvingAction) return;
    setResolvingAction('edit');
    try {
      const resolved = await resolveYouTubeStreams(video.videoId, 'video').catch(() => null);
      const videoUrl = resolved?.videoUrl
        ? buildYouTubeStreamDownloadUrl(resolved.videoUrl, `${video.videoId}.mp4`).replace('&download=1', '')
        : `youtube://${video.videoId}`;
      onEditMedia({
        videoUrl,
        title: caption.trim() || video.title,
        author: video.channelTitle,
        thumbUrl: video.thumbnailUrl,
        durationSec: Math.max(5, video.durationSec || 30),
        soundUrl: resolved?.audioUrl || undefined,
      });
    } finally {
      setResolvingAction(null);
    }
  };

  const handlePickedLocalFile = (e: React.ChangeEvent<HTMLInputElement>, isAudioPick: boolean) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isAudio = isAudioPick || file.type.startsWith('audio/');
    onEditMedia({
      videoUrl: isAudio ? `youtube://${video.videoId}` : null,
      file: isAudio ? null : file,
      audioFile: isAudio ? file : null,
      title: caption.trim() || video.title,
      author: video.channelTitle,
      thumbUrl: video.thumbnailUrl,
      durationSec: Math.max(5, video.durationSec || 30),
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-lg bg-[#121216] border border-white/15 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FF0000] text-white flex items-center justify-center shrink-0">
              <Youtube className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-white truncate">{video.title}</p>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                {video.channelTitle}
                {video.durationSec > 0 ? ` · ${formatYouTubeClock(video.durationSec)}` : ''}
                {video.viewsText ? ` · ${video.viewsText}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close YouTube import"
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-[#A1A1AA] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Playable In-App YouTube Player */}
          <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/10 shadow-lg">
            <iframe
              src={buildYouTubeEmbedUrl(video.videoId, { autoplay: true, muted: false })}
              title={video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>

          {/* Post Caption Editor */}
          <div className="space-y-1.5">
            <label htmlFor="yt-post-caption" className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider">
              Caption for SL TIKTOK Feed
            </label>
            <textarea
              id="yt-post-caption"
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={480}
              placeholder="Write your caption or #hashtags..."
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#20D5EC] resize-none"
            />
          </div>

          {/* Primary Actions: Post Directly & Edit in Studio */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={resolvingAction !== null}
              onClick={handleDirectPost}
              className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#FE2C55] hover:bg-[#E51937] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors"
            >
              {resolvingAction === 'post' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Post Directly Now</span>
            </button>

            <button
              type="button"
              disabled={resolvingAction !== null}
              onClick={handleOpenInEditor}
              className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#20D5EC] hover:opacity-90 disabled:opacity-60 text-black text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-opacity"
            >
              {resolvingAction === 'edit' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Scissors className="w-4 h-4" />
              )}
              <span>Edit &amp; Upload</span>
            </button>
          </div>

          {/* Download Video (MP4) / Download Song (Audio) */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={resolvingAction !== null}
              onClick={() => handleDownload('video')}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#1E1E24] hover:bg-[#2A2A32] disabled:opacity-60 border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {resolvingAction === 'download_video' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#20D5EC]" />
              ) : (
                <Download className="w-4 h-4 text-[#20D5EC]" />
              )}
              <span>Download Video</span>
            </button>

            <button
              type="button"
              disabled={resolvingAction !== null}
              onClick={() => handleDownload('audio')}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#1E1E24] hover:bg-[#2A2A32] disabled:opacity-60 border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {resolvingAction === 'download_audio' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#FE2C55]" />
              ) : (
                <Music className="w-4 h-4 text-[#FE2C55]" />
              )}
              <span>Download Song</span>
            </button>
          </div>

          {downloadStatusMsg && (
            <div className="rounded-xl bg-[#1A1A22] border border-white/10 p-3 flex items-start gap-2 text-xs text-white/90">
              <CheckCircle2 className="w-4 h-4 text-[#20D5EC] shrink-0 mt-0.5" />
              <span>{downloadStatusMsg}</span>
            </div>
          )}

          {/* Quick External Saver & Local File Import into Editor */}
          <div className="rounded-2xl bg-black/80 border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-[#FE2C55]" />
                <span>
                  {fallbackModeOpen
                    ? 'Quick Save & Import File to Edit'
                    : 'Save File or Import Downloaded MP4 / Song'}
                </span>
              </p>
              <a
                href={video.watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-[#20D5EC] hover:underline flex items-center gap-1"
              >
                <span>YouTube</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <a
                href={`https://cobalt.tools/?u=${encodeURIComponent(video.watchUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 rounded-lg bg-[#1A1A22] hover:bg-[#252530] border border-white/10 text-[11px] font-semibold text-white text-center flex items-center justify-center gap-1"
              >
                <span>Cobalt MP4/3</span>
                <ExternalLink className="w-3 h-3 text-[#20D5EC]" />
              </a>
              <a
                href={`https://www.ssyoutube.com/watch?v=${encodeURIComponent(video.videoId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 rounded-lg bg-[#1A1A22] hover:bg-[#252530] border border-white/10 text-[11px] font-semibold text-white text-center flex items-center justify-center gap-1"
              >
                <span>SSYouTube</span>
                <ExternalLink className="w-3 h-3 text-[#FE2C55]" />
              </a>
              <a
                href={`https://cnvmp3.com/?url=${encodeURIComponent(video.watchUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 rounded-lg bg-[#1A1A22] hover:bg-[#252530] border border-white/10 text-[11px] font-semibold text-white text-center flex items-center justify-center gap-1"
              >
                <span>MP3 Song</span>
                <ExternalLink className="w-3 h-3 text-amber-400" />
              </a>
            </div>

            <input
              ref={localEditFileRef}
              type="file"
              accept="video/*"
              onChange={(e) => handlePickedLocalFile(e, false)}
              className="hidden"
            />
            <input
              ref={localAudioFileRef}
              type="file"
              accept="audio/*"
              onChange={(e) => handlePickedLocalFile(e, true)}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => localEditFileRef.current?.click()}
                className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#20D5EC]" />
                <span>Pick Saved MP4 → Edit</span>
              </button>
              <button
                type="button"
                onClick={() => localAudioFileRef.current?.click()}
                className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Music className="w-3.5 h-3.5 text-[#FE2C55]" />
                <span>Pick Saved Song → Edit</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
