-- =============================================================
-- ۰۰۰۸ — اشتراک‌های اعلان_push (PWA)
-- اجرا: node scripts/db.mjs run supabase/migrations/0008_push_subscriptions.sql
--
-- فقط سرور Node با اتصال مستقیم دیتابیس به این جدول دسترسی دارد؛
-- کلاینت‌ها از طریق API سرور مشترک می‌شوند.
-- =============================================================

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  endpoint      text not null unique,
  subscription  jsonb not null,
  staff_id      uuid null,
  role          text not null default 'waiter' check (role in ('waiter', 'barista')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists push_subscriptions_role_idx
  on public.push_subscriptions (role);
create index if not exists push_subscriptions_staff_idx
  on public.push_subscriptions (staff_id);

alter table public.push_subscriptions enable row level security;

-- هیچ دسترسی مستقیمی برای anon/authenticated لازم نیست.
revoke all on public.push_subscriptions from anon, authenticated;
