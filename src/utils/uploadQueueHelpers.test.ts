import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampUploadProgress,
  computeCircularRingDash,
  formatUploadStatusLabel,
  shouldAutoShowCompletedVideo,
} from './uploadQueueHelpers';

test('clampUploadProgress bounds values cleanly between 0 and 100', () => {
  assert.equal(clampUploadProgress(-15), 0);
  assert.equal(clampUploadProgress(42.6), 43);
  assert.equal(clampUploadProgress(150), 100);
  assert.equal(clampUploadProgress(Number.NaN), 0);
});

test('computeCircularRingDash computes SVG circumference and offset accurately', () => {
  const zero = computeCircularRingDash(0, 20);
  const half = computeCircularRingDash(50, 20);
  const full = computeCircularRingDash(100, 20);

  assert.ok(Math.abs(zero.circumference - 125.66) < 0.05);
  assert.equal(zero.dashOffset, zero.circumference);
  assert.ok(Math.abs(half.dashOffset - half.circumference / 2) < 0.1);
  assert.equal(full.dashOffset, 0);
});

test('shouldAutoShowCompletedVideo returns true only when completed at 100%', () => {
  assert.equal(
    shouldAutoShowCompletedVideo({
      id: 'job_1',
      status: 'uploading',
      progress: 100,
      previewUrl: null,
      isImage: false,
      caption: 'test',
    }),
    false
  );
  assert.equal(
    shouldAutoShowCompletedVideo({
      id: 'job_2',
      status: 'completed',
      progress: 100,
      previewUrl: null,
      isImage: false,
      caption: 'test',
    }),
    true
  );
  assert.equal(shouldAutoShowCompletedVideo(null), false);
});

test('formatUploadStatusLabel formats English and Sinhala progress labels', () => {
  assert.equal(formatUploadStatusLabel(64, 'uploading', 'en'), 'Posting 64%');
  assert.equal(formatUploadStatusLabel(64, 'uploading', 'si'), 'පළ වෙමින් 64%');
  assert.equal(formatUploadStatusLabel(100, 'completed', 'en'), 'Posted');
  assert.equal(formatUploadStatusLabel(100, 'completed', 'si'), 'පළ විය');
  assert.equal(formatUploadStatusLabel(20, 'error', 'en'), 'Failed');
  assert.equal(formatUploadStatusLabel(20, 'error', 'si'), 'අසාර්ථකයි');
});
