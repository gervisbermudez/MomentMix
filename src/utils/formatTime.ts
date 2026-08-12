/**
 * Utilities for formatting seconds and time durations in MomentMix
 */

/**
 * Formats seconds into a human-readable string with hours, minutes, and seconds.
 * Examples:
 * - 45 -> "45s"
 * - 60 -> "1m"
 * - 1086 -> "18m 6s"
 * - 3600 -> "1h"
 * - 3665 -> "1h 1m 5s"
 */
export function formatHumanDuration(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds <= 0) return '0s';

  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  if (h > 0) {
    const parts = [`${h}h`];
    if (m > 0) parts.push(`${m}m`);
    if (sec > 0) parts.push(`${sec}s`);
    return parts.join(' ');
  }

  if (m > 0) {
    return sec > 0 ? `${m}m ${sec}s` : `${m}m`;
  }

  return `${sec}s`;
}

/**
 * Formats seconds into "M:SS" or "H:MM:SS".
 * Examples:
 * - 0 -> "0:00"
 * - 65 -> "1:05"
 * - 1086 -> "18:06"
 * - 3665 -> "1:01:05"
 */
export function formatTimeMMSS(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds <= 0) return '0:00';

  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  return `${m}:${String(sec).padStart(2, '0')}`;
}

/**
 * Formats seconds into "HH:MM:SS".
 */
export function formatTimeHHMMSS(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds <= 0) return '00:00:00';

  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
