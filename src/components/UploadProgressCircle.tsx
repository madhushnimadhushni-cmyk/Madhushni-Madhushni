import { AlertCircle, Check, RotateCw, X } from 'lucide-react';
import { LanguageCode } from '../types';
import {
  BackgroundUploadJob,
  clampUploadProgress,
  computeCircularRingDash,
  formatUploadStatusLabel,
} from '../utils/uploadQueueHelpers';

interface UploadProgressCircleProps {
  job: BackgroundUploadJob;
  language: LanguageCode;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function UploadProgressCircle({
  job,
  language,
  onRetry,
  onDismiss,
}: UploadProgressCircleProps) {
  const pct = clampUploadProgress(job.progress);
  const size = 50;
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const { circumference, dashOffset } = computeCircularRingDash(pct, radius);

  const isCompleted = job.status === 'completed';
  const isError = job.status === 'error';
  const statusLabel = formatUploadStatusLabel(pct, job.status, language);

  const ringColor = isError ? '#EF4444' : isCompleted ? '#10B981' : '#FE2C55';

  return (
    <div
      data-testid="home-upload-progress"
      role="status"
      aria-live="polite"
      aria-label={statusLabel}
      className="pointer-events-auto flex items-center gap-2 shrink-0"
    >
      <div className="relative w-[50px] h-[50px] rounded-full bg-[#141418] shadow-[0_4px_18px_rgba(0,0,0,0.65)] flex items-center justify-center">
        {/* Circular Preview Thumbnail */}
        <div className="w-[41px] h-[41px] rounded-full overflow-hidden bg-zinc-900 relative flex items-center justify-center">
          {job.previewUrl ? (
            job.isImage || !job.previewUrl.startsWith('blob:') ? (
              <img
                src={job.previewUrl}
                alt="Uploading preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-80"
              />
            ) : (
              <video
                src={job.previewUrl}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover opacity-80"
              />
            )
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#FE2C55]/40 to-[#20D5EC]/30" />
          )}

          {/* Center Status Overlay */}
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
            {isError ? (
              <AlertCircle className="w-4 h-4 text-red-400" />
            ) : isCompleted ? (
              <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
            ) : (
              <span className="text-[10px] font-extrabold text-white tabular-nums leading-none">
                {pct}%
              </span>
            )}
          </div>
        </div>

        {/* Circular SVG Progress Ring */}
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="absolute inset-0 -rotate-90 pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset,stroke] duration-200 ease-out"
          />
        </svg>
      </div>

      {/* Retry/Dismiss Controls only on Error; Compact micro-caption under circle while uploading */}
      {isError ? (
        <div className="flex items-center gap-1 bg-black/80 backdrop-blur-md border border-red-500/40 rounded-full px-2 py-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              aria-label="Retry upload"
              className="text-[10px] font-bold text-white hover:text-[#20D5EC] flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>{language === 'si' ? 'නැවත' : 'Retry'}</span>
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss failed upload"
              className="w-4 h-4 rounded-full flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
