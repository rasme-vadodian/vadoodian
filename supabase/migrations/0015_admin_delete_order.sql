-- =============================================================
-- ۰۰۱۵ — حذف کامل سفارش توسط ادمین
-- اجرا: node scripts/db.mjs run supabase/migrations/0015_admin_delete_order.sql
--
-- حذف فیزیکی سفارش فقط از طریق این RPC و برای ادمین فعال مجاز است.
-- اقلام سفارش (order_items) و فراخوان‌های تحویل (delivery_calls) به‌واسطهٔ
-- کلید خارجی on delete cascade همراه سفارش حذف می‌شوند.
-- =============================================================

create or replace function public.admin_delete_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order public.orders;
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
      'message', 'سفارش مورد نظر یافت نشد یا قبلاً حذف شده است.'
    );
  end if;

  delete from public.orders
   where id = p_order_id;

  return jsonb_build_object('ok', true, 'orderId', p_order_id);
end;
$$;

revoke all on function public.admin_delete_order(uuid) from public;
grant execute on function public.admin_delete_order(uuid) to authenticated;

-- گزارش
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_delete_order') as admin_delete_order_functions;
