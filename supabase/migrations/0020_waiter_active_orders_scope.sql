-- =============================================================
-- ۰۰۲۰ — محدودکردن سفارش‌های جاری پنل ویتر و اصلاح ثبت تحویل
-- اجرا: node scripts/db.mjs run supabase/migrations/0020_waiter_active_orders_scope.sql
--
-- ۱) waiter_state:
--    - سفارش‌های جاری فقط سفارش‌های امروزِ خود ویتر (ثبت‌کننده یا ویتر
--      اختصاص‌یافته) و در وضعیت‌های فعال هستند؛ سفارش‌های تحویل‌شده از
--      «سفارش‌های جاری» حذف و در historyOrders نمایش داده می‌شوند.
--    - سفارش‌های قدیمی/متعلق به ویترهای غیرفعال دیگر در پنل بقیه ویترها
--      باقی نمی‌مانند.
-- ۲) waiter_mark_delivered:
--    - ویتر ثبت‌کننده یا ویتر اختصاص‌یافته می‌تواند تحویل را ثبت کند و
--      فراخوان‌های تحویل همان سفارش بسته می‌شوند.
-- =============================================================

create or replace function public.waiter_mark_delivered(p_token text, p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff uuid := public.staff_id_from_token(p_token);
  v_rows  integer;
begin
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  update public.orders
     set status = 'delivered'::public.order_status
   where id = p_order_id
     and status::text = 'ready'
     and (assigned_waiter_id = v_staff or waiter_id = v_staff);

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'فراخوانی برای این سفارش یافت نشد.');
  end if;

  update public.delivery_calls
     set seen_at = coalesce(seen_at, now()),
         resolved_at = now()
   where order_id = p_order_id;

  return jsonb_build_object('ok', true);
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'تغییر وضعیت ناموفق بود.');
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

revoke all on function public.waiter_mark_delivered(text, uuid) from public;
revoke all on function public.waiter_state(text) from public;
grant execute on function public.waiter_mark_delivered(text, uuid) to anon, authenticated;
grant execute on function public.waiter_state(text) to anon, authenticated;
