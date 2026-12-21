import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  deleteMediaAsset,
  fetchMediaAssets,
  syncMediaFromBucket,
  type MediaAsset,
  type MediaSummary,
} from '../../shared/api/uploads';

type FilterKey = 'all' | 'used' | 'unused';
type SortKey = 'newest' | 'largest';

const EMPTY_SUMMARY: MediaSummary = {
  count: 0,
  totalBytes: 0,
  unusedCount: 0,
  unusedBytes: 0,
};

const isUsed = (asset: MediaAsset) => asset.products.length > 0 || asset.usedInHero;

function formatBytes(bytes: number, toPersianDigits: (n: number | string) => string) {
  if (!Number.isFinite(bytes) || bytes <= 0) return `${toPersianDigits(0)} بایت`;
  if (bytes < 1024) return `${toPersianDigits(bytes)} بایت`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${toPersianDigits(kb.toFixed(1))} کیلوبایت`;
  const mb = kb / 1024;
  return `${toPersianDigits(mb.toFixed(2))} مگابایت`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/**
 * کتابخانهٔ رسانه: فهرست تصاویر آپلودشده، حجم مصرفی، وضعیت استفاده و حذف
 * فایل‌های بلااستفاده. فقط تصاویری که از این پس آپلود شوند ثبت می‌شوند.
 */
export const MediaLibrary: React.FC = () => {
  const { showToast, toPersianDigits } = useApp();

  const [items, setItems] = useState<MediaAsset[]>([]);
  const [summary, setSummary] = useState<MediaSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMediaAssets();
      setItems(data.items);
      setSummary(data.summary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'دریافت فهرست رسانه‌ها ناموفق بود.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const usedCount = Math.max(summary.count - summary.unusedCount, 0);

  const visibleItems = useMemo(() => {
    const filtered = items.filter((asset) => {
      if (filter === 'used') return isUsed(asset);
      if (filter === 'unused') return !isUsed(asset);
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'largest') return b.sizeBytes - a.sizeBytes;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items, filter, sort]);

  const handleDelete = async (asset: MediaAsset) => {
    if (isUsed(asset)) {
      showToast(
        'در حال استفاده',
        'این تصویر هنوز در محصول یا اسلایدر صفحهٔ اول استفاده می‌شود.'
      );
      return;
    }

    const label =
      asset.originalName || asset.key.split('/').pop() || 'تصویر بدون نام';
    const confirmed = window.confirm(
      `تصویر «${label}» برای همیشه از فضای ذخیره‌سازی حذف شود؟`
    );
    if (!confirmed) return;

    setDeletingId(asset.id);
    try {
      await deleteMediaAsset(asset.id);
      setItems((prev) => prev.filter((item) => item.id !== asset.id));
      setSummary((prev) => ({
        count: Math.max(prev.count - 1, 0),
        totalBytes: Math.max(prev.totalBytes - asset.sizeBytes, 0),
        unusedCount: Math.max(prev.unusedCount - 1, 0),
        unusedBytes: Math.max(prev.unusedBytes - asset.sizeBytes, 0),
      }));
      showToast('حذف شد', 'تصویر از فضای ذخیره‌سازی پاک شد.');
    } catch (err) {
      showToast(
        'خطا در حذف',
        err instanceof Error ? err.message : 'حذف تصویر ناموفق بود.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncMediaFromBucket();
      showToast(
        'همگام‌سازی انجام شد',
        result.added > 0
          ? `${toPersianDigits(result.added)} تصویر جدید از باکت به کتابخانه اضافه شد.`
          : 'فایل جدیدی برای افزودن در باکت پیدا نشد.'
      );
      await load();
    } catch (err) {
      showToast(
        'خطا در همگام‌سازی',
        err instanceof Error ? err.message : 'همگام‌سازی با باکت ناموفق بود.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: 'همه', count: summary.count },
    { key: 'used', label: 'در حال استفاده', count: usedCount },
    { key: 'unused', label: 'بدون استفاده', count: summary.unusedCount },
  ];

  return (
    <div className="flex flex-col w-full gap-6 pb-16 select-none">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-xs border border-[#EADBCE]">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[#002252] text-white shadow-xs">
            <span className="material-symbols-outlined text-2xl text-[#F8BA84]">
              photo_library
            </span>
          </span>
          <div>
            <h1 className="text-2xl font-bold text-[#002252]">کتابخانهٔ رسانه</h1>
            <p className="text-sm text-[#6E6B67]">
              تصاویر آپلودشده، حجم مصرفی، محل استفاده و حذف فایل‌های بلااستفاده
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={loading || syncing}
            className="px-4 py-2.5 rounded-xl bg-[#835428] hover:bg-[#6f4520] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            title="خواندن فایل‌های موجود در باکت و افزودن آن‌ها به کتابخانه"
          >
            <span
              className={`material-symbols-outlined text-lg ${
                syncing ? 'animate-spin' : ''
              }`}
            >
              {syncing ? 'progress_activity' : 'cloud_sync'}
            </span>
            <span>{syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی با باکت'}</span>
          </button>

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || syncing}
            className="px-5 py-2.5 rounded-xl bg-[#002252] hover:bg-[#00377B] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-lg ${
                loading ? 'animate-spin' : ''
              }`}
            >
              {loading ? 'progress_activity' : 'refresh'}
            </span>
            <span>{loading ? 'در حال دریافت...' : 'به‌روزرسانی فهرست'}</span>
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#EADBCE] shadow-xs flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-[#FAF2EC] text-[#835428] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">image</span>
          </span>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-bold text-[#6E6B67]">کل تصاویر</span>
            <span className="text-xl font-bold text-[#002252]">
              {toPersianDigits(summary.count)}{' '}
              <span className="text-xs font-medium text-[#6E6B67]">فایل</span>
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#EADBCE] shadow-xs flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-[#FAF2EC] text-[#835428] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">database</span>
          </span>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-bold text-[#6E6B67]">حجم کل فضای مصرفی</span>
            <span className="text-xl font-bold text-[#002252]">
              {formatBytes(summary.totalBytes, toPersianDigits)}
            </span>
          </div>
        </div>

        <div
          className={`p-4 rounded-2xl border shadow-xs flex items-center gap-3 ${
            summary.unusedCount > 0
              ? 'bg-amber-50 border-amber-200'
              : 'bg-white border-[#EADBCE]'
          }`}
        >
          <span
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              summary.unusedCount > 0
                ? 'bg-amber-100 text-amber-800'
                : 'bg-[#FAF2EC] text-[#835428]'
            }`}
          >
            <span className="material-symbols-outlined text-2xl">
              {summary.unusedCount > 0 ? 'warning' : 'check_circle'}
            </span>
          </span>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-bold text-[#6E6B67]">تصاویر بدون استفاده</span>
            <span
              className={`text-xl font-bold ${
                summary.unusedCount > 0 ? 'text-amber-900' : 'text-[#002252]'
              }`}
            >
              {toPersianDigits(summary.unusedCount)}{' '}
              <span className="text-xs font-medium text-[#6E6B67]">
                ({formatBytes(summary.unusedBytes, toPersianDigits)})
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-[#EADBCE] bg-[#FAF2EC]/70 p-4 text-xs leading-relaxed text-[#6E6B67]">
        <span className="material-symbols-outlined text-lg text-[#BD8655] shrink-0">
          info
        </span>
        <p>
          تصاویری که پیش از فعال‌شدن کتابخانه آپلود شده‌اند با دکمهٔ «همگام‌سازی با
          باکت» به این فهرست اضافه می‌شوند. تصویر در حال استفاده را اول از محصول یا
          بنر مربوطه بردارید، بعد از اینجا حذفش کنید.
        </p>
      </div>

      {/* Filters & sort */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {filterTabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-sm font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#002252] text-white border-[#002252] shadow-sm'
                    : 'bg-white text-[#6E6B67] border-[#EADBCE] hover:bg-[#FAF2EC] hover:text-[#002252]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-xs ${
                    active ? 'bg-white/15 text-[#F8BA84]' : 'bg-[#FAF2EC] text-[#835428]'
                  }`}
                >
                  {toPersianDigits(tab.count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-[#EADBCE] rounded-xl p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSort('newest')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              sort === 'newest'
                ? 'bg-[#FAF2EC] text-[#002252]'
                : 'text-[#6E6B67] hover:text-[#002252]'
            }`}
          >
            جدیدترین
          </button>
          <button
            type="button"
            onClick={() => setSort('largest')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              sort === 'largest'
                ? 'bg-[#FAF2EC] text-[#002252]'
                : 'text-[#6E6B67] hover:text-[#002252]'
            }`}
          >
            سنگین‌ترین
          </button>
        </div>
      </div>

      {/* Content */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="bg-white rounded-2xl border border-[#EADBCE] overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#FAF2EC]" />
              <div className="p-3.5 flex flex-col gap-2">
                <div className="h-4 w-2/3 rounded bg-[#FAF2EC]" />
                <div className="h-3 w-1/3 rounded bg-[#FAF2EC]" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-red-200 p-8 flex flex-col items-center justify-center gap-3 text-center">
          <span className="material-symbols-outlined text-4xl text-red-500">
            error
          </span>
          <p className="text-base font-bold text-[#002252]">دریافت فهرست انجام نشد</p>
          <p className="text-sm text-[#6E6B67] max-w-md leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-1 px-4 py-2 rounded-xl bg-[#002252] hover:bg-[#00377B] text-white text-sm font-bold cursor-pointer"
          >
            تلاش دوباره
          </button>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#EADBCE] p-10 flex flex-col items-center justify-center gap-2 text-center">
          <span className="material-symbols-outlined text-5xl text-[#BD8655]">
            add_photo_alternate
          </span>
          <p className="text-base font-bold text-[#002252]">
            {items.length === 0
              ? 'هنوز تصویری در کتابخانه ثبت نشده است'
              : 'در این فیلتر تصویری وجود ندارد'}
          </p>
          <p className="text-sm text-[#6E6B67] max-w-md leading-relaxed">
            {items.length === 0
              ? 'برای شروع، از صفحهٔ ویرایش محصول یا مدیریت صفحهٔ اول منو یک تصویر آپلود کنید.'
              : 'فیلتر دیگری را انتخاب کنید تا تصاویر دیگر را ببینید.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {visibleItems.map((asset) => {
            const used = isUsed(asset);
            const deleting = deletingId === asset.id;
            const displayName =
              asset.originalName || asset.key.split('/').pop() || 'تصویر';
            const extraProducts = asset.products.length - 2;

            return (
              <article
                key={asset.id}
                className="bg-white rounded-2xl border border-[#EADBCE] shadow-xs overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-[#FAF2EC] overflow-hidden">
                  <img
                    src={asset.url}
                    alt={displayName}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-[#002252]/85 text-white text-[11px] font-bold backdrop-blur-xs">
                    {formatBytes(asset.sizeBytes, toPersianDigits)}
                  </span>
                </div>

                <div className="p-3.5 flex flex-col gap-2 flex-1">
                  <div className="flex flex-col gap-0.5">
                    <p
                      className="text-sm font-bold text-[#002252] truncate"
                      title={asset.originalName || asset.key}
                    >
                      {displayName}
                    </p>
                    <p className="text-[11px] text-[#6E6B67]">
                      {formatDate(asset.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                    {asset.usedInHero && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        اسلایدر صفحهٔ اول
                      </span>
                    )}
                    {asset.products.slice(0, 2).map((name) => (
                      <span
                        key={name}
                        title={name}
                        className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 max-w-full truncate"
                      >
                        {name}
                      </span>
                    ))}
                    {extraProducts > 0 && (
                      <span
                        title={asset.products.join('، ')}
                        className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                      >
                        +{toPersianDigits(extraProducts)}
                      </span>
                    )}
                    {!used && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        بدون استفاده
                      </span>
                    )}
                  </div>

                  <div className="mt-auto pt-2.5 border-t border-[#EADBCE] flex items-center gap-2">
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 py-2 rounded-xl bg-[#FAF2EC] hover:bg-[#EADBCE] text-[#002252] text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">
                        open_in_new
                      </span>
                      <span>مشاهده</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(asset)}
                      disabled={used || deleting}
                      title={
                        used
                          ? 'این تصویر در حال استفاده است و قابل حذف نیست'
                          : 'حذف از فضای ذخیره‌سازی'
                      }
                      className="flex-1 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-base">
                        {deleting ? 'progress_activity' : 'delete'}
                      </span>
                      <span>{deleting ? 'در حال حذف...' : 'حذف'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
