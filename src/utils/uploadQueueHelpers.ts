import { LanguageCode } from '../types';

export type BackgroundUploadStatus = 'uploading' | 'completed' | 'error';

export interface BackgroundUploadJob {
  id: string;
  status: BackgroundUploadStatus;
  progress: number;
  previewUrl: string | null;
  isImage: boolean;
  caption: string;
  errorMessage?: string;
}

export function clampUploadProgress(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function computeCircularRingDash(
  progress: number,
  radius: number
): { circumference: number; dashOffset: number } {
  const safeRadius = Math.max(1, radius);
  const clamped = clampUploadProgress(progress);
  const circumference = 2 * Math.PI * safeRadius;
  const dashOffset = circumference * (1 - clamped / 100);
  return {
    circumference: Number(circumference.toFixed(2)),
    dashOffset: Number(dashOffset.toFixed(2)),
  };
}

export function shouldAutoShowCompletedVideo(job: BackgroundUploadJob | null): boolean {
  return Boolean(job && job.status === 'completed' && clampUploadProgress(job.progress) >= 100);
}

export function formatUploadStatusLabel(
  progress: number,
  status: BackgroundUploadStatus,
  language: LanguageCode
): string {
  const pct = clampUploadProgress(progress);
  if (status === 'error') {
    return language === 'si' ? 'අසාර්ථකයි' : 'Failed';
  }
  if (status === 'completed') {
    return language === 'si' ? 'පළ විය' : 'Posted';
  }
  return language === 'si' ? `පළ වෙමින් ${pct}%` : `Posting ${pct}%`;
}
