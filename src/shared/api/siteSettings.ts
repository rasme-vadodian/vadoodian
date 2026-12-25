import { supabase } from './supabase';
import type { HeroSlide, SiteSettings } from '../../types';
import {
  DEFAULT_SITE_SETTINGS,
  HERO_SLIDER_LIMITS,
} from '../../data/siteSettings';

/**
 * لایهٔ دادهٔ تنظیمات صفحهٔ اول منو.
 * خواندن برای همه (مشتری/ویتر/ادمین) و نوشتن فقط برای ادمین فعال مجاز است.
 */

interface DbSiteSettings {
  hero_title: string | null;
  hero_subtitle: string | null;
  hero_image_url: string | null;
  hero_autoplay: boolean | null;
  hero_interval_seconds: number | null;
  service_title: string | null;
  service_description: string | null;
  service_phone_label: string | null;
  service_phone: string | null;
  service_icon: string | null;
  instagram_url: string | null;
}

interface DbHeroSlide {
  id: string;
  image_url: string;
  title: string;
  subtitle: string;
  sort_order: number;
}

const FIELDS =
  'hero_title,hero_subtitle,hero_image_url,hero_autoplay,hero_interval_seconds,service_title,service_description,service_phone_label,service_phone,service_icon,instagram_url';

function clampInterval(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return HERO_SLIDER_LIMITS.defaultIntervalSeconds;
  return Math.min(
    HERO_SLIDER_LIMITS.maxIntervalSeconds,
    Math.max(HERO_SLIDER_LIMITS.minIntervalSeconds, Math.round(numeric))
  );
}

function mapSlide(row: DbHeroSlide): HeroSlide {
  return {
    id: row.id,
    image: row.image_url ?? '',
    title: row.title ?? '',
    subtitle: row.subtitle ?? '',
  };
}

function mapSettings(
  row: DbSiteSettings | null,
  slides: HeroSlide[]
): SiteSettings {
  if (!row) return { ...DEFAULT_SITE_SETTINGS };
  return {
    heroTitle: row.hero_title?.trim() || DEFAULT_SITE_SETTINGS.heroTitle,
    heroSubtitle: row.hero_subtitle?.trim() || DEFAULT_SITE_SETTINGS.heroSubtitle,
    heroImage: row.hero_image_url?.trim() || DEFAULT_SITE_SETTINGS.heroImage,
    heroSlides: slides,
    heroAutoplay: row.hero_autoplay !== false,
    heroIntervalSeconds: clampInterval(row.hero_interval_seconds),
    serviceTitle: row.service_title?.trim() || DEFAULT_SITE_SETTINGS.serviceTitle,
    serviceDescription:
      row.service_description?.trim() || DEFAULT_SITE_SETTINGS.serviceDescription,
    servicePhoneLabel:
      row.service_phone_label?.trim() || DEFAULT_SITE_SETTINGS.servicePhoneLabel,
    servicePhone: row.service_phone?.trim() || DEFAULT_SITE_SETTINGS.servicePhone,
    serviceIcon: row.service_icon?.trim() || DEFAULT_SITE_SETTINGS.serviceIcon,
    instagramUrl: row.instagram_url?.trim() ?? DEFAULT_SITE_SETTINGS.instagramUrl,
  };
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const [settingsResult, slidesResult] = await Promise.all([
    supabase.from('site_settings').select(FIELDS).eq('id', 1).maybeSingle(),
    supabase
      .from('hero_slides')
      .select('id,image_url,title,subtitle,sort_order')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (settingsResult.error) throw settingsResult.error;

  // اگر جدول اسلایدها هنوز ساخته نشده باشد، بنر قدیمی به‌عنوان fallback نمایش داده می‌شود.
  if (slidesResult.error) {
    console.warn(
      'خواندن اسلایدهای بنر ناموفق بود؛ بنر پیش‌فرض استفاده می‌شود.',
      slidesResult.error
    );
  }

  const slides = slidesResult.error
    ? []
    : ((slidesResult.data ?? []) as unknown as DbHeroSlide[]).map(mapSlide);

  return mapSettings(
    settingsResult.data as unknown as DbSiteSettings | null,
    slides
  );
}

/**
 * ذخیرهٔ اتمیک تنظیمات صفحهٔ اول منو به همراه اسلایدهای بنر.
 * اعتبارسنجی سمت دیتابیس در RPC انجام می‌شود و فیلدهای قدیمی بنر
 * با اسلاید اول همگام می‌شوند.
 */
export async function updateSiteSettings(settings: SiteSettings): Promise<void> {
  const slides = settings.heroSlides.map((slide) => ({
    image: slide.image.trim(),
    title: slide.title.trim(),
    subtitle: slide.subtitle.trim(),
  }));

  const { data, error } = await supabase.rpc('admin_save_site_settings', {
    p_payload: {
      autoplay: settings.heroAutoplay,
      intervalSeconds: clampInterval(settings.heroIntervalSeconds),
      slides,
      serviceTitle: settings.serviceTitle.trim(),
      serviceDescription: settings.serviceDescription.trim(),
      servicePhoneLabel: settings.servicePhoneLabel.trim(),
      servicePhone: settings.servicePhone.trim(),
      serviceIcon:
        settings.serviceIcon.trim() || DEFAULT_SITE_SETTINGS.serviceIcon,
      instagramUrl: settings.instagramUrl.trim(),
    },
  });

  if (error) throw error;

  const payload = data as { ok?: boolean; message?: string } | null;
  if (!payload?.ok) {
    throw new Error(payload?.message || 'ذخیرهٔ تنظیمات ناموفق بود.');
  }
}
