import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MenuItem } from '../../types';

/**
 * پیش‌نمایش عمومی منو (بدون نیاز به QR میز و بدون امکان ثبت سفارش).
 * از همان داده‌های منوی مشتری استفاده می‌کند و از صفحهٔ ورود هم قابل دسترسی است.
 */
export const MenuPreview: React.FC = () => {
  const {
    products,
    categories,
    siteSettings,
    navigate,
    toPersianDigits,
    formatPrice,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const activeCategories = useMemo(
    () => categories.filter((cat) => cat.isActive),
    [categories]
  );

  const availableProducts = useMemo(
    () => products.filter((p) => p.isAvailable),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableProducts.filter((item) => {
      const matchesCategory =
        activeCategory === 'all' || item.category === activeCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.ingredients.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [availableProducts, activeCategory, searchQuery]);

  const groupedProducts = useMemo(() => {
    if (activeCategory !== 'all') {
      return [
        {
          category: activeCategories.find((cat) => cat.id === activeCategory),
          items: filteredProducts,
        },
      ].filter((group) => group.category);
    }
    return activeCategories
      .map((category) => ({
        category,
        items: filteredProducts.filter((item) => item.category === category.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [activeCategories, activeCategory, filteredProducts]);

  return (
    <div className="w-full max-w-2xl mx-auto min-h-screen bg-[#FFF8F4] text-[#1E1B18] pb-16 relative select-none">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#FFF8F4]/95 backdrop-blur-md border-b border-[#BD8655]/25 shadow-xs">
        <div className="px-4 h-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full overflow-hidden border border-[#BD8655]/40 bg-[#002252] shadow-sm shrink-0">
              <img
                src="/brand/vadoodian-logo.png"
                alt="لوگوی کافه و موزه ودودیان"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-[#002252] leading-tight truncate">
                کافه و موزه ودودیان
              </h1>
              <span className="text-xs text-[#835428] font-bold mt-0.5">
                منوی کافه و موزه
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#EADBCE] text-[#002252] text-sm font-bold hover:bg-[#FAF2EC] transition-colors cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-lg">arrow_forward</span>
            <span>بازگشت</span>
          </button>
        </div>
      </header>

      <main className="px-4 pt-4 flex flex-col gap-5">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl bg-[#002252] text-white shadow-md min-h-[160px] flex flex-col justify-end p-4 border border-[#BD8655]/40">
          {siteSettings.heroImage && (
            <img
              src={siteSettings.heroImage}
              alt={siteSettings.heroTitle}
              className="absolute inset-0 w-full h-full object-cover opacity-60"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#002252] via-[#002252]/60 to-transparent"></div>
          <div className="relative z-10 flex flex-col gap-1">
            <h2 className="text-2xl font-bold text-white drop-shadow-sm">
              {siteSettings.heroTitle}
            </h2>
            <p className="text-sm text-[#FFDCC1] drop-shadow-xs">
              {siteSettings.heroSubtitle}
            </p>
          </div>
        </section>

        {/* Search */}
        <section className="relative">
          <span className="material-symbols-outlined absolute right-3.5 top-1/2 -translate-y-1/2 text-[#BD8655] pointer-events-none text-2xl">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجوی نام نوشیدنی، خوراک، شربت یا شیرینی..."
            className="w-full bg-[#FAF2EC] text-[#1E1B18] placeholder-[#6E6B67] text-base pr-11 pl-4 py-3 rounded-2xl border border-[#BD8655]/30 focus:border-[#002252] focus:bg-white focus:outline-none transition-all shadow-inner"
          />
        </section>

        {/* Category pills */}
        <section>
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[#002252] text-xl">menu_book</span>
              <h3 className="text-xl font-bold text-[#002252]">دسته‌بندی‌ها</h3>
            </div>
            <span className="text-xs text-[#835428] font-bold">
              {toPersianDigits(availableProducts.length)} قلم موجود
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-3.5 py-2 rounded-xl text-sm font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeCategory === 'all'
                  ? 'bg-[#002252] text-white border-[#002252] shadow-sm'
                  : 'bg-[#FAF2EC] text-[#002252] border-[#BD8655]/30 hover:border-[#002252]'
              }`}
            >
              <span className="material-symbols-outlined text-lg">apps</span>
              <span>همه</span>
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3.5 py-2 rounded-xl text-sm font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeCategory === cat.id
                    ? 'bg-[#002252] text-white border-[#002252] shadow-sm'
                    : 'bg-[#FAF2EC] text-[#002252] border-[#BD8655]/30 hover:border-[#002252]'
                }`}
              >
                <span className="material-symbols-outlined text-lg">{cat.icon}</span>
                <span>{cat.name}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Catalog */}
        {groupedProducts.length === 0 ? (
          <section className="bg-white border border-[#EADBCE] rounded-2xl p-6 text-center flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-4xl text-[#BD8655]">search_off</span>
            <p className="text-sm text-[#6E6B67]">
              قلمی با این مشخصات در منو موجود نیست.
            </p>
          </section>
        ) : (
          groupedProducts.map(({ category, items }) => (
            <section key={category!.id} className="flex flex-col gap-3">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#BD8655]/30">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#002252]"></span>
                  <h3 className="text-2xl font-bold text-[#002252]">{category!.name}</h3>
                </div>
                <span className="text-xs text-[#6E6B67]">
                  {toPersianDigits(items.length)} مورد
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {items.map((item) => (
                  <article
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className="bg-white rounded-2xl p-3 border border-[#BD8655]/25 shadow-xs flex items-center gap-3.5 hover:border-[#002252] transition-all cursor-pointer active:scale-98"
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-24 h-24 rounded-xl object-cover shrink-0 border border-[#BD8655]/20 bg-[#FAF2EC]"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-xl shrink-0 border border-[#BD8655]/20 bg-[#FAF2EC] flex items-center justify-center text-[#BD8655]">
                        <span className="material-symbols-outlined text-3xl">local_cafe</span>
                      </div>
                    )}
                    <div className="flex flex-col flex-1 justify-between h-full py-0.5 min-w-0">
                      <div>
                        <h4 className="text-lg font-bold text-[#002252] leading-snug truncate">
                          {item.name}
                        </h4>
                        <p className="text-sm text-[#6E6B67] line-clamp-2 mt-0.5">
                          {item.ingredients}
                        </p>
                      </div>
                      <div className="flex items-baseline gap-1 mt-2 text-[#002252]">
                        <span className="text-lg font-bold font-mono whitespace-nowrap">
                          {formatPrice(item.price)}
                        </span>
                        <span className="text-xs text-[#835428] font-bold">تومان</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))
        )}

        {/* Notice */}
        <section className="bg-[#FAF2EC] border-2 border-[#002252]/20 rounded-2xl p-4 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#835428] text-white flex items-center justify-center shrink-0 shadow-xs">
            <span className="material-symbols-outlined text-2xl">qr_code_scanner</span>
          </div>
          <div className="flex flex-col">
            <h4 className="text-base font-bold text-[#002252]">ثبت سفارش فقط سر میز</h4>
            <p className="text-xs text-[#6E6B67] leading-relaxed mt-0.5">
              این صفحه فقط برای مشاهدهٔ منو است. برای سفارش، لطفاً QR روی میز خود را با
              دوربین گوشی اسکن کنید یا مهماندار را خبر کنید.
            </p>
          </div>
        </section>

        <footer className="p-4 rounded-2xl border border-[#BD8655]/30 bg-[#FAF2EC] text-center flex flex-col items-center gap-1.5">
          <span className="text-sm text-[#835428] font-bold">
            «عمارت و کافه موزه تاریخی ودودیان»
          </span>
        </footer>
      </main>

      {/* Item detail modal (read-only) */}
      {selectedItem && (
        <div
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFF8F4] w-full max-w-md max-h-[85vh] overflow-y-auto rounded-3xl border-2 border-[#BD8655] shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
          >
            <div className="relative h-52 bg-[#FAF2EC] shrink-0">
              {selectedItem.image ? (
                <img
                  src={selectedItem.image}
                  alt={selectedItem.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#BD8655]">
                  <span className="material-symbols-outlined text-6xl">local_cafe</span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#002252]/90 via-transparent to-transparent"></div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="بستن"
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/40 backdrop-blur-md text-white border border-white/20 flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
              <h3 className="absolute bottom-4 right-4 left-4 text-2xl font-bold text-white">
                {selectedItem.name}
              </h3>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-5 bg-[#BD8655] rounded-full"></span>
                  <h4 className="text-lg font-bold text-[#002252]">محتویات و ترکیبات</h4>
                </div>
                <p className="text-[#6E6B67] text-base leading-relaxed">
                  {selectedItem.ingredients}
                </p>
              </div>

              {selectedItem.story && (
                <div className="bg-white rounded-2xl p-4 border border-[#EADBCE] flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[#835428] font-bold">
                    <span className="material-symbols-outlined text-xl">history_edu</span>
                    <span>روایت تاریخی محصول</span>
                  </div>
                  <p className="text-[#1E1B18] text-sm leading-relaxed">
                    «{selectedItem.story}»
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#EADBCE]">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold text-[#002252] font-mono">
                    {formatPrice(selectedItem.price)}
                  </span>
                  <span className="text-sm text-[#835428] font-bold">تومان</span>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-[#FAF2EC] text-[#002252] border border-[#EADBCE] font-bold">
                  کد: {selectedItem.code}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="w-full py-3 rounded-xl bg-[#002252] text-white font-bold hover:bg-[#00377B] transition-colors cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
