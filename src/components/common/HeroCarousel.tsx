import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { HeroSlide } from '../../types';

interface HeroCarouselProps {
  slides: HeroSlide[];
  intervalSeconds: number;
  autoplay?: boolean;
  /** compact برای پیش‌نمایش داخل قاب گوشی در پنل ادمین */
  variant?: 'full' | 'compact';
}

/**
 * اسلایدر بنر صفحهٔ اول منو.
 * - چرخش خودکار با سرعت قابل تنظیم از پنل ادمین
 * - کشیدن با انگشت (swipe)، فلش‌ها، نقاط نشانگر و کلیدهای جهت‌دار
 * - توقف هنگام hover/focus و مخفی بودن تب، و احترام به کاهش انیمیشن
 */
export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  slides,
  intervalSeconds,
  autoplay = true,
  variant = 'full',
}) => {
  const count = slides.length;
  const isCompact = variant === 'compact';

  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const dragStartX = useRef<number | null>(null);
  const dragStartY = useRef<number | null>(null);
  const pointerDown = useRef(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => setPageHidden(document.hidden);
    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  const goTo = useCallback(
    (next: number) => {
      if (count <= 1) return;
      setIndex(((next % count) + count) % count);
    },
    [count]
  );

  const canAutoplay =
    autoplay &&
    !reducedMotion &&
    !hovered &&
    !focused &&
    !pageHidden &&
    count > 1;

  useEffect(() => {
    if (!canAutoplay) return undefined;
    const seconds = Math.min(
      30,
      Math.max(2, Number(intervalSeconds) || 5)
    );
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, seconds * 1000);
    return () => window.clearInterval(timer);
    // index در وابستگی‌ها باعث ریست تایمر بعد از جابه‌جایی دستی می‌شود.
  }, [canAutoplay, intervalSeconds, count, index]);

  if (count === 0) return null;

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    pointerDown.current = true;
    if (count <= 1) return;
    dragStartX.current = event.clientX;
    dragStartY.current = event.clientY;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    pointerDown.current = false;
    if (dragStartX.current === null) return;
    const dx = event.clientX - dragStartX.current;
    const dy =
      dragStartY.current === null ? 0 : event.clientY - dragStartY.current;
    dragStartX.current = null;
    dragStartY.current = null;

    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    // در چیدمان راست‌به‌چپ، اسلاید بعدی سمت چپ است؛ کشیدن به راست آن را وارد قاب می‌کند.
    if (dx > 0) goTo(index + 1);
    else goTo(index - 1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (count <= 1) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(index + 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(index - 1);
    }
  };

  const safeIndex = Math.min(index, count - 1);

  return (
    <section
      dir="rtl"
      role="region"
      aria-roledescription="carousel"
      aria-label="بنر معرفی"
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        if (!pointerDown.current) setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerDown.current = false;
        dragStartX.current = null;
        dragStartY.current = null;
      }}
      className="relative w-full max-h-[200px] aspect-[16/7] min-h-[120px] overflow-hidden rounded-2xl bg-[#002252] text-white shadow-md border border-[#BD8655]/40 touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-[#F8BA84]"
    >
      {/* Track */}
      <div
        className="flex h-full transition-transform duration-700 ease-out will-change-transform"
        style={{
          transform: `translateX(${safeIndex * 100}%)`,
          transitionDuration: reducedMotion ? '0ms' : undefined,
        }}
        aria-live={autoplay ? 'off' : 'polite'}
      >
        {slides.map((slide, slideIndex) => (
          <div
            key={slide.id}
            className="relative w-full h-full shrink-0 overflow-hidden"
            aria-roledescription="slide"
            aria-label={`${slideIndex + 1} از ${count}`}
            aria-hidden={slideIndex !== safeIndex}
          >
            {slide.image ? (
              <img
                src={slide.image}
                alt={slide.title || 'اسلاید بنر'}
                draggable={false}
                loading={slideIndex === 0 ? 'eager' : 'lazy'}
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              />
            ) : (
              <div className="absolute inset-0 bg-[#002252]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#002252] via-[#002252]/65 to-[#002252]/15" />
            <div
              className={`relative z-10 h-full flex flex-col justify-end gap-1 ${
                isCompact ? 'p-3' : 'p-4'
              }`}
            >
              <h2
                className={`font-bold text-white drop-shadow-sm leading-snug line-clamp-2 ${
                  isCompact ? 'text-base' : 'text-2xl'
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  className={`text-[#FFDCC1] drop-shadow-xs leading-relaxed line-clamp-2 ${
                    isCompact ? 'text-[10px]' : 'text-sm'
                  }`}
                >
                  {slide.subtitle}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Controls */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => goTo(safeIndex + 1)}
            aria-label="اسلاید بعدی"
            className={`absolute left-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/30 hover:bg-black/50 text-white border border-white/20 backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
              isCompact ? 'w-7 h-7' : 'w-8 h-8'
            }`}
          >
            <span
              className={`material-symbols-outlined ${
                isCompact ? 'text-lg' : 'text-xl'
              }`}
            >
              chevron_left
            </span>
          </button>
          <button
            type="button"
            onClick={() => goTo(safeIndex - 1)}
            aria-label="اسلاید قبلی"
            className={`absolute right-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/30 hover:bg-black/50 text-white border border-white/20 backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
              isCompact ? 'w-7 h-7' : 'w-8 h-8'
            }`}
          >
            <span
              className={`material-symbols-outlined ${
                isCompact ? 'text-lg' : 'text-xl'
              }`}
            >
              chevron_right
            </span>
          </button>

          <div
            className={`absolute z-20 flex items-center ${
              isCompact ? 'bottom-2 left-2 gap-1' : 'bottom-3 left-3 gap-1.5'
            }`}
          >
            {slides.map((slide, slideIndex) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => goTo(slideIndex)}
                aria-label={`نمایش اسلاید ${slideIndex + 1}`}
                aria-current={slideIndex === safeIndex}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  slideIndex === safeIndex
                    ? 'w-5 bg-[#F8BA84]'
                    : 'w-2 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
