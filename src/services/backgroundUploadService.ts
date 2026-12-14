import { publishVideoPost, STARTER_VISUALS, uploadMediaFile } from './firestoreService';
import { PendingVideoPublishPayload, VideoPost } from '../types';

async function capturePosterBlob(videoObjectUrl: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'metadata';
    const timeout = window.setTimeout(() => {
      resolve(null);
    }, 3000);
    const cleanup = () => window.clearTimeout(timeout);
    vid.onloadeddata = () => {
      try {
        vid.currentTime = Math.min(0.5, vid.duration ? vid.duration * 0.1 : 0);
      } catch {
        // Ignore seek errors
      }
    };
    vid.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = vid.videoWidth || 540;
        canvas.height = vid.videoHeight || 960;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(vid, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            cleanup();
            resolve(blob);
          },
          'image/jpeg',
          0.8
        );
      } catch {
        cleanup();
        resolve(null);
      }
    };
    vid.onerror = () => {
      cleanup();
      resolve(null);
    };
    vid.src = videoObjectUrl;
  });
}

export async function runBackgroundVideoPublish(
  payload: PendingVideoPublishPayload,
  onProgress: (pct: number) => void
): Promise<VideoPost> {
  const startedAt = Date.now();
  let currentPct = 8;
  const report = (nextPct: number) => {
    currentPct = Math.max(currentPct, Math.min(99, Math.round(nextPct)));
    onProgress(currentPct);
  };

  report(10);

  const soundTitle = payload.selectedTrack
    ? `${payload.selectedTrack.title} · ${payload.selectedTrack.artist}`
    : payload.template?.defaultSoundTitle;

  const safeCoverUrl =
    payload.coverThumbnailUrl && !payload.coverThumbnailUrl.startsWith('blob:')
      ? payload.coverThumbnailUrl
      : '';
  let effectiveThumbnail =
    safeCoverUrl ||
    payload.tiktokResolvedThumb ||
    payload.creator.coverUrl ||
    STARTER_VISUALS.colombo;

  const ownedBlobUrl =
    payload.selectedBlob && !payload.selectedIsImage
      ? URL.createObjectURL(payload.selectedBlob)
      : null;

  try {
    if (!safeCoverUrl && !payload.selectedIsImage && payload.selectedBlob) {
      report(15);
      const posterSourceUrl = ownedBlobUrl || payload.previewUrl;
      if (posterSourceUrl) {
        const posterBlob = await capturePosterBlob(posterSourceUrl).catch(() => null);
        if (posterBlob) {
          const uploadedThumb = await uploadMediaFile(posterBlob).catch(() => '');
          if (
            uploadedThumb &&
            !uploadedThumb.startsWith('blob:') &&
            !uploadedThumb.startsWith('idb:')
          ) {
            effectiveThumbnail = uploadedThumb;
          }
        }
      }
    }

    report(22);

    let createdPost: VideoPost;

    if (payload.mode === 'textStory') {
      report(65);
      createdPost = await publishVideoPost(payload.creator, {
        videoUrl: 'reel://text_story',
        thumbnailUrl: effectiveThumbnail,
        caption: payload.caption || payload.textStoryContent || '',
        visibility: payload.visibility,
        soundTitle,
        soundUrl: payload.selectedTrack?.previewUrl,
        soundCoverUrl: payload.selectedTrack?.coverUrl,
        textOverlay: payload.textOverlay || payload.textStoryContent,
        textOverlayPos: payload.textOverlayPos,
        stickers: payload.stickers,
        filterName: payload.filterName,
        allowComments: payload.allowComments,
        allowDuetStitch: payload.allowDuetStitch,
        originalAudioVolume: payload.originalAudioVolume,
        soundVolume: payload.soundVolume,
        durationMs: 10000,
      });
    } else if (payload.mode === 'template' && payload.template) {
      const templateFiles = payload.templateFiles || [];
      let uploadedSlides: string[] = [];
      if (templateFiles.length > 0) {
        for (let i = 0; i < templateFiles.length; i += 1) {
          const fileUrl = await uploadMediaFile(templateFiles[i], (pct) => {
            const sliceBase = 22 + (i / templateFiles.length) * 60;
            const sliceSpan = 60 / templateFiles.length;
            report(sliceBase + (pct / 100) * sliceSpan);
          });
          uploadedSlides.push(fileUrl);
        }
      } else {
        uploadedSlides = (payload.templatePreviewUrls || []).filter((u) => !u.startsWith('blob:'));
      }

      report(88);
      createdPost = await publishVideoPost(payload.creator, {
        videoUrl: `reel://${payload.template.id}`,
        thumbnailUrl: uploadedSlides[0] || payload.template.previewImage,
        caption:
          payload.template.effect === 'quote-reel' && payload.templateQuote?.trim()
            ? `${payload.templateQuote.trim()} ${payload.caption}`.trim()
            : payload.caption,
        visibility: payload.visibility,
        soundTitle,
        soundUrl: payload.selectedTrack?.previewUrl,
        soundCoverUrl: payload.selectedTrack?.coverUrl,
        templateId: payload.template.id,
        templateName: payload.template.name,
        templateType: 'APP',
        slideUrls: uploadedSlides,
        textOverlay: payload.textOverlay,
        textOverlayPos: payload.textOverlayPos,
        stickers: payload.stickers,
        filterName: payload.filterName,
        allowComments: payload.allowComments,
        allowDuetStitch: payload.allowDuetStitch,
        muteOriginalAudio: payload.muteOriginalAudio,
        originalAudioVolume: payload.originalAudioVolume,
        soundVolume: payload.soundVolume,
        durationMs: payload.template.durationSec * 1000,
      });
    } else if (payload.mode === 'tiktokUrl' && payload.tiktokResolvedVideoUrl) {
      report(65);
      createdPost = await publishVideoPost(payload.creator, {
        videoUrl: payload.tiktokResolvedVideoUrl,
        thumbnailUrl: effectiveThumbnail,
        caption: payload.caption || '#srilanka #tiktok',
        visibility: payload.visibility,
        soundTitle: soundTitle || payload.tiktokResolvedSound || undefined,
        soundUrl: payload.selectedTrack?.previewUrl,
        soundCoverUrl: payload.selectedTrack?.coverUrl,
        textOverlay: payload.textOverlay,
        textOverlayPos: payload.textOverlayPos,
        stickers: payload.stickers,
        filterName: payload.filterName,
        allowComments: payload.allowComments,
        allowDuetStitch: payload.allowDuetStitch,
        muteOriginalAudio: payload.muteOriginalAudio,
        originalAudioVolume: payload.originalAudioVolume,
        soundVolume: payload.soundVolume,
        trimStartSec: payload.trimStartSec,
        trimEndSec: payload.trimEndSec,
        durationMs: 15000,
      });
    } else if (payload.selectedBlob) {
      const uploadedUrl = await uploadMediaFile(payload.selectedBlob, (pct) => {
        report(22 + (pct / 100) * 62);
      });
      report(90);
      createdPost = await publishVideoPost(payload.creator, {
        videoUrl: payload.selectedIsImage ? 'reel://photo_post' : uploadedUrl,
        thumbnailUrl: payload.selectedIsImage ? safeCoverUrl || uploadedUrl : effectiveThumbnail,
        slideUrls: payload.selectedIsImage ? [uploadedUrl] : undefined,
        caption: payload.caption || (payload.selectedIsImage ? '#photo #srilanka' : '#srilanka #sltiktok'),
        visibility: payload.visibility,
        soundTitle: soundTitle || payload.tiktokResolvedSound || undefined,
        soundUrl: payload.selectedTrack?.previewUrl,
        soundCoverUrl: payload.selectedTrack?.coverUrl,
        textOverlay: payload.textOverlay,
        textOverlayPos: payload.textOverlayPos,
        stickers: payload.stickers,
        filterName: payload.filterName,
        allowComments: payload.allowComments,
        allowDuetStitch: payload.allowDuetStitch,
        muteOriginalAudio: payload.muteOriginalAudio,
        originalAudioVolume: payload.originalAudioVolume,
        soundVolume: payload.soundVolume,
        trimStartSec: payload.selectedIsImage ? undefined : payload.trimStartSec,
        trimEndSec: payload.selectedIsImage ? undefined : payload.trimEndSec,
        durationMs: payload.durationMs,
      });
    } else {
      throw new Error('Please select or record a video first.');
    }

    // Ensure the circular upload ring is clearly visible for fast local uploads before completing
    const elapsed = Date.now() - startedAt;
    const minVisualMs = 850;
    if (elapsed < minVisualMs) {
      const steps = 4;
      const stepDelay = Math.round((minVisualMs - elapsed) / steps);
      for (let i = 1; i <= steps; i += 1) {
        await new Promise((r) => window.setTimeout(r, stepDelay));
        const smoothPct = currentPct + ((98 - currentPct) * i) / steps;
        report(smoothPct);
      }
    }

    onProgress(100);
    return createdPost;
  } finally {
    if (ownedBlobUrl) {
      URL.revokeObjectURL(ownedBlobUrl);
    }
  }
}
