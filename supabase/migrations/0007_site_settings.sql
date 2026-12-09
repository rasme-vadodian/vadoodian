-- =============================================================
-- ۰۰۰۷ — تنظیمات محتوای صفحهٔ اول منوی مشتری
-- اجرا: node scripts/db.mjs run supabase/migrations/0007_site_settings.sql
-- =============================================================

create table if not exists public.site_settings (
  id                   integer primary key default 1 check (id = 1),
  hero_title           text not null default 'کافه و موزه تاریخی ودودیان',
  hero_subtitle        text not null default 'روایت اصالت، طعم و تاریخ در قلب عمارت ناصری',
  hero_image_url       text not null default '',
  service_title        text not null default 'سفارش با مهماندار سر میز',
  service_description  text not null default 'برای ثبت سفارش، دکمه «فراخوانی مهماندار» را لمس کنید. مهماندار با تبلت سفارش شما را ثبت می‌کند و فیش در همان لحظه برای مدیریت ارسال می‌شود.',
  service_phone_label  text not null default 'هماهنگی اختصاصی رویداد:',
  service_phone        text not null default '۰۲۱-۳۳۹۰۰۰۰۰',
  service_icon         text not null default 'room_service',
  updated_at           timestamptz not null default now()
);

insert into public.site_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.site_settings enable row level security;

-- خواندن عمومی برای منوی مشتری
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated
  using (true);

-- نوشتن فقط برای ادمین فعال
drop policy if exists site_settings_admin_write on public.site_settings;
create policy site_settings_admin_write on public.site_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;
