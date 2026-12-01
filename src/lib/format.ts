const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const TIME_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "12 min ago", "yesterday". Clamped to the past so clock drift never shows "in 2 minutes". */
export function timeAgo(isoDate: string): string {
  const seconds = Math.min(0, Math.round((new Date(isoDate).getTime() - Date.now()) / 1000));
  for (const [unit, size] of TIME_UNITS) {
    if (Math.abs(seconds) >= size) {
      const text = relativeTime.format(Math.round(seconds / size), unit);
      return unit === 'minute' ? text.replace('minutes', 'min').replace('minute', 'min') : text;
    }
  }
  return 'just now';
}

export function joinedLabel(isoDate: string): string {
  return `Joined ${new Date(isoDate).toLocaleDateString('en', { month: 'long', year: 'numeric' })}`;
}

export const formatCount = (value: number) => new Intl.NumberFormat('en').format(value);

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export const pluralize = (count: number, one: string, many: string) => (count === 1 ? one : many);
