import React, { useEffect, useRef, useState } from 'react';
import { Instagram } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { HeroSlide, SiteSettings } from '../../types';
import {
  HERO_SLIDER_LIMITS,
  SERVICE_ICON_OPTIONS,
  SOCIAL_LINK_LIMITS,
  resolveHeroSlides,
} from '../../data/siteSettings';
import { uploadSiteImage } from '../../shared/api/uploads';
import { toTelHref } from '../../shared/phone';
import { normalizeInstagramUrl, toExternalHref } from '../../shared/url';
import { MediaPickerModal } from './MediaPickerModal';
import { HeroCarousel } from '../common/HeroCarousel';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const createSlideId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

/**
 * مدیریت محتوای صفحهٔ اول منوی مشتری:
 * اسلایدر بنر معرفی + کارت سفارش با مهماندار.
 */
export const SiteContentManagement: React.FC = () => {
  const { siteSettings, saveSiteSettings, showToast, toPersianDigits } = useApp();

  const [draft, setDraft] = useState<SiteSettings>(siteSettings);
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaPickerSlideId, setMediaPickerSlideId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  const uploading = uploadingSlideId !== null;

  useEffect(() => {
    setDraft(siteSettings);
  }, [siteSettings]);

  const update = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateSlide = (slideId: string, patch: Partial<HeroSlide>) => {
    setDraft((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.map((slide) =>
        slide.id === slideId ? { ...slide, ...patch } : slide
      ),
    }));
  };

  const addSlide = () => {
    if (draft.heroSlides.length >= HERO_SLIDER_LIMITS.maxSlides) {
      showToast(
        'حداکثر تعداد اسلاید',
        `حداکثر ${toPersianDigits(HERO_SLIDER_LIMITS.maxSlides)} اسلاید قابل تعریف است.`
      );
      return;
    }
    setDraft((prev) => ({
      ...prev,
      heroSlides: [
        ...prev.heroSlides,
        { id: createSlideId(), image: '', title: '', subtitle: '' },
      ],
    }));
  };

  const removeSlide = (slideId: string) => {
    if (draft.heroSlides.length <= 1) {
      showToast('حداقل یک اسلاید', 'حداقل یک اسلاید برای بنر لازم است.');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.filter((slide) => slide.id !== slideId),
    }));
  };

  const moveSlide = (slideId: string, direction: -1 | 1) => {
    setDraft((prev) => {
      const index = prev.heroSlides.findIndex((slide) => slide.id === slideId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.heroSlides.length) {
        return prev;
      }
      const next = [...prev.heroSlides];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, heroSlides: next };
    });
  };

  const pickSlideImage = (slideId: string) => {
    uploadTargetIdRef.current = slideId;
    fileInputRef.current?.click();
  };

  const handleImageFile = async (file?: File) => {
    const slideId = uploadTargetIdRef.current;
    if (!file || !slideId) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast('فرمت نامجاز', 'فقط تصویر JPG، PNG یا WebP قابل آپلود است.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      showToast('حجم زیاد', 'حجم تصویر باید حداکثر ۳ مگابایت باشد.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingSlideId(slideId);
    try {
      const url = await uploadSiteImage(file);
      updateSlide(slideId, { image: url });
      showToast('آپلود شد', 'تصویر اسلاید با موفقیت آپلود شد.');
    } catch (error) {
      showToast(
        'خطا در آپلود',
        error instanceof Error ? error.message : 'آپلود تصویر ناموفق بود.'
      );
    } finally {
      setUploadingSlideId(null);
      uploadTargetIdRef.current = null;
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (draft.heroSlides.length === 0) {
      showToast('اسلاید لازم است', 'حداقل یک اسلاید برای بنر تعریف کنید.');
      return;
    }

    for (let index = 0; index < draft.heroSlides.length; index += 1) {
      const slide = draft.heroSlides[index];
      const label = `اسلاید ${toPersianDigits(index + 1)}`;
      if (!slide.image.trim()) {
        showToast('تصویر الزامی است', `${label}: تصویر انتخاب نشده است.`);
        return;
      }
      if (!slide.title.trim()) {
        showToast('عنوان الزامی است', `${label}: عنوان نمی‌تواند خالی باشد.`);
        return;
      }
    }

    const interval = Math.min(
      HERO_SLIDER_LIMITS.maxIntervalSeconds,
      Math.max(
        HERO_SLIDER_LIMITS.minIntervalSeconds,
        Math.round(
          Number(draft.heroIntervalSeconds) ||
            HERO_SLIDER_LIMITS.defaultIntervalSeconds
        )
      )
    );

    const instagramUrl = normalizeInstagramUrl(draft.instagramUrl);
    if (instagramUrl.length > SOCIAL_LINK_LIMITS.instagramMaxLength) {
      showToast(
        'لینک طولانی است',
        `لینک اینستاگرام حداکثر ${toPersianDigits(
          SOCIAL_LINK_LIMITS.instagramMaxLength
        )} کاراکتر است.`
      );
      return;
    }
    if (instagramUrl && !toExternalHref(instagramUrl)) {
      showToast(
        'لینک نامعتبر',
        'لینک اینستاگرام باید با http:// یا https:// شروع شود.'
      );
      return;
    }

    const normalized: SiteSettings = {
      ...draft,
      instagramUrl,
      heroIntervalSeconds: interval,
      heroSlides: draft.heroSlides.map((slide) => ({
        ...slide,
        image: slide.image.trim(),
        title: slide.title.trim(),
        subtitle: slide.subtitle.trim(),
      })),
    };

    setDraft(normalized);
    setSaving(true);
    try {
      await saveSiteSettings(normalized);
    } finally {
      setSaving(false);
    }
  };

  const previewSlides = resolveHeroSlides(draft);
  const primarySlide = previewSlides[0];
  const telHref = toTelHref(draft.servicePhone);
  const instagramHref = toExternalHref(
    normalizeInstagramUrl(draft.instagramUrl)
  );
  const atMaxSlides = draft.heroSlides.length >= HERO_SLIDER_LIMITS.maxSlides;

  return (
    <div className="flex flex-col w-full gap-6 pb-16 select-none">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-xs border border-[#EADBCE]">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[#002252] text-white shadow-xs">
            <span className="material-symbols-outlined text-2xl text-[#F8BA84]">
              dashboard_customize
            </span>
          </span>
          <div>
            <h1 className="text-2xl font-bold text-[#002252]">مدیریت صفحهٔ اول منو</h1>
            <p className="text-sm text-[#6E6B67]">
              اسلایدهای بنر معرفی، سرعت چرخش، کارت سفارش با مهماندار و لینک‌های
              شبکه‌های اجتماعی را ویرایش کنید.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || uploading}
          className="px-5 py-2.5 rounded-xl bg-[#002252] hover:bg-[#00377B] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-lg">save</span>
          <span>{saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Forms */}
        <div className="xl:col-span-7 flex flex-col gap-6">
          {/* Hero slider */}
          <section className="bg-white p-6 rounded-2xl shadow-xs border border-[#EADBCE] flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EADBCE]">
              <div className="flex items-center gap-2 text-[#002252]">
                <span className="material-symbols-outlined text-2xl text-[#BD8655]">
                  view_carousel
                </span>
                <h2 className="text-xl font-bold">بنر معرفی بالای منو</h2>
              </div>
              <span className="text-xs text-[#6E6B67]">
                {toPersianDigits(draft.heroSlides.length)} اسلاید • در همهٔ میزها یکسان
              </span>
            </div>

            {/* Slider settings */}
            <div className="rounded-2xl bg-[#FAF2EC] border border-[#EADBCE] p-4 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.heroAutoplay}
                    aria-label="چرخش خودکار اسلایدها"
                    onClick={() => update('heroAutoplay', !draft.heroAutoplay)}
                    className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer border shrink-0 ${
                      draft.heroAutoplay
                        ? 'bg-[#002252] border-[#002252]'
                        : 'bg-[#EADBCE] border-[#D8C6B4]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-all ${
                        draft.heroAutoplay ? 'right-0.5' : 'right-6'
                      }`}
                    />
                  </button>
                  <div className="flex flex-col">
                    <span className="text-base font-bold text-[#002252]">
                      چرخش خودکار اسلایدها
                    </span>
                    <span className="text-xs text-[#6E6B67]">
                      با کشیدن انگشت یا لمس فلش‌ها هم می‌توان اسلایدها را عوض کرد.
                    </span>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    draft.heroAutoplay
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-white text-[#6E6B67] border-[#EADBCE]'
                  }`}
                >
                  {draft.heroAutoplay ? 'فعال' : 'غیرفعال'}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="hero-interval-range"
                    className="text-sm font-bold text-[#1E1B18]"
                  >
                    سرعت جابه‌جایی خودکار
                  </label>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-[#EADBCE] text-xs font-bold text-[#002252]">
                    هر {toPersianDigits(draft.heroIntervalSeconds)} ثانیه
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#6E6B67] shrink-0">
                    {toPersianDigits(HERO_SLIDER_LIMITS.minIntervalSeconds)} ثانیه
                  </span>
                  <input
                    id="hero-interval-range"
                    type="range"
                    min={HERO_SLIDER_LIMITS.minIntervalSeconds}
                    max={HERO_SLIDER_LIMITS.maxIntervalSeconds}
                    step={1}
                    value={draft.heroIntervalSeconds}
                    onChange={(event) =>
                      update('heroIntervalSeconds', Number(event.target.value))
                    }
                    className="flex-1 accent-[#002252] cursor-pointer"
                  />
                  <span className="text-xs text-[#6E6B67] shrink-0">
                    {toPersianDigits(HERO_SLIDER_LIMITS.maxIntervalSeconds)} ثانیه
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[3, 5, 8, 12, 20].map((seconds) => (
                    <button
                      key={seconds}
                      type="button"
                      onClick={() => update('heroIntervalSeconds', seconds)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        draft.heroIntervalSeconds === seconds
                          ? 'bg-[#002252] text-white border-[#002252]'
                          : 'bg-white text-[#6E6B67] border-[#EADBCE] hover:text-[#002252] hover:border-[#BD8655]'
                      }`}
                    >
                      {toPersianDigits(seconds)} ثانیه
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => void handleImageFile(event.target.files?.[0])}
            />

            {/* Slides list */}
            <div className="flex flex-col gap-4">
              {draft.heroSlides.map((slide, slideIndex) => {
                const isUploadingThis = uploadingSlideId === slide.id;
                return (
                  <div
                    key={slide.id}
                    className="rounded-2xl border border-[#EADBCE] bg-[#FFF8F4]/60 p-4 flex flex-col gap-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#002252] text-white text-xs font-bold">
                        <span className="material-symbols-outlined text-sm text-[#F8BA84]">
                          collections
                        </span>
                        اسلاید {toPersianDigits(slideIndex + 1)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSlide(slide.id, -1)}
                          disabled={slideIndex === 0}
                          title="انتقال به بالا"
                          aria-label="انتقال اسلاید به بالا"
                          className="p-1.5 rounded-lg text-[#6E6B67] hover:text-[#002252] hover:bg-[#EADBCE]/60 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-xl">
                            arrow_upward
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSlide(slide.id, 1)}
                          disabled={slideIndex === draft.heroSlides.length - 1}
                          title="انتقال به پایین"
                          aria-label="انتقال اسلاید به پایین"
                          className="p-1.5 rounded-lg text-[#6E6B67] hover:text-[#002252] hover:bg-[#EADBCE]/60 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-xl">
                            arrow_downward
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSlide(slide.id)}
                          disabled={draft.heroSlides.length <= 1}
                          title="حذف اسلاید"
                          aria-label="حذف اسلاید"
                          className="p-1.5 rounded-lg text-[#6E6B67] hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-xl">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4">
                      {/* Image */}
                      <div className="flex flex-col gap-2">
                        <div className="relative overflow-hidden rounded-xl border border-[#EADBCE] bg-[#FAF2EC] aspect-[16/7] group">
                          {slide.image ? (
                            <img
                              src={slide.image}
                              alt={slide.title || `اسلاید ${slideIndex + 1}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#6E6B67] text-xs">
                              <span className="material-symbols-outlined text-2xl text-[#BD8655]">
                                add_photo_alternate
                              </span>
                              <span>تصویری انتخاب نشده</span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => pickSlideImage(slide.id)}
                            disabled={uploading}
                            title="تغییر تصویر اسلاید"
                            className="absolute inset-0 bg-[#002252]/45 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                          >
                            <span className="px-3 py-1.5 rounded-lg bg-white text-[#002252] text-xs font-bold flex items-center gap-1 shadow-md">
                              <span className="material-symbols-outlined text-base">
                                upload
                              </span>
                              <span>
                                {isUploadingThis ? 'در حال آپلود...' : 'تغییر تصویر'}
                              </span>
                            </span>
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => pickSlideImage(slide.id)}
                            disabled={uploading}
                            className="flex-1 min-w-[105px] px-2.5 py-2 rounded-xl bg-[#FAF2EC] hover:bg-[#EADBCE] text-[#002252] font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-base text-[#835428]">
                              add_photo_alternate
                            </span>
                            <span>
                              {isUploadingThis ? 'در حال آپلود...' : 'آپلود عکس'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMediaPickerSlideId(slide.id);
                              setMediaPickerOpen(true);
                            }}
                            disabled={uploading}
                            className="flex-1 min-w-[105px] px-2.5 py-2 rounded-xl bg-[#FAF2EC] hover:bg-[#EADBCE] text-[#002252] font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-base text-[#835428]">
                              photo_library
                            </span>
                            <span>کتابخانه</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          value={slide.image}
                          onChange={(event) =>
                            updateSlide(slide.id, { image: event.target.value })
                          }
                          placeholder="یا نشانی تصویر (https://...)"
                          dir="ltr"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF2EC] border border-[#EADBCE] text-[11px] text-left font-mono outline-none focus:bg-white focus:border-[#002252] transition-all"
                        />
                      </div>

                      {/* Text fields */}
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-sm font-bold text-[#1E1B18]">
                              عنوان اسلاید
                            </label>
                            <span className="text-[11px] text-[#6E6B67]">
                              {toPersianDigits(slide.title.length)} از{' '}
                              {toPersianDigits(HERO_SLIDER_LIMITS.titleMaxLength)} کاراکتر
                            </span>
                          </div>
                          <input
                            type="text"
                            value={slide.title}
                            onChange={(event) =>
                              updateSlide(slide.id, { title: event.target.value })
                            }
                            maxLength={HERO_SLIDER_LIMITS.titleMaxLength}
                            placeholder="مثال: کافه و موزه تاریخی ودودیان"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all font-bold"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-sm font-bold text-[#1E1B18]">
                              زیرعنوان اسلاید
                            </label>
                            <span className="text-[11px] text-[#6E6B67]">
                              {toPersianDigits(slide.subtitle.length)} از{' '}
                              {toPersianDigits(HERO_SLIDER_LIMITS.subtitleMaxLength)}{' '}
                              کاراکتر
                            </span>
                          </div>
                          <input
                            type="text"
                            value={slide.subtitle}
                            onChange={(event) =>
                              updateSlide(slide.id, { subtitle: event.target.value })
                            }
                            maxLength={HERO_SLIDER_LIMITS.subtitleMaxLength}
                            placeholder="مثال: روایت اصالت، طعم و تاریخ در قلب عمارت ناصری"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addSlide}
                disabled={atMaxSlides || uploading}
                className="w-full py-3 rounded-2xl border-2 border-dashed border-[#BD8655]/50 bg-[#FAF2EC]/50 hover:bg-[#FAF2EC] hover:border-[#002252] text-[#002252] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-xl text-[#835428]">
                  add_photo_alternate
                </span>
                <span>افزودن اسلاید جدید</span>
                <span className="text-xs font-medium text-[#6E6B67]">
                  ({toPersianDigits(draft.heroSlides.length)} از{' '}
                  {toPersianDigits(HERO_SLIDER_LIMITS.maxSlides)})
                </span>
              </button>
            </div>

            <div className="flex items-start gap-2 text-xs text-[#6E6B67] leading-relaxed">
              <span className="material-symbols-outlined text-base text-[#BD8655] shrink-0">
                info
              </span>
              <span>
                تصاویر JPG، PNG یا WebP تا حداکثر ۳ مگابایت. نام فایل هنگام آپلود
                به‌صورت خودکار و تصادفی ساخته می‌شود. تغییرات پس از زدن «ذخیره
                تغییرات» اعمال می‌شوند.
              </span>
            </div>
          </section>

          {/* Service card */}
          <section className="bg-white p-6 rounded-2xl shadow-xs border border-[#EADBCE] flex flex-col gap-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EADBCE]">
              <div className="flex items-center gap-2 text-[#002252]">
                <span className="material-symbols-outlined text-2xl text-[#BD8655]">
                  room_service
                </span>
                <h2 className="text-xl font-bold">کارت سفارش با مهماندار سر میز</h2>
              </div>
              <span className="text-xs text-[#6E6B67]">پایین منوی مشتری</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-base font-bold text-[#1E1B18]">عنوان کارت</label>
              <input
                type="text"
                value={draft.serviceTitle}
                onChange={(e) => update('serviceTitle', e.target.value)}
                maxLength={90}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-lg text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all font-bold"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-base font-bold text-[#1E1B18]">متن توضیح</label>
                <span className="text-xs text-[#6E6B67]">
                  {toPersianDigits(draft.serviceDescription.length)} از ۴۰۰ کاراکتر
                </span>
              </div>
              <textarea
                rows={4}
                value={draft.serviceDescription}
                onChange={(e) => update('serviceDescription', e.target.value)}
                maxLength={400}
                className="w-full p-3.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all leading-relaxed resize-none"
              ></textarea>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-base font-bold text-[#1E1B18]">برچسب تلفن</label>
                <input
                  type="text"
                  value={draft.servicePhoneLabel}
                  onChange={(e) => update('servicePhoneLabel', e.target.value)}
                  maxLength={60}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-base font-bold text-[#1E1B18]">شمارهٔ تلفن</label>
                <input
                  type="text"
                  value={draft.servicePhone}
                  onChange={(e) => update('servicePhone', e.target.value)}
                  maxLength={30}
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-left font-mono text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
                />
                <span className="text-xs text-[#6E6B67]">
                  لینک تماس خودکار از همین شماره ساخته می‌شود.
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-base font-bold text-[#1E1B18]">آیکون کارت</label>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {SERVICE_ICON_OPTIONS.map((option) => {
                  const selected = draft.serviceIcon === option.name;
                  return (
                    <button
                      key={option.name}
                      type="button"
                      onClick={() => update('serviceIcon', option.name)}
                      className={`flex flex-col items-center justify-center gap-1 p-3 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#002252] text-white border-[#002252] shadow-sm'
                          : 'bg-[#FAF2EC] text-[#6E6B67] border-[#EADBCE] hover:bg-white hover:text-[#002252]'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-2xl ${
                          selected ? 'text-[#F8BA84]' : 'text-[#835428]'
                        }`}
                      >
                        {option.name}
                      </span>
                      <span className="text-xs font-bold">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Social links */}
          <section className="bg-white p-6 rounded-2xl shadow-xs border border-[#EADBCE] flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EADBCE]">
              <div className="flex items-center gap-2 text-[#002252]">
                <span className="material-symbols-outlined text-2xl text-[#BD8655]">
                  share
                </span>
                <h2 className="text-xl font-bold">شبکه‌های اجتماعی و لینک‌ها</h2>
              </div>
              <span className="text-xs text-[#6E6B67]">
                نمایش در پنجرهٔ فراخوانی مهماندار
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="instagram-url"
                  className="flex items-center gap-2 text-base font-bold text-[#1E1B18]"
                >
                  <span className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#FED373] via-[#F15245] to-[#D92E7F] text-white flex items-center justify-center shadow-xs shrink-0">
                    <Instagram className="w-4 h-4" />
                  </span>
                  <span>لینک صفحهٔ اینستاگرام</span>
                </label>
                <span className="text-xs text-[#6E6B67]">
                  {toPersianDigits(draft.instagramUrl.length)} از{' '}
                  {toPersianDigits(SOCIAL_LINK_LIMITS.instagramMaxLength)}{' '}
                  کاراکتر
                </span>
              </div>

              <input
                id="instagram-url"
                type="text"
                value={draft.instagramUrl}
                onChange={(event) =>
                  update('instagramUrl', event.target.value)
                }
                maxLength={SOCIAL_LINK_LIMITS.instagramMaxLength}
                dir="ltr"
                placeholder="https://instagram.com/vadoodian"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-left font-mono text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
              />

              <div className="flex items-start gap-2 text-xs text-[#6E6B67] leading-relaxed">
                <span className="material-symbols-outlined text-base text-[#BD8655] shrink-0">
                  info
                </span>
                <span>
                  آدرس کامل صفحه را وارد کنید؛ «@نام‌کاربری» یا
                  «instagram.com/نام‌کاربری» هم پذیرفته می‌شود. اگر این فیلد
                  خالی باشد، آیکون اینستاگرام به مشتری نمایش داده نمی‌شود.
                </span>
              </div>

              {instagramHref && (
                <div className="rounded-xl border border-[#EADBCE] bg-[#FAF2EC] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#FED373] via-[#F15245] to-[#D92E7F] text-white flex items-center justify-center shadow-xs shrink-0">
                      <Instagram className="w-4 h-4" />
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold text-[#002252]">
                        پیش‌نمایش لینک
                      </span>
                      <span
                        dir="ltr"
                        className="text-[11px] text-[#6E6B67] font-mono truncate max-w-[240px]"
                      >
                        {instagramHref}
                      </span>
                    </div>
                  </div>
                  <a
                    href={instagramHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#002252] hover:bg-[#00377B] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-base">
                      open_in_new
                    </span>
                    <span>مشاهده صفحه</span>
                  </a>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Live preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-4">
          <div className="bg-white p-4 rounded-2xl shadow-xs border border-[#EADBCE] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#002252]">
                <span className="material-symbols-outlined text-xl text-[#BD8655]">
                  visibility
                </span>
                <h2 className="text-lg font-bold">پیش‌نمایش منوی مشتری</h2>
              </div>
              <span className="text-xs text-[#6E6B67]">تقریبی</span>
            </div>

            <div className="w-full max-w-[360px] mx-auto rounded-[2rem] border-[6px] border-[#EADBCE] bg-[#FFF8F4] p-3 shadow-lg overflow-hidden">
              {/* Header */}
              <div className="flex items-center gap-2 pb-3 border-b border-[#BD8655]/25">
                <div className="w-10 h-10 rounded-full bg-[#002252] border-2 border-[#BD8655]/40 flex items-center justify-center text-[#F8BA84] shrink-0">
                  <span className="material-symbols-outlined text-xl">local_cafe</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-base font-bold text-[#002252] leading-tight truncate">
                    {primarySlide?.title || 'عنوان بنر'}
                  </span>
                  <span className="text-[11px] text-[#835428] font-bold mt-0.5">
                    میز ۳
                  </span>
                </div>
              </div>

              {/* Hero */}
              <div className="mt-3">
                <HeroCarousel
                  slides={previewSlides}
                  intervalSeconds={draft.heroIntervalSeconds}
                  autoplay={draft.heroAutoplay}
                  variant="compact"
                />
              </div>

              {/* Service card */}
              <div className="mt-3 bg-[#FAF2EC] border-2 border-[#002252]/20 rounded-2xl p-3 shadow-xs flex flex-col gap-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#835428] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <span className="material-symbols-outlined text-2xl">
                      {draft.serviceIcon}
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <h4 className="text-sm font-bold text-[#002252] leading-tight">
                      {draft.serviceTitle || 'عنوان کارت'}
                    </h4>
                    <p className="text-[10px] text-[#6E6B67] leading-relaxed mt-0.5 line-clamp-4">
                      {draft.serviceDescription || 'متن توضیح کارت'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#EADBCE] text-[10px] text-[#6E6B67] gap-2">
                  <span className="flex items-center gap-1 min-w-0">
                    <span className="material-symbols-outlined text-sm text-[#BD8655]">
                      call
                    </span>
                    <span className="truncate">{draft.servicePhoneLabel}</span>
                  </span>
                  {telHref ? (
                    <a
                      href={telHref}
                      className="font-bold text-[#002252] font-mono text-xs shrink-0"
                    >
                      {draft.servicePhone}
                    </a>
                  ) : (
                    <span className="text-[#6E6B67]">—</span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-[#6E6B67] leading-relaxed text-center">
              این پیش‌نمایش فقط برای بررسی متن و تصویر است؛ ظاهر نهایی در منوی مشتری
              ممکن است کمی متفاوت باشد.
            </p>
          </div>
        </div>
      </div>

      <MediaPickerModal
        open={mediaPickerOpen}
        title="انتخاب تصویر اسلاید از کتابخانه"
        onClose={() => {
          setMediaPickerOpen(false);
          setMediaPickerSlideId(null);
        }}
        onSelect={(asset) => {
          if (mediaPickerSlideId) {
            updateSlide(mediaPickerSlideId, { image: asset.url });
          }
          showToast('تصویر انتخاب شد', 'تصویر از کتابخانه روی اسلاید قرار گرفت.');
        }}
      />
    </div>
  );
};
