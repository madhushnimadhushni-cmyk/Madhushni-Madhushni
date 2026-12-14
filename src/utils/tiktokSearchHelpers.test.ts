import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTikTokQueryParts,
  extractUniqueTikTokSounds,
  scoreTikTokVideoMatch,
  toExternalVideoPost,
  type TikTokSearchVideo,
} from '../services/tiktokSearchService';

function makeTikTokVideo(overrides: Partial<TikTokSearchVideo> = {}): TikTokSearchVideo {
  return {
    id: '7106594312292453675',
    title: 'Colombo sunset ride #srilanka #colombo',
    coverUrl: 'https://p16-sign.tiktokcdn-us.com/cover.jpg',
    playUrl: 'https://v16-webapp.tiktok.com/play.mp4',
    hdPlayUrl: 'https://v16-webapp.tiktok.com/hdplay.mp4',
    durationSec: 18,
    viewsCount: 12000,
    likesCount: 950,
    commentsCount: 40,
    sharesCount: 15,
    musicTitle: 'Colombo Beat · DJ Lanka',
    musicUrl: 'https://sf16-ies-music-va.tiktokcdn.com/music.mp3',
    authorId: 'u_colombo',
    authorUsername: 'colombo_vibes',
    authorDisplayName: 'Colombo Vibes',
    authorAvatarUrl: 'https://p16-sign.tiktokcdn-us.com/avatar.jpg',
    tiktokWebUrl: 'https://www.tiktok.com/@colombo_vibes/video/7106594312292453675',
    ...overrides,
  };
}

test('extractTikTokQueryParts handles multi-word queries, handles, and TikTok URLs', () => {
  const multi = extractTikTokQueryParts('Sinhala viral dance video');
  assert.equal(multi.directUrl, null);
  assert.equal(multi.compactTag, 'sinhalaviraldancevideo');
  assert.ok(multi.challengeCandidates.includes('sinhala'));
  assert.ok(multi.challengeCandidates.includes('viral'));
  assert.ok(multi.challengeCandidates.includes('dance'));
  assert.ok(!multi.challengeCandidates.includes('video'));

  const handleUrl = extractTikTokQueryParts('https://www.tiktok.com/@yohani_music');
  assert.equal(handleUrl.profileHandle, 'yohani_music');
  assert.equal(handleUrl.directUrl, null);

  const videoUrl = extractTikTokQueryParts('https://vt.tiktok.com/ZSNexample123/');
  assert.equal(videoUrl.directUrl, 'https://vt.tiktok.com/ZSNexample123/');
});

test('scoreTikTokVideoMatch ranks exact query and creator matches above unrelated clips', () => {
  const match = makeTikTokVideo({
    id: 'v_match',
    title: 'Street cricket highlights in Colombo',
    authorUsername: 'lanka_cricket',
  });
  const weak = makeTikTokVideo({
    id: 'v_weak',
    title: 'Morning coffee vlog',
    authorUsername: 'daily_vlog',
    musicTitle: 'Chill Coffee',
    viewsCount: 9999999,
  });

  assert.ok(
    scoreTikTokVideoMatch(match, 'colombo cricket') >
      scoreTikTokVideoMatch(weak, 'colombo cricket')
  );
});

test('extractUniqueTikTokSounds deduplicates sounds and builds playable MusicTrack items', () => {
  const tracks = extractUniqueTikTokSounds([
    makeTikTokVideo({ id: '1' }),
    makeTikTokVideo({ id: '2' }), // same sound title & url
    makeTikTokVideo({
      id: '3',
      musicTitle: 'Kandy Drum Rhythm · Heritage',
      musicUrl: 'https://sf16-ies-music-va.tiktokcdn.com/kandy.mp3',
    }),
  ]);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].title, 'Colombo Beat');
  assert.equal(tracks[0].artist, 'DJ Lanka');
  assert.equal(tracks[1].title, 'Kandy Drum Rhythm');
});

test('toExternalVideoPost switches cleanly between proxy stream and direct APK URL', () => {
  const sample = makeTikTokVideo();
  const proxied = toExternalVideoPost(sample, { useProxy: true });
  assert.ok(proxied.videoUrl.startsWith('/api/tiktok/stream?url='));

  const direct = toExternalVideoPost(sample, { useProxy: false });
  assert.equal(direct.videoUrl, sample.hdPlayUrl);
});
