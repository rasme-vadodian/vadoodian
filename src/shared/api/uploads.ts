/**
 * آپلود تصویر صفحهٔ اول منو به API داخلی.
 *
 * فایل به صورت خام (raw) فرستاده می‌شود تا سرور بدون وابستگی اضافه آن را
 * مستقیم به آبجکت‌استورج هم‌روش منتقل کند.
 */
export async function uploadSiteImage(file: File): Promise<string> {
  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': file.type,
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  });

  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; url?: string; message?: string }
    | null;

  if (!response.ok || !payload?.ok || !payload.url) {
    throw new Error(payload?.message || 'آپلود تصویر ناموفق بود.');
  }

  return payload.url;
}
