-- =============================================================
-- ۰۰۲۲ — ویرایش اقلام فیش توسط ویتر قبل از بستن فیش
-- اجرا: node scripts/db.mjs run supabase/migrations/0022_waiter_update_order.sql
--
-- ۱) waiter_update_order:
--    ویتر ثبت‌کننده یا ویتر اختصاص‌یافته می‌تواند اقلام فیش را تا قبل از
--    بستن (وضعیت‌های paid/cancelled نه) کم و زیاد کند؛ اقلام منو با قیمت
--    دیتابیس محاسبه می‌شوند و افزودن قلم با قیمت دلخواه فقط با حفظ اقلام
--    سفارشی قبلی همان فیش ممکن است. جمع‌ها و حق سرویس سمت سرور بازمحاسبه
--    می‌شوند و وضعیت فیش تغییر نمی‌کند.
-- ۲) waiter_state:
--    شناسهٔ قلم منو (menuItemId) در اقلام سفارش‌های جاری و سابقه برگردانده
--    می‌شود تا پنل ویتر بتواند اقلام فیش را برای ویرایش تشخیص دهد.
-- =============================================================

create or replace function public.waiter_update_order(
  p_token text,
  p_order_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff          uuid := public.staff_id_from_token(p_token);
  v_order          public.orders;
  v_item           jsonb;
  v_menu           public.menu_items;
  v_custom         public.order_items;
  v_menu_id_text   text;
  v_menu_id        uuid;
  v_qty            integer;
  v_price          integer;
  v_name           text;
  v_ingredients    text;
  v_rows           integer := 0;
  v_subtotal       integer := 0;
  v_service        integer := 0;
  v_norm_items     jsonb := '[]'::jsonb;
  v_existing       boolean := false;
begin
  if v_staff is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'unauthorized',
      'message', 'نشست شما معتبر نیست. دوباره وارد شوید.'
    );
  end if;

  if p_order_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid',
      'message', 'شناسهٔ فیش معتبر نیست.'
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
      'message', 'فیش مورد نظر یافت نشد.'
    );
  end if;

  if v_order.waiter_id is distinct from v_staff
     and v_order.assigned_waiter_id is distinct from v_staff then
    return jsonb_build_object(
      'ok', false,
      'error', 'forbidden',
      'message', 'ویرایش این فیش برای شما مجاز نیست.'
    );
  end if;

  if v_order.status::text in ('paid', 'cancelled') then
    return jsonb_build_object(
      'ok', false,
      'error', 'order_closed',
      'message', 'این فیش بسته یا لغو شده و قابل ویرایش نیست.'
    );
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'empty_order',
      'message', 'فیش باید حداقل یک قلم داشته باشد.'
    );
  end if;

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

      select exists (
        select 1
          from public.order_items oi
         where oi.order_id = p_order_id
           and oi.menu_item_id = v_menu_id
      ) into v_existing;

      -- قلم جدید باید موجود باشد؛ قلمی که از قبل روی فیش بوده حتی اگر
      -- الان ناموجود شده باشد قابل حفظ یا کاهش است.
      if not v_existing and not v_menu.is_available then
        return jsonb_build_object(
          'ok', false,
          'error', 'item_unavailable',
          'message', 'یکی از اقلام انتخابی در حال حاضر موجود نیست.'
        );
      end if;

      v_name := v_menu.name;
      v_price := v_menu.price;
      v_ingredients := v_menu.ingredients;
    else
      -- اقلام سفارشی (خارج از منو) فقط در همان فیش و بدون تغییر نام/قیمت
      -- قابل حفظ هستند؛ ویتر نمی‌تواند قلم یا قیمت دلخواه اضافه کند.
      v_name := btrim(coalesce(v_item->>'name', ''));
      begin
        v_price := btrim(coalesce(v_item->>'unitPrice', ''))::integer;
      exception
        when others then
          return jsonb_build_object(
            'ok', false,
            'error', 'invalid_item',
            'message', 'قیمت واحد یکی از اقلام فیش معتبر نیست.'
          );
      end;

      if v_name = '' or v_price is null or v_price < 0 then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_item',
          'message', 'اطلاعات یکی از اقلام فیش معتبر نیست.'
        );
      end if;

      select oi.* into v_custom
        from public.order_items oi
       where oi.order_id = p_order_id
         and oi.menu_item_id is null
         and btrim(oi.name) = v_name
         and oi.unit_price = v_price
       limit 1;

      if v_custom.id is null then
        return jsonb_build_object(
          'ok', false,
          'error', 'invalid_item',
          'message', 'افزودن قلم با قیمت دلخواه فقط توسط مدیر مجاز است.'
        );
      end if;

      v_ingredients := v_custom.ingredients;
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

  update public.orders
     set subtotal = v_subtotal,
         tax = 0,
         service_fee = v_service,
         total = v_subtotal + v_service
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
    'total', v_subtotal + v_service
  );
