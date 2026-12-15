import { supabase } from './supabase';

/**
 * لایهٔ ارتباط با API داخلی آپلود و کتابخانهٔ رسانه.
 *
 * همهٔ درخواست‌ها باید توکن نشست ادمین (Supabase) را در هدر Authorization
 * بفرستند؛ سرور علاوه بر اعتبار توکن، نقش ادمین فعال را هم بررسی می‌کند.
 */

export interface MediaAsset {
  id: string;
  key: string;
  url: string;
  sizeBytes: number;
  mimeType: string;
  originalName: string;
  createdAt: string;
  products: string[];
  usedInHero: boolean;
}

export interface MediaSummary {
  count: number;
  totalBytes: number;
  unusedCount: number;
  unusedBytes: number;
}

export interface MediaListResult {
  items: MediaAsset[];
  summary: MediaSummary;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readMessage(response: Response, fallback: string): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | { message?: string }
    | null;
  return payload?.message || fallback;
}

/**
 * آپلود تصویر به API داخلی (خام/raw) و ثبت آن در کتابخانهٔ رسانه.
 * @returns آدرس عمومی تصویر آپلودشده
 */
export async function uploadSiteImage(file: File): Promise<string> {
  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': file.type,
      'X-File-Name': encodeURIComponent(file.name),
      ...(await authHeaders()),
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

/** فهرست تصاویر ثبت‌شده در کتابخانه به همراه حجم کل و وضعیت استفاده. */
export async function fetchMediaAssets(): Promise<MediaListResult> {
  const response = await fetch('/api/media', {
    headers: await authHeaders(),
  });

  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; items?: MediaAsset[]; summary?: MediaSummary; message?: string }
    | null;

  if (!response.ok || !payload?.ok || !payload.items || !payload.summary) {
    throw new Error(payload?.message || 'دریافت فهرست رسانه‌ها ناموفق بود.');
  }

  return { items: payload.items, summary: payload.summary };
}

export interface SyncResult {
  scanned: number;
  added: number;
  skipped: number;
}

/** فایل‌های قدیمی موجود در باکت (پیشوند site/) را به کتابخانه وارد می‌کند. */
export async function syncMediaFromBucket(): Promise<SyncResult> {
  const response = await fetch('/api/media/sync', {
    method: 'POST',
    headers: await authHeaders(),
  });

  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; scanned?: number; added?: number; skipped?: number; message?: string }
    | null;

  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.message || 'همگام‌سازی با باکت ناموفق بود.');
  }

  return {
    scanned: payload.scanned ?? 0,
    added: payload.added ?? 0,
    skipped: payload.skipped ?? 0,
  };
}

/** حذف فایل بلااستفاده از S3 و کتابخانه. */
export async function deleteMediaAsset(id: string): Promise<void> {
  const response = await fetch(`/api/media/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });

  if (!response.ok) {
    throw new Error(
      await readMessage(response, 'حذف تصویر ناموفق بود.')
    );
  }
}
