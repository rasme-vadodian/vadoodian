-- =============================================================
-- ۰۰۰۹ — رویدادهای اعلان_push
-- اجرا: node scripts/db.mjs run supabase/migrations/0009_push_events.sql
--
-- هر رویداد مهم (فراخوان مهمان، سفارش جدید، آماده‌شدن سفارش) با
-- pg_notify روی کانال vadoodian_push منتشر می‌شود. سرور Node با
-- LISTEN به آن وصل می‌شود و اعلان_push را برای دستگاه‌های ثبت‌شده می‌فرستد.
-- =============================================================

create or replace function public.emit_push_event()
returns trigger
language plpgsql
as $$
declare
  payload      json;
  tbl_number   integer;
  item_count   integer;
begin
  if tg_table_name = 'guest_requests' then
    if new.status::text <> 'pending' then
      return new;
    end if;

    select t.number into tbl_number
      from public.tables t
     where t.id = new.table_id;

    payload := json_build_object(
      'kind', 'call',
      'tableNumber', tbl_number,
      'requestType', new.type::text
    );

  elsif tg_table_name = 'orders' then
    select t.number into tbl_number
      from public.tables t
     where t.id = new.table_id;

    select count(*) into item_count
      from public.order_items oi
     where oi.order_id = new.id;

    payload := json_build_object(
      'kind', 'new_order',
      'tableNumber', tbl_number,
      'items', item_count
    );

  elsif tg_table_name = 'delivery_calls' then
    payload := json_build_object(
      'kind', 'delivery',
      'waiterId', new.waiter_id,
      'tableNumber', new.table_number
    );

  else
    return new;
  end if;

  perform pg_notify('vadoodian_push', payload::text);
  return new;
end;
$$;

drop trigger if exists push_event_guest_requests on public.guest_requests;
create trigger push_event_guest_requests
  after insert on public.guest_requests
  for each row execute function public.emit_push_event();

drop trigger if exists push_event_orders on public.orders;
create trigger push_event_orders
  after insert on public.orders
  for each row execute function public.emit_push_event();

drop trigger if exists push_event_delivery_calls on public.delivery_calls;
create trigger push_event_delivery_calls
  after insert on public.delivery_calls
  for each row execute function public.emit_push_event();
