import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MenuItem } from '../../types';
import { toTelHref } from '../../shared/phone';
import { productImageUrl } from '../../shared/image';
import { resolveHeroSlides } from '../../data/siteSettings';
import { HeroCarousel } from '../common/HeroCarousel';

export const CustomerMenu: React.FC = () => {
  const {
    products,
    categories,
    siteSettings,
    customerSession,
    customerCall,
    setSelectedProductId,
    setCustomerView,
    callWaiter,
    callWaiterModalOpen,
    setCallWaiterModalOpen,
    toPersianDigits,
    formatPrice
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [stickyCategories, setStickyCategories] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(56);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const categoriesRef = useRef<HTMLElement>(null);

  // Specialties
  const specialties = products.filter((p) => p.isFeatured && p.isAvailable);

  const activeCategories = categories.filter((cat) => cat.isActive);

  // Track header height so the sticky category bar sits right beneath it (even when search opens).
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // Activate the sticky category bar once the category grid scrolls out under the header.
  useEffect(() => {
    const onScroll = () => {
      const el = categoriesRef.current;
      if (!el) return;
      const headerBottom = headerRef.current?.offsetHeight ?? 0;
      setStickyCategories(el.getBoundingClientRect().bottom <= headerBottom + 4);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const scrollToCategorySection = (categoryId: string) => {
    const el = document.getElementById(`cat-${categoryId}`);
    if (!el) return;
    const offset = (headerRef.current?.offsetHeight ?? 0) + 56 + 8;
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY - offset,
      behavior: 'smooth',
    });
  };

  const matchesSearch = (item: MenuItem) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.ingredients.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q)
    );
  };

  const handleCallWaiter = () => {
    if (customerCall) {
      setCallWaiterModalOpen(true);
      return;
    }
    callWaiter(customerSession?.tableNumber ?? 0, customerSession?.tableName);
  };

  const handleOpenItem = (id: string) => {
    setSelectedProductId(id);
    setCustomerView('customer_item_detail');
  };

  const serviceTelHref = toTelHref(siteSettings.servicePhone);

  const renderProductItem = (item: MenuItem) => {
    return (
      <article
        key={item.id}
        onClick={() => handleOpenItem(item.id)}
        className="menu-item bg-white rounded-2xl p-3 border border-[#BD8655]/25 shadow-xs flex items-center gap-3.5 hover:border-[#002252] transition-all cursor-pointer active:scale-98"
      >
        <img
          src={productImageUrl(item.image)}
          alt={item.name}
          className={`w-24 h-24 rounded-xl object-cover shrink-0 border border-[#BD8655]/20 ${
            !item.isAvailable ? 'grayscale opacity-60' : ''
          }`}
        />
        <div className="flex flex-col flex-1 justify-between h-full py-0.5 min-w-0">
          <div>
            <div className="flex items-center justify-between">
              <h4 className="text-xl font-bold text-[#002252] leading-snug truncate">
                {item.name}
              </h4>
              {!item.isAvailable && (
                <span className="text-[10px] px-2 py-0.5 bg-red-100 text-red-800 rounded font-bold">
                  ناموجود
                </span>
              )}
            </div>
            <p className="text-sm text-[#6E6B67] line-clamp-2 mt-0.5">
              {item.ingredients}
            </p>
          </div>
          <div className="flex items-baseline justify-between mt-2 text-[#002252]">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-bold font-mono">{formatPrice(item.price)}</span>
              <span className="text-xs text-[#835428] font-bold">تومان</span>
            </div>
            <span className="text-xs text-[#6E6B67] font-bold hover:text-[#002252] flex items-center">
              <span>جزئیات</span>
              <span className="material-symbols-outlined text-sm">chevron_left</span>
            </span>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="w-full max-w-md mx-auto min-h-screen bg-[#FFF8F4] text-[#1E1B18] pb-32 relative select-none">
      {/* 1. Header (Image 24) */}
      <header ref={headerRef} className="sticky top-0 z-40 bg-[#FFF8F4]/90 backdrop-blur-md border-b border-[#BD8655]/25 shadow-xs">
        <div className="px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0 w-9 h-9 rounded-full overflow-hidden border border-[#BD8655]/40 shadow-xs bg-white p-0.5">
              <img
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuDshXBocqdr-7Ym3kj9eC062gWD9l_KjpdF5wZUv6JeF7mccfU2DP53JjCwZy-ZhAAyhG0VZSwqC61oKS_TMXu0veDZlp1LqRvpHCht_9Y7iBIXUS5xxeogbqMQ5IvnjcZJXHzh3HIZAs0nsBxoCtGQwaEPX2nUlgtO48y92AlUNWsolhCW0p09S5xKIDi5wAfIPdxTn6aIByX0AivcVGMCqicFSDdttN7RnhPbpGfeaamurmxyUS8refHfPLXIlpENKiA"
                alt="لوگوی کافه ودودیان"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <h1 className="text-lg font-bold text-[#002252] leading-tight whitespace-nowrap truncate">کافه ودودیان</h1>
              <span className="text-[11px] text-[#835428] font-bold leading-tight truncate">
                {customerSession ? customerSession.tableName : 'میز مهمان'}
              </span>
            </div>
          </div>

          {/* Search Open Button */}
          <button
            type="button"
            onClick={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setSearchQuery('');
              } else {
                setSearchOpen(true);
                requestAnimationFrame(() => searchInputRef.current?.focus());
              }
            }}
            className="w-9 h-9 rounded-xl bg-[#FAF2EC] border border-[#BD8655]/30 text-[#BD8655] flex items-center justify-center shrink-0 hover:border-[#002252] hover:text-[#002252] transition-colors cursor-pointer"
            title="جستجو در منو"
            aria-label="باز کردن جستجو"
            aria-expanded={searchOpen}
          >
            <span className="material-symbols-outlined text-xl">search</span>
          </button>
        </div>

        {/* Expandable Search Bar */}
        {searchOpen && (
          <div className="px-4 pb-3">
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute right-3.5 text-[#BD8655] pointer-events-none text-2xl">
                search
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی نام نوشیدنی، خوراک، شربت یا شیرینی..."
                className="w-full bg-[#FAF2EC] text-[#1E1B18] placeholder-[#6E6B67] text-base pr-11 pl-10 py-3 rounded-2xl border border-[#BD8655]/30 focus:border-[#002252] focus:bg-white focus:outline-none transition-all shadow-inner"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                }}
                className="absolute left-3 w-7 h-7 rounded-full bg-[#EADBCE] text-[#002252] flex items-center justify-center cursor-pointer"
                title="بستن جستجو"
                aria-label="بستن جستجو"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Sticky Animated Category Bar (appears once the category grid scrolls away) */}
      <div
        className="fixed left-1/2 -translate-x-1/2 w-full max-w-md z-30 px-4 pt-2 pointer-events-none"
        style={{ top: headerHeight }}
      >
        <div
          aria-hidden={!stickyCategories}
          className={`origin-top transition-all duration-300 ease-out ${
            stickyCategories
              ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
              : 'opacity-0 -translate-y-4 scale-95 pointer-events-none'
          }`}
        >
          <nav
            aria-label="دسته‌بندی‌های منو"
            className="bg-[#FFF8F4]/95 backdrop-blur-md border border-[#BD8655]/35 rounded-2xl shadow-lg p-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            {activeCategories.map((cat, index) => (
              <a
                key={cat.id}
                href={`#cat-${cat.id}`}
                tabIndex={stickyCategories ? 0 : -1}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToCategorySection(cat.id);
                }}
                style={{ transitionDelay: stickyCategories ? `${index * 40}ms` : '0ms' }}
                className={`whitespace-nowrap px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 border transition-all duration-300 ease-out ${
                  stickyCategories
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 -translate-y-2'
                } ${
                  index % 2 === 0
                    ? 'bg-[#FAF2EC] text-[#002252] border-[#BD8655]/30 hover:border-[#002252]'
                    : 'bg-[#FAF2EC] text-[#835428] border-[#BD8655]/30 hover:border-[#002252]'
                }`}
              >
                <span className="material-symbols-outlined text-base">{cat.icon}</span>
                <span>{cat.name}</span>
              </a>
            ))}
          </nav>
        </div>
      </div>

      {/* Main Content */}
      <main className="px-4 pt-4 flex flex-col gap-5">
        {/* Story Hero Banner Carousel (Image 26) */}
        <HeroCarousel
          slides={resolveHeroSlides(siteSettings)}
          intervalSeconds={siteSettings.heroIntervalSeconds}
          autoplay={siteSettings.heroAutoplay}
        />

        {/* 4. 2x2 Category Grid (Image 24) */}
        <section ref={categoriesRef}>
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[#002252] text-xl">menu_book</span>
              <h3 className="text-xl font-bold text-[#002252]">دسته‌بندی‌های عمارت</h3>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {activeCategories.map((cat, index) => (
              <a
                key={cat.id}
                href={`#cat-${cat.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToCategorySection(cat.id);
                }}
                className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#FAF2EC] border border-[#BD8655]/30 hover:border-[#002252] shadow-xs active:scale-98 transition-transform"
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    index % 2 === 0 ? 'bg-[#002252]/10 text-[#002252]' : 'bg-[#BD8655]/15 text-[#BD8655]'
                  }`}
                >
                  <span className="material-symbols-outlined text-2xl">{cat.icon}</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-lg font-bold text-[#002252] leading-tight truncate">{cat.name}</span>
                  <span className="text-xs text-[#6E6B67]">
                    {toPersianDigits(cat.itemCount)} قلم
                  </span>
                </div>
              </a>
            ))}
            {activeCategories.length === 0 && (
              <p className="col-span-2 text-center text-sm text-[#6E6B67] py-3">
                دسته‌بندی فعالی ثبت نشده است.
              </p>
            )}
          </div>
        </section>

        {/* Featured Museum Specialties Carousel (Image 26) */}
        {specialties.length > 0 && (
          <section className="mb-2">
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-[#BD8655]"></div>
                <h3 className="text-xl font-bold text-[#002252]">امضای ودودیان</h3>
              </div>
              <div className="flex items-center gap-1 text-[#6E6B67] text-xs bg-[#FAF2EC] px-2.5 py-0.5 rounded-full border border-[#EADBCE]">
                <span className="material-symbols-outlined text-sm text-[#BD8655]">arrow_back</span>
                <span>اسکرول افقی</span>
              </div>
            </div>

            <div className="flex flex-row overflow-x-auto scrollbar-none snap-x gap-3 pb-2 no-scrollbar">
              {specialties.map((spec) => (
                <div
                  key={spec.id}
                  onClick={() => handleOpenItem(spec.id)}
                  className="bg-white rounded-2xl overflow-hidden shadow-xs border border-[#BD8655]/25 flex flex-col w-[210px] shrink-0 snap-start cursor-pointer hover:border-[#002252] transition-all"
                >
                  <div className="relative h-28 w-full overflow-hidden bg-[#FAF2EC]">
                    <img
                      src={productImageUrl(spec.image)}
                      alt={spec.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[#BD8655] text-white text-[11px] font-bold">
                      ویژه موزه
                    </span>
                  </div>
                  <div className="p-3 flex flex-col flex-1 justify-between gap-1.5">
                    <div>
                      <h4 className="text-lg font-bold text-[#002252] leading-tight truncate">
                        {spec.name}
                      </h4>
                      <p className="text-xs text-[#6E6B67] line-clamp-2 leading-snug mt-1">
                        {spec.ingredients}
                      </p>
                    </div>
                    <div className="flex items-baseline justify-between pt-2 border-t border-[#EADBCE]/50">
                      <span className="text-xl font-bold text-[#002252] font-mono">{formatPrice(spec.price)}</span>
                      <span className="text-xs text-[#835428] font-bold">تومان</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Categories Catalog */}
        {activeCategories.map((cat, index) => {
          const items = products.filter(
            (p) => p.category === cat.id && matchesSearch(p)
          );
          return (
            <section className="flex flex-col gap-3 pt-2" key={cat.id} id={`cat-${cat.id}`}>
              <div className="flex items-center justify-between pb-1.5 border-b border-[#BD8655]/30">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      index % 2 === 0 ? 'bg-[#002252]' : 'bg-[#BD8655]'
                    }`}
                  ></span>
                  <h3 className="text-2xl font-bold text-[#002252]">{cat.name}</h3>
                </div>
                <span className="text-xs text-[#6E6B67]">
                  {toPersianDigits(items.length)} مورد
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {items.length === 0 ? (
                  <p className="text-sm text-[#6E6B67] bg-white border border-[#EADBCE] rounded-2xl p-4 text-center">
                    قلمی در این دسته یافت نشد.
                  </p>
                ) : (
                  items.map(renderProductItem)
                )}
              </div>
            </section>
          );
        })}

        {/* Table Service Guide */}
        <section className="mt-4 mb-6">
          <div className="bg-[#FAF2EC] border-2 border-[#002252]/20 rounded-2xl p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#835428] text-white flex items-center justify-center shrink-0 shadow-xs">
                <span className="material-symbols-outlined text-2xl">
                  {siteSettings.serviceIcon}
                </span>
              </div>
              <div className="flex flex-col">
                <h4 className="text-lg font-bold text-[#002252]">
                  {siteSettings.serviceTitle}
                </h4>
                <p className="text-xs text-[#6E6B67] leading-relaxed mt-0.5">
                  {siteSettings.serviceDescription}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#EADBCE] text-xs text-[#6E6B67]">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-base text-[#BD8655]">call</span>
                <span>{siteSettings.servicePhoneLabel}</span>
              </span>
              {serviceTelHref ? (
                <a
                  href={serviceTelHref}
                  className="font-bold text-[#002252] font-mono text-sm hover:underline"
                >
                  {siteSettings.servicePhone}
                </a>
              ) : (
                <span className="text-[#6E6B67] text-sm">—</span>
              )}
            </div>
          </div>
        </section>

        {/* Footer Emblem */}
        <footer className="p-4 rounded-2xl border border-[#BD8655]/30 bg-[#FAF2EC] text-center flex flex-col items-center gap-1.5">
          <span className="text-sm text-[#835428] font-bold">«عمارت و کافه موزه تاریخی ودودیان»</span>
          <span className="text-xs text-[#6E6B67]">طراحی شده جهت خدمت‌رسانی هوشمند سر میزهای میهمانان</span>
        </footer>
      </main>

      {/* Persistent Floating Call Waiter Button (Image 24) */}
      <aside className="fixed bottom-6 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
        <button
          type="button"
          onClick={handleCallWaiter}
          aria-label="فراخوانی مهماندار"
          className="pointer-events-auto flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-[#002252] text-[#FFF8F4] border-2 border-[#BD8655] shadow-2xl active:scale-95 hover:bg-[#001A41] transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-2xl text-[#FFDCC1] animate-bounce">
            notifications_active
          </span>
          <span className="text-xl font-bold tracking-wide">
            {customerCall ? 'درخواست شما در حال بررسی است' : 'فراخوانی مهماندار'}
          </span>
        </button>
      </aside>

      {/* Waiter Summoned Modal (Image 24) */}
      {callWaiterModalOpen && (
        <div
          onClick={() => setCallWaiterModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFF8F4] w-full max-w-xs rounded-3xl p-6 border-2 border-[#BD8655] shadow-2xl flex flex-col items-center text-center gap-3 animate-in zoom-in-95 duration-200"
          >
            <div className="w-16 h-16 rounded-full bg-[#002252] text-[#FFDCC1] flex items-center justify-center shadow-inner">
              <span className="material-symbols-outlined text-3xl">room_service</span>
            </div>
            <h3 className="text-2xl font-bold text-[#002252]">مهماندار فراخوانده شد</h3>
            <p className="text-base text-[#6E6B67] leading-relaxed">
              {customerCall
                ? 'درخواست شما ثبت شده و در صف مهمانداران قرار دارد. به‌محض پذیرش، مهماندار بر سر میز حاضر می‌شود.'
                : 'پیام شما ثبت شد. مهماندار عمارت ودودیان تا لحظاتی دیگر جهت ثبت سفارش بر سر میز شما حاضر خواهد شد.'}
            </p>
            <button
              type="button"
              onClick={() => setCallWaiterModalOpen(false)}
              className="w-full mt-2 py-3 rounded-xl bg-[#BD8655] text-white font-bold text-lg active:scale-95 transition-all shadow-md cursor-pointer"
            >
              سپاسگزارم
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
