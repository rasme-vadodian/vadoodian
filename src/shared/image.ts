/**
 * تصویر پیش‌فرض محصولات.
 *
 * محصولاتی که هنوز عکس ندارند به‌جای تصویر شکسته، یک جای‌نگهدار (فنجان قهوه)
 * نمایش می‌دهند. به‌محض ثبت آدرس تصویر، همان تصویر واقعی استفاده می‌شود.
 */
const PLACEHOLDER_SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'>
  <rect width='200' height='200' fill='#FAF2EC'/>
  <g fill='none' stroke='#BD8655' stroke-width='6' stroke-linecap='round' stroke-linejoin='round'>
    <path d='M55 82h70v33a30 30 0 0 1-30 30H85a30 30 0 0 1-30-30z'/>
    <path d='M125 90h10a15 15 0 0 1 0 30h-10'/>
    <path d='M72 62c0-6 6-6 6-12M92 62c0-6 6-6 6-12M112 62c0-6 6-6 6-12'/>
    <path d='M60 160h68'/>
  </g>
</svg>`;

export const PRODUCT_IMAGE_PLACEHOLDER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  PLACEHOLDER_SVG
)}`;

/** آدرس تصویر محصول؛ در صورت خالی بودن، جای‌نگهدار برمی‌گردد. */
export function productImageUrl(image?: string | null): string {
  const trimmed = (image ?? '').trim();
  return trimmed || PRODUCT_IMAGE_PLACEHOLDER;
}
