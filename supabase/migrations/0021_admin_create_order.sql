-- =============================================================
-- ۰۰۲۱ — افزودن فیش جدید توسط ادمین
-- اجرا: node scripts/db.mjs run supabase/migrations/0021_admin_create_order.sql
--
-- ادمین می‌تواند از پنل مدیریت فیش جدید (سفارش) ثبت کند:
--   • انتخاب میز، مهماندار (اختیاری)، روش پرداخت و وضعیت اولیه
--   • افزودن اقلام از منوی موجود یا قلم سفارشی با نام و قیمت دلخواه
--   • محاسبه ۱۰٪ حق سرویس و جمع‌ها سمت سرور
--   • وضعیت اولیه: confirmed (پیش‌فرض)، delivered یا paid
-- =============================================================

create or replace function public.admin_create_order(
  p_table_number integer,
  p_items jsonb,
  p_note text default null,
  p_waiter_id uuid default null,
  p_payment_method text default null,
  p_status text default 'confirmed'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin          public.staff;
  v_table          public.tables;
  v_session        public.table_sessions;
  v_waiter         public.staff;
  v_order          public.orders;
  v_item           jsonb;
  v_menu           public.menu_items;
  v_menu_id_text   text;
  v_menu_id        uuid;
  v_qty            integer;
  v_price          integer;
  v_name           text;
  v_ingredients    text;
  v_subtotal       integer := 0;
  v_service        integer := 0;
  v_total          integer := 0;
  v_rows           integer := 0;
  v_norm_items     jsonb := '[]'::jsonb;
  v_payment        public.payment_method := 'pos'::public.payment_method;
  v_status         text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'confirmed');
  v_waiter_id      uuid := p_waiter_id;
