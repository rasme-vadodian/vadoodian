-- =============================================================
-- ۰۰۱۰ — ورود ویتر و باریستا فقط با کد کاربری (بدون پین)
-- اجرا: node scripts/db.mjs run supabase/migrations/0010_staff_login_code_only.sql
--
-- تابع waiter_login امضای دو آرگومانی خود را نگه می‌دارد تا نسخه‌های قدیمی
-- کلاینت که هنوز p_pin می‌فرستند هم کار کنند؛ مقدار پین نادیده گرفته می‌شود.
-- =============================================================

create or replace function public.waiter_login(p_code text, p_pin text default '')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code    text := btrim(public.normalize_digits(p_code));
  v_staff   public.staff;
  v_fails   integer;
  v_token   text;
  v_session uuid;
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'کد کاربری را وارد کنید.');
  end if;

  select count(*) into v_fails
    from public.login_attempts
   where staff_code = v_code
     and not succeeded
     and attempted_at > now() - interval '15 minutes';

  if v_fails >= 5 then
    return jsonb_build_object(
      'ok', false,
      'error', 'rate_limited',
      'message', 'تعداد تلاش‌های ناموفق زیاد است. ۱۵ دقیقه بعد دوباره امتحان کنید.'
    );
  end if;

  select * into v_staff
    from public.staff
   where code = v_code
     and role in ('waiter', 'barista')
   limit 1;

  if v_staff.id is null or not v_staff.is_active then
    insert into public.login_attempts (staff_code, succeeded)
    values (v_code, false);

    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'کد کاربری اشتباه است.');
  end if;

  insert into public.login_attempts (staff_code, succeeded)
  values (v_code, true);

  -- هر پرسنل روی یک تبلت فعال است؛ نشست قبلی بسته می‌شود.
  update public.staff_sessions
     set ended_at = now()
   where staff_id = v_staff.id
     and ended_at is null;

  insert into public.staff_sessions (staff_id)
  values (v_staff.id)
  returning id, token into v_session, v_token;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'sessionId', v_session,
    'staff', jsonb_build_object(
      'id', v_staff.id,
      'name', v_staff.full_name,
      'code', v_staff.code,
      'shift', coalesce(v_staff.shift, ''),
      'role', v_staff.role::text,
      'isAvailable', v_staff.is_available
    )
  );
end;
$$;

-- پین دیگر برای ثبت پرسنل الزامی نیست.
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
  v_role  text := case when p_role in ('waiter', 'barista') then p_role else 'waiter' end;
  v_staff public.staff;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if btrim(coalesce(p_name, '')) = '' or btrim(public.normalize_digits(p_code)) = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'نام و کد پرسنلی الزامی است.');
  end if;

  if p_id is null then
    insert into public.staff (full_name, code, role, pin_hash, shift, is_available)
    values (
      btrim(p_name),
      btrim(public.normalize_digits(p_code)),
      v_role::public.staff_role,
      case when v_pin = '' then null else extensions.crypt(v_pin, extensions.gen_salt('bf', 10)) end,
      nullif(btrim(p_shift), ''),
      true
    )
    returning * into v_staff;
  else
    update public.staff
       set full_name = btrim(p_name),
           code = btrim(public.normalize_digits(p_code)),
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
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
  end if;

  return jsonb_build_object('ok', true, 'id', v_staff.id, 'role', v_staff.role::text);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate_code', 'message', 'این کد پرسنلی قبلاً ثبت شده است.');
end;
$$;

-- دسترسی‌ها (CREATE OR REPLACE مجوزهای قبلی را حفظ می‌کند؛ اینجا صریح می‌کنیم).
revoke all on function public.waiter_login(text, text) from public;
grant execute on function public.waiter_login(text, text) to anon, authenticated;

select
  (select count(*) from public.staff where role::text in ('waiter', 'barista') and is_active) as active_staff,
  (select count(*) from public.staff where role::text in ('waiter', 'barista') and pin_hash is not null) as staff_with_old_pin;
