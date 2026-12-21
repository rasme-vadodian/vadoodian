-- =============================================================
-- ۰۰۱۷ — ویرایش کامل سفارش توسط ادمین
-- اجرا: node scripts/db.mjs run supabase/migrations/0017_admin_update_order.sql
--
-- ادمین می‌تواند اقلام سفارش (تعداد، قیمت واحد، حذف/افزودن)، یادداشت،
-- میز، مهماندار و روش پرداخت را ویرایش کند. جمع‌ها سمت سرور بازمحاسبه
-- می‌شوند تا از دستکاری قیمت‌ها در مرورگر جلوگیری شود.
-- وضعیت سفارش (status) با این RPC تغییر نمی‌کند.
-- =============================================================

create or replace function public.admin_update_order(
  p_order_id uuid,
  p_items jsonb,
  p_note text default null,
  p_table_number integer default null,
  p_waiter_id uuid default null,
  p_payment_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order          public.orders;
  v_table          public.tables;
  v_waiter         public.staff;
  v_admin          public.staff;
  v_session        public.table_sessions;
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
  v_payment        public.payment_method;
  v_waiter_id      uuid;
  v_table_id       uuid;
  v_session_id     uuid;
begin
  if not public.is_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', 'forbidden',
      'message', 'دسترسی مدیریتی ندارید.'
    );
  end if;

  if p_order_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid',
      'message', 'شناسهٔ سفارش معتبر نیست.'
    );
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
   for update;

  if v_order.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'not_found',
      'message', 'سفارش مورد نظر یافت نشد.'
    );
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'empty_order',
      'message', 'سفارش باید حداقل یک قلم داشته باشد.'
    );
  end if;

  -- ---------- اعتبارسنجی میز ----------
  v_table_id := v_order.table_id;
  v_session_id := v_order.session_id;

  if p_table_number is not null then
    select * into v_table
      from public.tables
     where number = p_table_number
     limit 1;

    if v_table.id is null then
      return jsonb_build_object(
        'ok', false,
        'error', 'table_not_found',
        'message', 'میز انتخابی یافت نشد.'
      );
    end if;

    if v_table.id <> v_order.table_id then
      select * into v_session
        from public.table_sessions
       where table_id = v_table.id
         and status = 'open'
       limit 1;

      if v_session.id is null then
        select * into v_admin
          from public.staff
         where auth_user_id = auth.uid()
         limit 1;

        insert into public.table_sessions (table_id, opened_by, guest_token)
        values (v_table.id, v_admin.id, encode(gen_random_bytes(18), 'hex'))
        returning * into v_session;

        update public.tables
           set status = 'active'
         where id = v_table.id
           and status = 'free';
      end if;

      v_table_id := v_table.id;
      v_session_id := v_session.id;
    end if;
  end if;

  -- ---------- اعتبارسنجی مهماندار ----------
  v_waiter_id := p_waiter_id;
  if v_waiter_id is not null then
    select * into v_waiter
      from public.staff
     where id = v_waiter_id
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
  v_payment := v_order.payment_method;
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
          'message', 'تعداد یکی از اقلام سفارش معتبر نیست.'
        );
    end;

    if v_qty is null or v_qty <= 0 then
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_item',
        'message', 'تعداد اقلام سفارش باید بزرگ‌تر از صفر باشد.'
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
          'message', 'نام قلم سفارش الزامی است.'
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
            'message', 'قیمت واحد یکی از اقلام سفارش معتبر نیست.'
          );
      end;
    elsif v_menu_id is not null then
      v_price := v_menu.price;
    else
      return jsonb_build_object(
        'ok', false,
        'error', 'invalid_item',
        'message', 'قیمت واحد قلم سفارش الزامی است.'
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
      'message', 'سفارش باید حداقل یک قلم داشته باشد.'
    );
  end if;

  v_service := round(v_subtotal * 0.10)::integer;
  v_total := v_subtotal + v_service;

  -- ---------- به‌روزرسانی سفارش ----------
  update public.orders
     set session_id = v_session_id,
         table_id = v_table_id,
         waiter_id = v_waiter_id,
         note = nullif(btrim(coalesce(p_note, '')), ''),
         payment_method = v_payment,
         subtotal = v_subtotal,
         tax = 0,
         service_fee = v_service,
         total = v_total
   where id = p_order_id;

  delete from public.order_items
   where order_id = p_order_id;

  for v_item in select * from jsonb_array_elements(v_norm_items)
  loop
    insert into public.order_items (
      order_id, menu_item_id, name, unit_price, quantity, ingredients
    ) values (
      p_order_id,
      nullif(v_item->>'menuItemId', '')::uuid,
      v_item->>'name',
      (v_item->>'unitPrice')::integer,
      (v_item->>'quantity')::integer,
      v_item->>'ingredients'
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'orderId', p_order_id,
    'total', v_total
  );
end;
$$;

revoke all on function public.admin_update_order(uuid, jsonb, text, integer, uuid, text) from public;
grant execute on function public.admin_update_order(uuid, jsonb, text, integer, uuid, text) to authenticated;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_update_order') as admin_update_order_functions;