begin
  if not public.is_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', 'forbidden',
      'message', 'دسترسی مدیریتی ندارید.'
    );
  end if;

  select * into v_admin
    from public.staff
   where auth_user_id = auth.uid()
     and role = 'admin'
     and is_active
   limit 1;

  if v_admin.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'forbidden',
      'message', 'حساب مدیر فعال یافت نشد.'
    );
  end if;

  if p_table_number is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid',
      'message', 'شماره میز معتبر نیست.'
    );
  end if;

  select * into v_table
    from public.tables
   where number = p_table_number
     and is_active
   limit 1;

  if v_table.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'table_not_found',
      'message', 'میز انتخابی یافت نشد.'
    );
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'empty_order',
      'message', 'فیش باید حداقل یک قلم داشته باشد.'
    );
  end if;

  if v_status not in ('confirmed', 'delivered', 'paid') then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_status',
      'message', 'وضعیت اولیه انتخابی معتبر نیست.'
    );
  end if;

  -- ---------- اعتبارسنجی مهماندار ----------
  if v_waiter_id is not null then
    select * into v_waiter
      from public.staff
     where id = v_waiter_id
       and is_active
       and role in ('waiter', 'barista')
     limit 1;

    if v_waiter.id is null then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_waiter',
        'message', 'مهماندار انتخابی یافت نشد.'
      );
    end if;
  end if;

  -- ---------- اعتبارسنجی روش پرداخت ----------
  if p_payment_method is not null then
    if p_payment_method not in ('pos', 'online', 'cash') then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_payment_method',
        'message', 'روش پرداخت انتخابی معتبر نیست.'
      );
    end if;
    v_payment := p_payment_method::public.payment_method;
  end if;

  -- ---------- اعتبارسنجی اقلام و محاسبه جمع ----------
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_qty := btrim(coalesce(v_item->>'quantity', ''))::integer;
    exception
      when others then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_item',
          'message', 'تعداد یکی از اقلام فیش معتبر نیست.'
        );
    end;

    if v_qty is null or v_qty <= 0 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_item',
        'message', 'تعداد اقلام فیش باید بزرگ‌تر از صفر باشد.'
      );
    end if;

    v_menu_id_text := nullif(btrim(coalesce(v_item->>'menuItemId', '')), '');
    v_menu_id := null;
    if v_menu_id_text is not null then
      begin
        v_menu_id := v_menu_id_text::uuid;
      exception
        when others then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_item',
            'message', 'شناسه یکی از اقلام منو معتبر نیست.'
          );
      end;
    end if;

    v_menu := null;
    if v_menu_id is not null then
      select * into v_menu
        from public.menu_items
       where id = v_menu_id
       limit 1;

      if v_menu.id is null then
        return jsonb_build_object(
          'ok', false,
          'error', 'item_not_found',
          'message', 'یکی از اقلام انتخابی در منو یافت نشد.'
        );
      end if;

      v_name := v_menu.name;
      v_ingredients := v_menu.ingredients;
    else
      v_name := btrim(coalesce(v_item->>'name', ''));
      v_ingredients := nullif(btrim(coalesce(v_item->>'ingredients', '')), '');

      if v_name = '' then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_item',
          'message', 'نام قلم فیش الزامی است.'
        );
      end if;
    end if;

    if nullif(btrim(coalesce(v_item->>'unitPrice', '')), '') is not null then
      begin
        v_price := btrim(v_item->>'unitPrice')::integer;
      exception
        when others then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_item',
            'message', 'قیمت واحد یکی از اقلام فیش معتبر نیست.'
          );
      end;
    elsif v_menu_id is not null then
      v_price := v_menu.price;
    else
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_item',
        'message', 'قیمت واحد قلم فیش الزامی است.'
      );
    end if;

    if v_price is null or v_price < 0 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_item',
        'message', 'قیمت واحد اقلام نمی‌تواند منفی باشد.'
      );
    end if;

    v_subtotal := v_subtotal + (v_price * v_qty);
    v_rows := v_rows + 1;

    v_norm_items := v_norm_items || jsonb_build_object(
      'menuItemId', v_menu_id,
      'name', v_name,
      'unitPrice', v_price,
      'quantity', v_qty,
      'ingredients', v_ingredients
    );
  end loop;

  if v_rows = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'empty_order',
      'message', 'فیش باید حداقل یک قلم داشته باشد.'
    );
  end if;

  v_service := round(v_subtotal * 0.10)::integer;
  v_total := v_subtotal + v_service;

  -- ---------- نشست باز میز ----------
  select * into v_session
    from public.table_sessions
   where table_id = v_table.id
     and status = 'open'
   limit 1;

  if v_session.id is null then
    insert into public.table_sessions (table_id, opened_by, guest_token)
    values (v_table.id, v_admin.id, encode(gen_random_bytes(18), 'hex'))
    returning * into v_session;
  end if;

  update public.tables
     set status = 'active'
   where id = v_table.id
     and status = 'free';

  -- ---------- ثبت فیش ----------
  insert into public.orders (
    session_id, table_id, waiter_id, status,
    subtotal, tax, service_fee, total, note, payment_method,
    confirmed_at, delivered_at, paid_at
  ) values (
    v_session.id,
    v_table.id,
    v_waiter_id,
    v_status::public.order_status,
    v_subtotal,
    0,
    v_service,
    v_total,
    nullif(btrim(coalesce(p_note, '')), ''),
    v_payment,
    now(),
    case when v_status in ('delivered', 'paid') then now() else null end,
    case when v_status = 'paid' then now() else null end
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(v_norm_items)
  loop
    insert into public.order_items (
      order_id, menu_item_id, name, unit_price, quantity, ingredients
    ) values (
      v_order.id,
      nullif(v_item->>'menuItemId', '')::uuid,
      v_item->>'name',
      (v_item->>'unitPrice')::integer,
      (v_item->>'quantity')::integer,
      v_item->>'ingredients'
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order.id,
    'number', v_order.number,
    'total', v_order.total
  );
end;
$$;

revoke all on function public.admin_create_order(integer, jsonb, text, uuid, text, text) from public;
grant execute on function public.admin_create_order(integer, jsonb, text, uuid, text, text) to authenticated;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_create_order') as admin_create_order_functions;
