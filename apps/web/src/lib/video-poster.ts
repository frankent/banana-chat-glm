/**
 * FR-WEB-DND — best-effort video poster + duration read from the file's own
 * metadata. Any failure (codec, zero seek, timeout) resolves null and the
 * card falls back to the type icon; a preview problem must never fail the
 * upload. The blob URL is revoked before resolving — the data URL survives.
 */
export interface VideoPreview {
  poster: string | null;
  durationSeconds: number | null;
}

export function videoPreview(file: File, timeoutMs = 3000): Promise<VideoPreview> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    video.src = url;
    let settled = false;

    const finish = (result: VideoPreview) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ poster: null, durationSeconds: null }), timeoutMs);

    video.onloadeddata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      const seekTo = Math.min(0.1, duration ?? 0.1);
      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 160;
          canvas.height = video.videoHeight || 90;
          const context = canvas.getContext('2d');
          if (context === null) return finish({ poster: null, durationSeconds: duration });
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          finish({ poster: canvas.toDataURL('image/jpeg', 0.6), durationSeconds: duration });
        } catch {
          finish({ poster: null, durationSeconds: duration });
        }
      };
      try {
        video.currentTime = seekTo;
      } catch {
        finish({ poster: null, durationSeconds: duration });
      }
    };
    video.onerror = () => finish({ poster: null, durationSeconds: null });
  });
}

/** '12' → '0:12', '75' → '1:15' — the format a video player shows. */
export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}
