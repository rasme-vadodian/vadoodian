import type { SiteSettings } from '../types';

/**
 * مقادیر پیش‌فرض صفحهٔ اول منو.
 * تا وقتی ادمین چیزی ذخیره نکرده یا دیتابیس در دسترس نیست، همین‌ها نمایش داده می‌شوند.
 */
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  heroTitle: 'کافه و موزه تاریخی ودودیان',
  heroSubtitle: 'روایت اصالت، طعم و تاریخ در قلب عمارت ناصری',
  heroImage:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuDMIHstEoQxoqAqHzlXU9Ad7n4tpE7GynBLNrkvoCeo7qcO9N5cxFZErEO0GevyuQuZd8QlrlcJXrfCTG1NJYazU4sZuQkUmLf_GQbJo1e7fjxWIZDkmTcRcr7IRNdwS25n73CO-8bJtTEkZYOwa2FRvZ3JHSjf5DhDDIhpmP8zZ5ZV7FpoPc8VYoH97P7bnTqPf-pb_VuQqJpdlYLhHG7WqaMOtR4eOKOvthXuurRKMm1Lxv3e4kojfg',
  serviceTitle: 'سفارش با مهماندار سر میز',
  serviceDescription:
    'برای ثبت سفارش، دکمه «فراخوانی مهماندار» را لمس کنید. مهماندار با تبلت سفارش شما را ثبت می‌کند و فیش در همان لحظه برای مدیریت ارسال می‌شود.',
  servicePhoneLabel: 'هماهنگی اختصاصی رویداد:',
  servicePhone: '۰۲۱-۳۳۹۰۰۰۰۰',
  serviceIcon: 'room_service',
};

/** آیکون‌های آماده برای کارت مهماندار. */
export const SERVICE_ICON_OPTIONS = [
  { name: 'room_service', label: 'سرویس میز' },
  { name: 'notifications_active', label: 'فراخوان' },
  { name: 'support_agent', label: 'پشتیبانی' },
  { name: 'local_cafe', label: 'کافه' },
  { name: 'restaurant', label: 'رستوران' },
  { name: 'table_restaurant', label: 'میز' },
  { name: 'concierge', label: 'میز پذیرش' },
  { name: 'celebration', label: 'رویداد' },
  { name: 'cake', label: 'کیک' },
  { name: 'local_dining', label: 'غذا' },
  { name: 'menu_book', label: 'منو' },
  { name: 'wine_bar', label: 'نوشیدنی' },
];
