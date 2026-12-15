-- =============================================================
-- ۰۰۱۲ — کتابخانهٔ رسانه (ثبت تصاویر آپلودشده)
-- اجرا: node scripts/db.mjs run supabase/migrations/0012_media_assets.sql
-- =============================================================

create table if not exists public.media_assets (
  id            uuid primary key default gen_random_uuid(),
  object_key    text        not null unique,   -- کلید شیء در آبجکت‌استورج
  public_url    text        not null,          -- آدرس عمومی تصویر
  size_bytes    bigint      not null check (size_bytes >= 0),
  mime_type     text        not null,
  original_name text,
  sha256        text,
  uploaded_by   uuid references public.staff (id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists media_assets_created_idx
  on public.media_assets (created_at desc);

-- RLS: فقط ادمین فعال. خواندن عمومی لازم نیست چون تصاویر مستقیم از S3 سرو می‌شوند.
alter table public.media_assets enable row level security;

drop policy if exists media_assets_admin_all on public.media_assets;
create policy media_assets_admin_all on public.media_assets
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on public.media_assets to authenticated;

-- گزارش
select
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'media_assets') as media_table,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'media_assets') as media_policies;
