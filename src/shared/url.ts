const EXTERNAL_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

/** فقط لینک‌های امن http/https را برمی‌گرداند؛ در غیر این صورت رشتهٔ خالی. */
export function toExternalHref(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return EXTERNAL_URL_PATTERN.test(trimmed) ? trimmed : '';
}

/**
 * ورودی ادمین را به لینک کامل تبدیل می‌کند:
 * «@vadoodian» یا «instagram.com/vadoodian» هم پذیرفته می‌شوند.
 */
export function normalizeInstagramUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('@')) {
    const username = trimmed.replace(/^@+/, '').trim();
    return username ? `https://instagram.com/${username}` : '';
  }

  if (/^(www\.)?instagram\.com\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return trimmed;
}
