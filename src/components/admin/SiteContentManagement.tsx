import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { SiteSettings } from '../../types';
import { SERVICE_ICON_OPTIONS } from '../../data/siteSettings';
import { uploadSiteImage } from '../../shared/api/uploads';
import { toTelHref } from '../../shared/phone';
import { MediaPickerModal } from './MediaPickerModal';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/**
 * مدیریت محتوای صفحهٔ اول منوی مشتری:
 * بنر معرفی + کارت سفارش با مهماندار.
 */
export const SiteContentManagement: React.FC = () => {
  const { siteSettings, saveSiteSettings, showToast, toPersianDigits } = useApp();

  const [draft, setDraft] = useState<SiteSettings>(siteSettings);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(siteSettings);
  }, [siteSettings]);

  const update = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageFile = async (file?: File) => {
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast('فرمت نامجاز', 'فقط تصویر JPG، PNG یا WebP قابل آپلود است.');
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      showToast('حجم زیاد', 'حجم تصویر باید حداکثر ۳ مگابایت باشد.');
      return;
    }

    setUploading(true);
    try {
      const url = await uploadSiteImage(file);
      update('heroImage', url);
      showToast('آپلود شد', 'تصویر بنر با موفقیت آپلود شد.');
    } catch (error) {
      showToast(
        'خطا در آپلود',
        error instanceof Error ? error.message : 'آپلود تصویر ناموفق بود.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (!draft.heroTitle.trim()) {
      showToast('عنوان الزامی است', 'عنوان بنر نمی‌تواند خالی باشد.');
      return;
    }

    setSaving(true);
    await saveSiteSettings(draft);
    setSaving(false);
  };

  const telHref = toTelHref(draft.servicePhone);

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
              متن و تصویر بنر معرفی و کارت سفارش با مهماندار را ویرایش کنید.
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
          {/* Hero banner */}
          <section className="bg-white p-6 rounded-2xl shadow-xs border border-[#EADBCE] flex flex-col gap-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EADBCE]">
              <div className="flex items-center gap-2 text-[#002252]">
                <span className="material-symbols-outlined text-2xl text-[#BD8655]">
                  image
                </span>
                <h2 className="text-xl font-bold">بنر معرفی بالای منو</h2>
              </div>
              <span className="text-xs text-[#6E6B67]">در همهٔ میزها یکسان است</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-base font-bold text-[#1E1B18]">عنوان بنر</label>
              <input
                type="text"
                value={draft.heroTitle}
                onChange={(e) => update('heroTitle', e.target.value)}
                maxLength={90}
                placeholder="مثال: کافه و موزه تاریخی ودودیان"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-lg text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all font-bold"
              />
              <span className="text-xs text-[#6E6B67]">
                {toPersianDigits(draft.heroTitle.length)} از ۹۰ کاراکتر
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-base font-bold text-[#1E1B18]">زیرعنوان بنر</label>
              <input
                type="text"
                value={draft.heroSubtitle}
                onChange={(e) => update('heroSubtitle', e.target.value)}
                maxLength={160}
                placeholder="مثال: روایت اصالت، طعم و تاریخ در قلب عمارت ناصری"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] transition-all"
              />
              <span className="text-xs text-[#6E6B67]">
                {toPersianDigits(draft.heroSubtitle.length)} از ۱۶۰ کاراکتر
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="text-base font-bold text-[#1E1B18]">تصویر بنر</label>
                <span className="text-xs text-[#6E6B67]">
                  JPG / PNG / WebP — حداکثر ۳ مگابایت
                </span>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-[#EADBCE] bg-[#FAF2EC] aspect-[16/7] group">
                {draft.heroImage ? (
                  <img
                    src={draft.heroImage}
                    alt={draft.heroTitle}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#6E6B67] text-sm">
                    هنوز تصویری انتخاب نشده است.
                  </div>
                )}
                <div className="absolute inset-0 bg-[#002252]/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="px-4 py-2 rounded-xl bg-white text-[#002252] text-sm font-bold flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-lg">upload</span>
                    <span>{uploading ? 'در حال آپلود...' : 'تغییر تصویر'}</span>
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleImageFile(e.target.files?.[0])}
              />

              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="px-4 py-2.5 rounded-xl bg-[#FAF2EC] hover:bg-[#EADBCE] text-[#002252] font-bold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-lg text-[#835428]">
                    add_photo_alternate
                  </span>
                  <span>{uploading ? 'در حال آپلود...' : 'آپلود عکس جدید'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaPickerOpen(true)}
                  disabled={uploading}
                  className="px-4 py-2.5 rounded-xl bg-[#FAF2EC] hover:bg-[#EADBCE] text-[#002252] font-bold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-lg text-[#835428]">
                    photo_library
                  </span>
                  <span>انتخاب از کتابخانه</span>
                </button>
                <span className="text-xs text-[#6E6B67]">
                  نام فایل به‌صورت خودکار و تصادفی ساخته می‌شود.
                </span>
              </div>

              <div className="flex flex-col gap-1 mt-1">
                <label className="text-xs font-bold text-[#6E6B67]">
                  یا نشانی تصویر (اختیاری)
                </label>
                <input
                  type="text"
                  value={draft.heroImage}
                  onChange={(e) => update('heroImage', e.target.value)}
                  placeholder="https://..."
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-xs text-left font-mono outline-none focus:bg-white focus:border-[#002252] transition-all"
                />
              </div>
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
                    {draft.heroTitle || 'عنوان بنر'}
                  </span>
                  <span className="text-[11px] text-[#835428] font-bold mt-0.5">
                    میز ۳
                  </span>
                </div>
              </div>

              {/* Hero */}
              <div className="relative mt-3 overflow-hidden rounded-2xl bg-[#002252] min-h-[130px] flex flex-col justify-end p-3 border border-[#BD8655]/40">
                {draft.heroImage && (
                  <img
                    src={draft.heroImage}
                    alt={draft.heroTitle}
                    className="absolute inset-0 w-full h-full object-cover opacity-60"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#002252] via-[#002252]/60 to-transparent"></div>
                <div className="relative z-10 flex flex-col gap-1">
                  <h2 className="text-lg font-bold text-white drop-shadow-sm leading-snug">
                    {draft.heroTitle || 'عنوان بنر'}
                  </h2>
                  <p className="text-[11px] text-[#FFDCC1] drop-shadow-xs leading-relaxed">
                    {draft.heroSubtitle || 'زیرعنوان بنر'}
                  </p>
                </div>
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
        title="انتخاب تصویر بنر از کتابخانه"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(asset) => {
          update('heroImage', asset.url);
          showToast('تصویر انتخاب شد', 'تصویر از کتابخانه روی بنر قرار گرفت.');
        }}
      />
    </div>
  );
};
