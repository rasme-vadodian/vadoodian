/** تبدیل شمارهٔ نمایشی فارسی/عربی به لینک تماس قابل استفاده در tel:. */
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toTelHref(phone: string): string {
  const normalized = phone
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[^\d+]/g, '');

  return normalized ? `tel:${normalized}` : '';
}

/** فقط ارقام را نگه می‌دارد؛ برای اعتبارسنجی شماره. */
export function digitsOnly(value: string): string {
  return toTelHref(value).replace(/^tel:/, '').replace(/\+/g, '');
}