end;
$$;

create or replace function public.waiter_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
  v_today date := (now() at time zone 'Asia/Tehran')::date;
begin
  select * into v_staff from public.waiter_from_token(p_token) limit 1;

  if v_staff.staff_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  -- پاک‌سازی روزانه: فراخوان‌های حل‌نشدهٔ روزهای قبل منقضی می‌شوند.
  update public.guest_requests
     set status = 'expired'
   where status in ('pending', 'seen', 'accepted')
     and resolved_at is null
     and (created_at at time zone 'Asia/Tehran')::date < v_today;

  return jsonb_build_object(
    'ok', true,
    'staff', jsonb_build_object(
      'id', v_staff.staff_id,
      'name', v_staff.full_name,
      'code', v_staff.code,
      'shift', coalesce(v_staff.shift, '')
    ),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.number,
        'dbId', t.id,
        'number', t.number,
        'capacity', t.capacity,
        'status', t.status
      ) order by t.number)
      from public.tables t
      where t.is_active
    ), '[]'::jsonb),
    'calls', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', gr.id,
        'tableNumber', t.number,
        'tableName', 'میز ' || t.number,
        'type', gr.type,
        'status', gr.status,
        'createdAt', gr.created_at,
        'note', gr.note
      ) order by gr.created_at)
      from public.guest_requests gr
      join public.tables t on t.id = gr.table_id
      where gr.status in ('pending', 'seen', 'accepted')
        and gr.resolved_at is null
        and (gr.created_at at time zone 'Asia/Tehran')::date = v_today
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'number', o.number,
        'status', o.status,
        'subtotal', o.subtotal,
        'tax', o.tax,
        'serviceFee', o.service_fee,
        'total', o.total,
        'note', o.note,
        'createdAt', o.created_at,
        'tableNumber', t.number,
        'waiterName', coalesce(st.full_name, ''),
        'waiterCode', coalesce(st.code, ''),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'menuItemId', oi.menu_item_id,
            'name', oi.name,
            'quantity', oi.quantity,
            'unitPrice', oi.unit_price,
            'ingredients', oi.ingredients
          ) order by oi.name)
          from public.order_items oi
          where oi.order_id = o.id
        ), '[]'::jsonb)
      ) order by o.created_at desc)
      from public.orders o
      join public.tables t on t.id = o.table_id
      left join public.staff st on st.id = o.waiter_id
      where o.status in ('sent_to_admin', 'confirmed', 'in_preparation', 'preparing', 'ready')
        and (o.waiter_id = v_staff.staff_id or o.assigned_waiter_id = v_staff.staff_id)
        and (o.created_at at time zone 'Asia/Tehran')::date = v_today
    ), '[]'::jsonb),
    'historyOrders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'number', o.number,
        'status', o.status,
        'subtotal', o.subtotal,
        'tax', o.tax,
        'serviceFee', o.service_fee,
        'total', o.total,
        'note', o.note,
        'createdAt', o.created_at,
        'tableNumber', t.number,
        'waiterName', coalesce(st.full_name, ''),
        'waiterCode', coalesce(st.code, ''),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'menuItemId', oi.menu_item_id,
            'name', oi.name,
            'quantity', oi.quantity,
            'unitPrice', oi.unit_price,
            'ingredients', oi.ingredients
          ) order by oi.name)
          from public.order_items oi
          where oi.order_id = o.id
        ), '[]'::jsonb)
      ) order by o.created_at desc)
      from public.orders o
      join public.tables t on t.id = o.table_id
      left join public.staff st on st.id = o.waiter_id
      where o.status in ('delivered', 'paid')
        and (o.waiter_id = v_staff.staff_id or o.assigned_waiter_id = v_staff.staff_id)
        and (o.created_at at time zone 'Asia/Tehran')::date between v_today - 4 and v_today
    ), '[]'::jsonb),
    'stats', jsonb_build_object(
      'todayOrders', (
        select count(*) from public.orders o
         where o.waiter_id = v_staff.staff_id
           and (o.created_at at time zone 'Asia/Tehran')::date = v_today
      ),
      'monthOrders', (
        select count(*) from public.orders o
         where o.waiter_id = v_staff.staff_id
           and date_trunc('month', o.created_at at time zone 'Asia/Tehran')
             = date_trunc('month', now() at time zone 'Asia/Tehran')
      ),
      'totalSales', (
        select coalesce(sum(o.total), 0) from public.orders o
         where o.waiter_id = v_staff.staff_id
           and o.status <> 'cancelled'
      )
    )
  );
end;
$$;

revoke all on function public.waiter_update_order(text, uuid, jsonb) from public;
revoke all on function public.waiter_state(text) from public;
grant execute on function public.waiter_update_order(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.waiter_state(text) to anon, authenticated;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'waiter_update_order') as waiter_update_order_functions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'waiter_state') as waiter_state_functions;
