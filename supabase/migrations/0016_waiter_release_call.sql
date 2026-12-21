-- =============================================================
-- ۰۰۱۶ — جلوگیری از پاک شدن فراخوان هنگام خروج اشتباه از صفحه سفارش
-- اجرا: node scripts/db.mjs run supabase/migrations/0016_waiter_release_call.sql
--
-- ۱) تابع waiter_release_call: فراخوانی که ویتر پذیرفته ولی هنوز سفارشی
--    ثبت نکرده را در صورت خروج از صفحه سفارش به وضعیت pending برمی‌گرداند.
-- ۲) waiter_state: فراخوان‌های accepted را هم برمی‌گرداند تا اگر ویتر
--    ناگهان از صفحه خارج شد یا صفحه رفرش شد، فراخوان از صف حذف نشود.
-- ۳) waiter_create_order: فراخوان‌های accepted هم با ثبت سفارش بسته شوند.
-- =============================================================

create or replace function public.waiter_release_call(p_token text, p_call_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff uuid := public.staff_id_from_token(p_token);
begin
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  update public.guest_requests
     set status = 'pending',
         seen_at = null,
         resolved_at = null,
         handled_by = null
   where id = p_call_id
     and status in ('pending', 'seen', 'accepted')
     and resolved_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.waiter_release_call(text, uuid) from public;
grant execute on function public.waiter_release_call(text, uuid) to anon, authenticated;

create or replace function public.waiter_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
begin
  select * into v_staff from public.waiter_from_token(p_token) limit 1;

  if v_staff.staff_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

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
      where o.status in ('sent_to_admin', 'in_preparation', 'ready', 'delivered')
    ), '[]'::jsonb),
    'stats', jsonb_build_object(
      'todayOrders', (
        select count(*) from public.orders o
         where o.waiter_id = v_staff.staff_id
           and (o.created_at at time zone 'Asia/Tehran')::date = (now() at time zone 'Asia/Tehran')::date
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

create or replace function public.waiter_create_order(
  p_token text,
  p_table_number integer,
  p_items jsonb,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff     uuid := public.staff_id_from_token(p_token);
  v_table     public.tables;
  v_session   public.table_sessions;
  v_item      jsonb;
  v_menu      public.menu_items;
  v_qty       integer;
  v_subtotal  integer := 0;
  v_service   integer;
  v_order     public.orders;
  v_rows      integer := 0;
begin
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty_order', 'message', 'سبد سفارش خالی است.');
  end if;

  select * into v_table
    from public.tables
   where number = p_table_number and is_active
   limit 1;

  if v_table.id is null then
    return jsonb_build_object('ok', false, 'error', 'table_not_found', 'message', 'این میز تعریف نشده است.');
  end if;

  select * into v_session
    from public.table_sessions
   where table_id = v_table.id and status = 'open'
   limit 1;

  if v_session.id is null then
    insert into public.table_sessions (table_id, opened_by, guest_token)
    values (v_table.id, v_staff, encode(gen_random_bytes(18), 'hex'))
    returning * into v_session;
  end if;

  -- قیمت و نام از دیتابیس خوانده می‌شود، نه از مرورگر.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(0, coalesce((v_item->>'quantity')::integer, 0));
    if v_qty > 0 then
      select * into v_menu
        from public.menu_items
       where id = (v_item->>'menuItemId')::uuid
         and is_available
       limit 1;

      if v_menu.id is null then
        return jsonb_build_object('ok', false, 'error', 'item_unavailable', 'message', 'یکی از اقلام سفارش موجود نیست. منو را تازه‌سازی کنید.');
      end if;

      v_subtotal := v_subtotal + (v_menu.price * v_qty);
      v_rows := v_rows + 1;
    end if;
  end loop;

  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty_order', 'message', 'سبد سفارش خالی است.');
  end if;

  v_service := round(v_subtotal * 0.10)::integer;

  insert into public.orders (
    session_id, table_id, waiter_id, status,
    subtotal, tax, service_fee, total, note
  ) values (
    v_session.id, v_table.id, v_staff, 'confirmed',
    v_subtotal, 0, v_service, v_subtotal + v_service, nullif(btrim(p_note), '')
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(0, coalesce((v_item->>'quantity')::integer, 0));
    if v_qty > 0 then
      select * into v_menu
        from public.menu_items
       where id = (v_item->>'menuItemId')::uuid
         and is_available
       limit 1;

      insert into public.order_items (
        order_id, menu_item_id, name, unit_price, quantity, ingredients
      ) values (
        v_order.id, v_menu.id, v_menu.name, v_menu.price, v_qty, v_menu.ingredients
      );
    end if;
  end loop;

  update public.guest_requests
     set status = 'accepted',
         seen_at = coalesce(seen_at, now()),
         resolved_at = now(),
         handled_by = v_staff
   where table_id = v_table.id
     and status in ('pending', 'seen', 'accepted');

  update public.tables set status = 'active' where id = v_table.id;

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order.id,
    'number', v_order.number,
    'total', v_order.total
  );
end;
$$;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'waiter_release_call') as waiter_release_call_functions;
