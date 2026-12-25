-- =============================================================
-- ۰۰۱۸ — پاک‌سازی روزانه فراخوان‌ها و سابقهٔ سفارش‌های انجام‌شده
-- اجرا: node scripts/db.mjs run supabase/migrations/0018_waiter_daily_calls_history.sql
--
-- ۱) waiter_state:
--    - فراخوان‌های بازِ روزهای قبل را منقضی (expired) می‌کند و فقط
--      فراخوان‌های امروزِ حل‌نشده را برمی‌گرداند.
--    - سفارش‌های تکمیل‌شدهٔ همین ویتر در ۵ روز اخیر (به وقت تهران) را
--      در فیلد historyOrders برمی‌گرداند.
-- ۲) waiter_deliveries: فقط فراخوان‌های تحویل امروز نمایش داده می‌شوند.
-- ۳) waiter_accept_call: پذیرش دوبارهٔ فراخوان acceptedِ حل‌نشده را هم مجاز می‌کند.
-- =============================================================

create index if not exists orders_waiter_history_idx
  on public.orders (waiter_id, created_at desc)
  where status in ('delivered', 'paid');

create or replace function public.waiter_accept_call(p_token text, p_call_id uuid)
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
     set status = 'accepted',
         seen_at = coalesce(seen_at, now()),
         handled_by = v_staff
   where id = p_call_id
     and resolved_at is null
     and status in ('pending', 'seen', 'accepted');

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.waiter_deliveries(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
begin
  select * into v_staff from public.staff_from_token(p_token) limit 1;
  if v_staff.staff_id is null or v_staff.role <> 'waiter' then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  return jsonb_build_object(
    'ok', true,
    'deliveries', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'orderId', o.id,
          'number', o.number,
          'tableNumber', t.number,
          'note', o.note,
          'createdAt', o.created_at,
          'readyAt', o.ready_at,
          'callId', dc.id,
          'calledAt', dc.created_at,
          'items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'name', oi.name,
              'quantity', oi.quantity,
              'ingredients', oi.ingredients
            ) order by oi.name)
            from public.order_items oi
            where oi.order_id = o.id
          ), '[]'::jsonb)
        ) order by coalesce(o.ready_at, o.created_at) asc
      )
      from public.orders o
      join public.tables t on t.id = o.table_id
      left join public.delivery_calls dc on dc.order_id = o.id and dc.waiter_id = v_staff.staff_id
      where o.status::text = 'ready'
        and o.assigned_waiter_id = v_staff.staff_id
        and (
          coalesce(dc.created_at, o.ready_at, o.created_at) at time zone 'Asia/Tehran'
        )::date = (now() at time zone 'Asia/Tehran')::date
    ), '[]'::jsonb)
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

revoke all on function public.waiter_state(text) from public;
revoke all on function public.waiter_deliveries(text) from public;
revoke all on function public.waiter_accept_call(text, uuid) from public;
grant execute on function public.waiter_state(text) to anon, authenticated;
grant execute on function public.waiter_deliveries(text) to anon, authenticated;
grant execute on function public.waiter_accept_call(text, uuid) to anon, authenticated;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'waiter_state') as waiter_state_functions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'waiter_deliveries') as waiter_deliveries_functions;
