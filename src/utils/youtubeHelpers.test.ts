import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeStreamDownloadUrl,
  extractYouTubeVideoId,
  formatYouTubeClock,
  parseDurationLabelToSec,
  toYouTubeVideoPost,
} from '../services/youtubeSearchService.ts';

describe('extractYouTubeVideoId', () => {
  it('parses standard watch, shorts, music, and youtu.be URLs', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://youtu.be/PgCliOsvgHU?si=abc'), 'PgCliOsvgHU');
    assert.equal(extractYouTubeVideoId('https://youtube.com/shorts/abcDEF12345'), 'abcDEF12345');
    assert.equal(extractYouTubeVideoId('https://music.youtube.com/watch?v=Zy_9xAB12cD'), 'Zy_9xAB12cD');
    assert.equal(extractYouTubeVideoId('youtube://PgCliOsvgHU'), 'PgCliOsvgHU');
    assert.equal(extractYouTubeVideoId('PgCliOsvgHU'), 'PgCliOsvgHU');
  });

  it('returns null for non-YouTube URLs or invalid IDs', () => {
    assert.equal(extractYouTubeVideoId('https://www.tiktok.com/@user/video/123'), null);
    assert.equal(extractYouTubeVideoId('manike mage hithe'), null);
  });
});

describe('duration and clock helpers', () => {
  it('parses mm:ss and hh:mm:ss labels to seconds', () => {
    assert.equal(parseDurationLabelToSec('3:15'), 195);
    assert.equal(parseDurationLabelToSec('1:02:05'), 3725);
    assert.equal(parseDurationLabelToSec('invalid'), 0);
  });

  it('formats seconds cleanly to mm:ss or hh:mm:ss', () => {
    assert.equal(formatYouTubeClock(195), '3:15');
    assert.equal(formatYouTubeClock(3725), '1:02:05');
  });
});

describe('buildYouTubeEmbedUrl & toYouTubeVideoPost', () => {
  it('builds safe embed URLs with requested playback flags', () => {
    const url = buildYouTubeEmbedUrl('PgCliOsvgHU', { autoplay: true, muted: true, loop: true });
    assert.ok(url.startsWith('https://www.youtube-nocookie.com/embed/PgCliOsvgHU?'));
    assert.ok(url.includes('autoplay=1'));
    assert.ok(url.includes('mute=1'));
    assert.ok(url.includes('playlist=PgCliOsvgHU'));
  });

  it('converts YouTube video into youtube:// playable reel when no direct MP4 stream is provided', () => {
    const post = toYouTubeVideoPost(
      {
        videoId: 'PgCliOsvgHU',
        title: 'Manike Mage Hithe',
        channelTitle: 'Yohani',
        channelAvatarUrl: '',
        thumbnailUrl: 'https://i.ytimg.com/vi/PgCliOsvgHU/hqdefault.jpg',
        durationText: '2:45',
        durationSec: 165,
        viewsText: '100M views',
        publishedText: '3 years ago',
        watchUrl: 'https://www.youtube.com/watch?v=PgCliOsvgHU',
        embedUrl: 'https://www.youtube.com/embed/PgCliOsvgHU',
        isShort: false,
      },
      { uid: 'u_1', username: 'kaveesha', avatarUrl: 'https://example.com/a.jpg' }
    );
    assert.equal(post.videoUrl, 'youtube://PgCliOsvgHU');
    assert.equal(post.creatorUsername, 'kaveesha');
    assert.equal(post.durationMs, 165000);
    assert.ok(post.soundTitle.includes('Manike Mage Hithe'));
  });

  it('wraps direct resolved YouTube CDN URLs through proxy on web and direct on APK', () => {
    const stream = 'https://rr2---sn-abc.googlevideo.com/videoplayback?id=123';
    const proxied = buildYouTubeStreamDownloadUrl(stream, 'song.mp4', true);
    const direct = buildYouTubeStreamDownloadUrl(stream, 'song.mp4', false);
    assert.ok(proxied.startsWith('/api/youtube/stream?url='));
    assert.ok(proxied.includes('download=1'));
    assert.equal(direct, stream);
  });
});
