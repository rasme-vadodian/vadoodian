-- =============================================================
-- ۰۰۱۳ — رفع خطای «این شماره میز قبلاً ثبت شده است» پس از حذف میز
-- اجرا: node scripts/db.mjs run supabase/migrations/0013_fix_table_delete_readd.sql
--
-- میزها به‌جای حذف فیزیکی غیرفعال می‌شوند تا سابقهٔ سفارش‌ها حفظ شود؛
-- بنابراین شمارهٔ میز حذف‌شده در جدول باقی می‌ماند و ثبت دوبارهٔ آن با
-- خطای duplicate_table روبه‌رو می‌شد. این مایگریشن:
--   ۱) اگر شمارهٔ میز متعلق به میز غیرفعال باشد، همان رکورد را دوباره فعال
--      می‌کند و توکن QR تازه‌ای برای آن می‌سازد.
--   ۲) فقط اگر میز فعالی با همان شماره وجود داشته باشد خطای تکراری می‌دهد.
--   ۳) هنگام حذف میز، نشست‌های باز آن میز را می‌بندد.
-- =============================================================

create or replace function public.admin_add_table(p_number integer, p_capacity integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_table public.tables;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'message', 'دسترسی مدیریتی ندارید.');
  end if;

  if p_number is null or p_number < 1 then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'شماره میز معتبر نیست.');
  end if;

  select * into v_table
    from public.tables
   where number = p_number
   for update;

  if v_table.id is not null then
    if v_table.is_active then
      return jsonb_build_object(
        'ok', false,
        'error', 'duplicate_table',
        'message', 'این شماره میز قبلاً ثبت شده است.'
      );
    end if;

    -- میز حذف‌شده: همان رکورد دوباره فعال می‌شود تا سابقهٔ سفارش‌ها حفظ شود.
    -- توکن QR تازه است تا QR قدیمیِ میز حذف‌شده دیگر کار نکند.
    update public.table_sessions
       set status = 'closed',
           closed_at = now()
     where table_id = v_table.id
       and status = 'open';

    update public.tables
       set capacity = greatest(1, p_capacity),
           qr_token = encode(gen_random_bytes(9), 'hex'),
           status = 'free',
           is_active = true,
           created_at = now()
     where id = v_table.id
    returning * into v_table;
  else
    insert into public.tables (number, capacity)
    values (p_number, greatest(1, p_capacity))
    returning * into v_table;
  end if;

  return jsonb_build_object('ok', true, 'id', v_table.id, 'number', v_table.number, 'qrToken', v_table.qr_token);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate_table', 'message', 'این شماره میز قبلاً ثبت شده است.');
end;
$$;

create or replace function public.admin_delete_table(p_number integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_table public.tables;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'message', 'دسترسی مدیریتی ندارید.');
  end if;

  select * into v_table
    from public.tables
   where number = p_number
     and is_active
   for update;

  if v_table.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'میز مورد نظر یافت نشد.');
  end if;

  update public.table_sessions
     set status = 'closed',
         closed_at = now()
   where table_id = v_table.id
     and status = 'open';

  update public.tables
     set is_active = false,
         status = 'free'
   where id = v_table.id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_add_table(integer, integer) from public;
revoke all on function public.admin_delete_table(integer) from public;
grant execute on function public.admin_add_table(integer, integer) to authenticated;
grant execute on function public.admin_delete_table(integer) to authenticated;
