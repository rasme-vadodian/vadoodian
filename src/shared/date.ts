export const TEHRAN_TIME_ZONE = 'Asia/Tehran';

/** کلید تاریخ محلی تهران به شکل YYYY-MM-DD */
export function tehranDateKey(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TEHRAN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** کلید ماه محلی تهران به شکل YYYY-MM */
export function tehranMonthKey(input: string | number | Date): string {
  return tehranDateKey(input).slice(0, 7);
}

export interface RecentDay {
  key: string;
  label: string;
  offset: number;
}

/** روزهای اخیر (امروز و n-1 روز قبل) برای فیلتر تاریخ */
export function buildRecentDays(count = 5): RecentDay[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(now - offset * 24 * 60 * 60 * 1000);
    const key = tehranDateKey(date);
    let label = 'امروز';
    if (offset === 1) {
      label = 'دیروز';
    } else if (offset > 0) {
      label = new Intl.DateTimeFormat('fa-IR', {
        timeZone: TEHRAN_TIME_ZONE,
        weekday: 'short',
        day: 'numeric',
        month: 'long',
      }).format(date);
    }
    return { key, label, offset };
  });
}

/** برچسب فارسی یک روز مشخص (YYYY-MM-DD) */
export function persianDayLabel(key: string): string {
  if (!key) return '';
  const date = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return key;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      timeZone: TEHRAN_TIME_ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return key;
  }
}
