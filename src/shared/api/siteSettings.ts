import { supabase } from './supabase';
import type { SiteSettings } from '../../types';
import { DEFAULT_SITE_SETTINGS } from '../../data/siteSettings';

/**
 * لایهٔ دادهٔ تنظیمات صفحهٔ اول منو.
 * خواندن برای همه (مشتری/ویتر/ادمین) و نوشتن فقط برای ادمین فعال مجاز است.
 */

interface DbSiteSettings {
  hero_title: string | null;
  hero_subtitle: string | null;
  hero_image_url: string | null;
  service_title: string | null;
  service_description: string | null;
  service_phone_label: string | null;
  service_phone: string | null;
  service_icon: string | null;
}

const FIELDS =
  'hero_title,hero_subtitle,hero_image_url,service_title,service_description,service_phone_label,service_phone,service_icon';

function mapSettings(row: DbSiteSettings | null): SiteSettings {
  if (!row) return { ...DEFAULT_SITE_SETTINGS };
  return {
    heroTitle: row.hero_title?.trim() || DEFAULT_SITE_SETTINGS.heroTitle,
    heroSubtitle: row.hero_subtitle?.trim() || DEFAULT_SITE_SETTINGS.heroSubtitle,
    heroImage: row.hero_image_url?.trim() || DEFAULT_SITE_SETTINGS.heroImage,
    serviceTitle: row.service_title?.trim() || DEFAULT_SITE_SETTINGS.serviceTitle,
    serviceDescription:
      row.service_description?.trim() || DEFAULT_SITE_SETTINGS.serviceDescription,
    servicePhoneLabel:
      row.service_phone_label?.trim() || DEFAULT_SITE_SETTINGS.servicePhoneLabel,
    servicePhone: row.service_phone?.trim() || DEFAULT_SITE_SETTINGS.servicePhone,
    serviceIcon: row.service_icon?.trim() || DEFAULT_SITE_SETTINGS.serviceIcon,
  };
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const { data, error } = await supabase
    .from('site_settings')
    .select(FIELDS)
    .eq('id', 1)
    .maybeSingle();

  if (error) throw error;
  return mapSettings(data as DbSiteSettings | null);
}

export async function updateSiteSettings(settings: SiteSettings): Promise<void> {
  const { error } = await supabase
    .from('site_settings')
    .update({
      hero_title: settings.heroTitle.trim(),
      hero_subtitle: settings.heroSubtitle.trim(),
      hero_image_url: settings.heroImage.trim(),
      service_title: settings.serviceTitle.trim(),
      service_description: settings.serviceDescription.trim(),
      service_phone_label: settings.servicePhoneLabel.trim(),
      service_phone: settings.servicePhone.trim(),
      service_icon: settings.serviceIcon.trim() || DEFAULT_SITE_SETTINGS.serviceIcon,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);

  if (error) throw error;
}
