import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { fetchMediaAssets, type MediaAsset } from '../../shared/api/uploads';

interface MediaPickerModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
}

type FilterKey = 'all' | 'used' | 'unused';

const isUsed = (asset: MediaAsset) => asset.products.length > 0 || asset.usedInHero;

function formatSize(bytes: number, toPersianDigits: (n: number | string) => string) {
  if (!Number.isFinite(bytes) || bytes <= 0) return `${toPersianDigits(0)} بایت`;
  if (bytes < 1024) return `${toPersianDigits(bytes)} بایت`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${toPersianDigits(kb.toFixed(1))} کیلوبایت`;
  return `${toPersianDigits((kb / 1024).toFixed(2))} مگابایت`;
}

/**
 * مودال انتخاب تصویر از کتابخانهٔ رسانه.
 * با کلیک روی هر تصویر، آبجکت آن به فرم مقصد تحویل داده می‌شود.
 */
export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  open,
  title = 'انتخاب تصویر از کتابخانه',
  onClose,
  onSelect,
}) => {
  const { toPersianDigits } = useApp();

  const [items, setItems] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMediaAssets();
      setItems(data.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'دریافت فهرست رسانه‌ها ناموفق بود.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return items.filter((asset) => {
      if (filter === 'used' && !isUsed(asset)) return false;
      if (filter === 'unused' && isUsed(asset)) return false;

      if (!normalizedQuery) return true;
      const haystack = [
        asset.originalName,
        asset.key,
        ...asset.products,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [items, query, filter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#002252]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-white rounded-2xl border border-[#EADBCE] shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#EADBCE] bg-[#FAF2EC]/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#002252] text-[#F8BA84] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">photo_library</span>
            </span>
            <div className="flex flex-col min-w-0">
              <h2 className="text-lg font-bold text-[#002252] truncate">{title}</h2>
              <p className="text-xs text-[#6E6B67]">
                برای جای‌گذاری، روی تصویر دلخواه کلیک کنید.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#6E6B67] hover:text-[#002252] hover:bg-[#EADBCE]/60 transition-colors cursor-pointer"
            title="بستن"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Search & filter */}
        <div className="px-5 py-3 border-b border-[#EADBCE] flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6B67] text-lg">
              search
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="جستجو بر اساس نام فایل یا نام محصول..."
              className="w-full pr-10 pl-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-sm text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-[#FAF2EC] border border-[#EADBCE] rounded-xl p-1 self-start md:self-auto">
            {(
              [
                { key: 'all', label: 'همه' },
                { key: 'used', label: 'در حال استفاده' },
                { key: 'unused', label: 'بدون استفاده' },
              ] as { key: FilterKey; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  filter === tab.key
                    ? 'bg-white text-[#002252] shadow-xs'
                    : 'text-[#6E6B67] hover:text-[#002252]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-[#EADBCE] overflow-hidden animate-pulse"
                >
                  <div className="aspect-square bg-[#FAF2EC]" />
                  <div className="p-2.5 flex flex-col gap-1.5">
                    <div className="h-3 w-2/3 rounded bg-[#FAF2EC]" />
                    <div className="h-2.5 w-1/3 rounded bg-[#FAF2EC]" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <span className="material-symbols-outlined text-4xl text-red-500">error</span>
              <p className="text-sm font-bold text-[#002252]">دریافت تصاویر ناموفق بود</p>
              <p className="text-xs text-[#6E6B67] max-w-sm leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="px-4 py-2 rounded-xl bg-[#002252] hover:bg-[#00377B] text-white text-sm font-bold cursor-pointer"
              >
                تلاش دوباره
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <span className="material-symbols-outlined text-5xl text-[#BD8655]">
                image_not_supported
              </span>
              <p className="text-sm font-bold text-[#002252]">
                {items.length === 0
                  ? 'هنوز تصویری در کتابخانه نیست'
                  : 'تصویری با این مشخصات پیدا نشد'}
              </p>
              <p className="text-xs text-[#6E6B67] max-w-sm leading-relaxed">
                {items.length === 0
                  ? 'یک تصویر جدید آپلود کنید یا از صفحهٔ کتابخانه رسانه باکت را همگام‌سازی کنید.'
                  : 'عبارت جستجو یا فیلتر را تغییر دهید.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {visibleItems.map((asset) => {
                const used = isUsed(asset);
                const displayName =
                  asset.originalName || asset.key.split('/').pop() || 'تصویر';

                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => {
                      onSelect(asset);
                      onClose();
                    }}
                    className="group text-right rounded-xl border border-[#EADBCE] bg-white overflow-hidden hover:border-[#002252] hover:shadow-md transition-all cursor-pointer flex flex-col"
                    title={`انتخاب ${displayName}`}
                  >
                    <div className="relative aspect-square bg-[#FAF2EC] overflow-hidden">
                      <img
                        src={asset.url}
                        alt={displayName}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#002252]/85 text-white text-[10px] font-bold">
                        {formatSize(asset.sizeBytes, toPersianDigits)}
                      </span>
                      {!used && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          بدون استفاده
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 flex flex-col gap-1">
                      <span className="text-xs font-bold text-[#002252] truncate">
                        {displayName}
                      </span>
                      {used && (
                        <span className="text-[10px] text-emerald-700 font-bold truncate">
                          {asset.usedInHero
                            ? 'در اسلایدر صفحهٔ اول'
                            : asset.products.length > 0
                            ? `در ${toPersianDigits(asset.products.length)} محصول`
                            : ''}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#EADBCE] bg-[#FAF2EC]/50 flex items-center justify-between gap-3">
          <span className="text-xs text-[#6E6B67]">
            {loading
              ? 'در حال دریافت...'
              : `${toPersianDigits(visibleItems.length)} تصویر موجود است`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-[#EADBCE] hover:bg-[#EADBCE]/50 text-[#002252] text-sm font-bold cursor-pointer"
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
};
