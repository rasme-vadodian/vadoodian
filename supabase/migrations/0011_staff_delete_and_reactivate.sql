-- =============================================================
-- ۰۰۱۱ — حذف پرسنل و افزودن دوبارهٔ کد پرسنلی حذف‌شده
-- اجرا: node scripts/db.mjs run supabase/migrations/0011_staff_delete_and_reactivate.sql
--
-- پرسنل حذف نمی‌شود و فقط غیرفعال می‌ماند تا سابقهٔ سفارش‌ها حفظ شود.
-- این مایگریشن:
--   ۱) اگر شناسهٔ پرسنل پیدا نشود، به‌جای ok=true خطای not_found برمی‌گرداند.
--   ۲) هنگام ثبت پرسنل جدید، اگر همان کد پرسنلی قبلاً حذف شده باشد،
--      همان رکورد دوباره فعال می‌شود (به‌جای خطای duplicate_code).
-- =============================================================

create or replace function public.admin_delete_waiter(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rows integer;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'message', 'دسترسی مدیریتی ندارید.');
  end if;

  -- حذف فیزیکی ممکن است به سفارش‌های قبلی آسیب بزند؛ غیرفعال می‌کنیم.
  update public.staff
     set is_active = false,
         is_available = false
   where id = p_id
     and role in ('waiter', 'barista');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'پرسنل مورد نظر یافت نشد.');
  end if;

  update public.staff_sessions
     set ended_at = now()
   where staff_id = p_id
     and ended_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_upsert_staff(
  p_id uuid,
  p_name text,
  p_code text,
  p_pin text,
  p_shift text,
  p_role text default 'waiter'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_pin   text := btrim(public.normalize_digits(p_pin));
  v_code  text := btrim(public.normalize_digits(p_code));
  v_role  text := case when p_role in ('waiter', 'barista') then p_role else 'waiter' end;
  v_staff public.staff;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'message', 'دسترسی مدیریتی ندارید.');
  end if;

  if btrim(coalesce(p_name, '')) = '' or v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'نام و کد پرسنلی الزامی است.');
  end if;

  if p_id is null then
    -- اگر همین کد قبلاً ثبت و بعد حذف شده باشد، همان رکورد را دوباره فعال می‌کنیم.
    select * into v_staff
      from public.staff
     where code = v_code
       and role in ('waiter', 'barista')
     limit 1;

    if v_staff.id is not null then
      if v_staff.is_active then
        return jsonb_build_object(
          'ok', false,
          'error', 'duplicate_code',
          'message', 'این کد پرسنلی قبلاً ثبت شده است.'
        );
      end if;

      update public.staff
         set full_name = btrim(p_name),
             role = v_role::public.staff_role,
             shift = nullif(btrim(p_shift), ''),
             is_active = true,
             is_available = true,
             pin_hash = case
               when v_pin = '' then pin_hash
               else extensions.crypt(v_pin, extensions.gen_salt('bf', 10))
             end
       where id = v_staff.id
      returning * into v_staff;
    else
      insert into public.staff (full_name, code, role, pin_hash, shift, is_available)
      values (
        btrim(p_name),
        v_code,
        v_role::public.staff_role,
        case when v_pin = '' then null else extensions.crypt(v_pin, extensions.gen_salt('bf', 10)) end,
        nullif(btrim(p_shift), ''),
        true
      )
      returning * into v_staff;
    end if;
  else
    update public.staff
       set full_name = btrim(p_name),
           code = v_code,
           shift = nullif(btrim(p_shift), ''),
           role = v_role::public.staff_role,
           is_active = true,
           is_available = true,
           pin_hash = case
             when v_pin = '' then pin_hash
             else extensions.crypt(v_pin, extensions.gen_salt('bf', 10))
           end
     where id = p_id
       and role in ('waiter', 'barista')
    returning * into v_staff;

    if v_staff.id is null then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'پرسنل مورد نظر یافت نشد.');
    end if;
  end if;

  return jsonb_build_object('ok', true, 'id', v_staff.id, 'role', v_staff.role::text);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate_code', 'message', 'این کد پرسنلی قبلاً ثبت شده است.');
end;
$$;

-- CREATE OR REPLACE مجوزهای قبلی را حفظ می‌کند؛ اینجا صریح می‌کنیم.
revoke all on function public.admin_delete_waiter(uuid) from public;
revoke all on function public.admin_upsert_staff(uuid, text, text, text, text, text) from public;
grant execute on function public.admin_delete_waiter(uuid) to authenticated;
grant execute on function public.admin_upsert_staff(uuid, text, text, text, text, text) to authenticated;

select count(*) as active_staff
  from public.staff
 where role::text in ('waiter', 'barista') and is_active;
