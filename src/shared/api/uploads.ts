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

interface DbMediaAssetRow {
  id: string;
  object_key: string;
  public_url: string;
  size_bytes: number | string;
  mime_type: string;
  original_name: string | null;
  created_at: string;
}

function buildMediaSummary(items: MediaAsset[]): MediaSummary {
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
  const unused = items.filter(
    (item) => item.products.length === 0 && !item.usedInHero
  );
  return {
    count: items.length,
    totalBytes,
    unusedCount: unused.length,
    unusedBytes: unused.reduce((sum, item) => sum + item.sizeBytes, 0),
  };
}

/**
 * خواندن مستقیم کتابخانه از Supabase (با RLS ادمین).
 * اگر API داخلی سرور به هر دلیلی در دسترس یا همگام با دیتابیس نباشد،
 * این مسیر جایگزین باعث می‌شود تصاویر ثبت‌شده همچنان نمایش داده شوند.
 */
async function fetchMediaAssetsFromSupabase(): Promise<MediaListResult> {
  const [assetsResult, itemsResult, settingsResult, slidesResult] = await Promise.all([
    supabase
      .from('media_assets')
      .select('id,object_key,public_url,size_bytes,mime_type,original_name,created_at')
      .order('created_at', { ascending: false }),
    supabase.from('menu_items').select('name,image_url').not('image_url', 'is', null),
    supabase.from('site_settings').select('hero_image_url').eq('id', 1).maybeSingle(),
    supabase.from('hero_slides').select('image_url'),
  ]);

  if (assetsResult.error) throw assetsResult.error;

  const productNamesByUrl = new Map<string, string[]>();
  if (!itemsResult.error) {
    for (const item of (itemsResult.data ?? []) as Array<{
      name: string;
      image_url: string | null;
    }>) {
      const url = (item.image_url ?? '').trim();
      if (!url) continue;
      const names = productNamesByUrl.get(url) ?? [];
      names.push(item.name);
      productNamesByUrl.set(url, names);
    }
  }

  const heroUrls = new Set<string>();
  if (!settingsResult.error) {
    const heroImage = ((settingsResult.data as { hero_image_url?: string | null } | null)
      ?.hero_image_url ?? '').trim();
    if (heroImage) heroUrls.add(heroImage);
  }
  if (!slidesResult.error) {
    for (const slide of (slidesResult.data ?? []) as Array<{ image_url: string | null }>) {
      const url = (slide.image_url ?? '').trim();
      if (url) heroUrls.add(url);
    }
  }

  const items = ((assetsResult.data ?? []) as unknown as DbMediaAssetRow[]).map((row) => ({
    id: row.id,
    key: row.object_key,
    url: row.public_url,
    sizeBytes: Number(row.size_bytes) || 0,
    mimeType: row.mime_type,
    originalName: row.original_name || '',
    createdAt: row.created_at,
    products: (productNamesByUrl.get(row.public_url.trim()) ?? []).slice().sort(),
    usedInHero: heroUrls.has(row.public_url.trim()),
  }));

  return { items, summary: buildMediaSummary(items) };
}

/** فهرست تصاویر ثبت‌شده در کتابخانه به همراه حجم کل و وضعیت استفاده. */
export async function fetchMediaAssets(): Promise<MediaListResult> {
  let serverError: string | null = null;

  try {
    const response = await fetch('/api/media', {
      headers: await authHeaders(),
    });

    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; items?: MediaAsset[]; summary?: MediaSummary; message?: string }
      | null;

    if (!response.ok || !payload?.ok || !payload.items || !payload.summary) {
      serverError = payload?.message || 'دریافت فهرست رسانه‌ها ناموفق بود.';
    } else if (payload.items.length > 0) {
      return { items: payload.items, summary: payload.summary };
    } else {
      // اگر API خالی برگرداند، مستقیم از دیتابیس بررسی می‌کنیم مبادا داده‌ای جا مانده باشد.
      const direct = await fetchMediaAssetsFromSupabase().catch(() => null);
      if (direct && direct.items.length > 0) return direct;
      return { items: payload.items, summary: payload.summary };
    }
  } catch (error) {
    serverError =
      error instanceof Error ? error.message : 'دریافت فهرست رسانه‌ها ناموفق بود.';
  }

  try {
    return await fetchMediaAssetsFromSupabase();
  } catch (error) {
    throw new Error(
      serverError ||
        (error instanceof Error
          ? error.message
          : 'دریافت فهرست رسانه‌ها ناموفق بود.')
    );
  }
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
