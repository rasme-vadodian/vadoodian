-- =============================================================
-- ۰۰۰۶ — نقش باریستا، در دسترس بودن ویتر و تقسیم چرخشی سفارش‌های آماده
-- اجرا: node scripts/db.mjs run supabase/migrations/0006_barista_waiter_assignment.sql
--
-- زنجیره وضعیت جدید:
--   confirmed (صف باریستا) -> preparing -> ready (فراخوان ویتر) -> delivered
-- وضعیتهای قدیمی (sent_to_admin / in_preparation) به عنوان نام مستعار پشتیبانی
-- میشوند تا فیشهای قبلی و کدهای قدیمی خراب نشوند.
-- =============================================================

-- ---------- نقش باریستا ----------
do $$
begin
  alter type public.staff_role add value if not exists 'barista';
exception
  when duplicate_object then null;
end $$;

-- ---------- وضعیت‌های جدید سفارش ----------
do $$
begin
  alter type public.order_status add value if not exists 'confirmed';
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter type public.order_status add value if not exists 'preparing';
exception
  when duplicate_object then null;
end $$;

-- ---------- ستون‌های جدید ----------
alter table public.staff
  add column if not exists is_available boolean not null default true;

alter table public.orders
  add column if not exists assigned_waiter_id uuid references public.staff (id) on delete set null,
  add column if not exists ready_at timestamptz,
  add column if not exists delivery_call_sent_at timestamptz;

create index if not exists orders_assigned_waiter_idx
  on public.orders (assigned_waiter_id, status, created_at desc)
  where status = 'ready';

-- فاقد تابع در predicate تا بتواند به عنوان index partial ساخته شود.
create index if not exists staff_available_idx
  on public.staff (role, is_available)
  where is_active;

-- ---------- فراخوان تحویل ----------
create table if not exists public.delivery_calls (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  waiter_id     uuid references public.staff (id) on delete set null,
  table_number  integer,
  created_at    timestamptz not null default now(),
  seen_at       timestamptz,
  resolved_at   timestamptz,
  constraint delivery_calls_order_key unique (order_id)
);

create index if not exists delivery_calls_waiter_idx
  on public.delivery_calls (waiter_id, created_at desc)
  where resolved_at is null;

alter table public.delivery_calls enable row level security;

-- ---------- نشانگر چرخش (Round-Robin) ----------
create table if not exists public.order_assignment_cursor (
  singleton      boolean primary key default true check (singleton),
  last_waiter_id uuid references public.staff (id) on delete set null,
  updated_at     timestamptz not null default now()
);

insert into public.order_assignment_cursor (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.order_assignment_cursor enable row level security;

-- =============================================================
-- ابزارهای هویت پرسنل (ویتر و باریستا)
-- =============================================================
create or replace function public.staff_from_token(p_token text)
returns table (
  staff_id     uuid,
  full_name    text,
  code         text,
  shift        text,
  role         text,
  is_available boolean,
  session_id   uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return query
  select st.id, st.full_name, st.code, st.shift, st.role::text, st.is_available, ss.id
    from public.staff_sessions ss
    join public.staff st on st.id = ss.staff_id
   where ss.token = p_token
     and ss.ended_at is null
     and ss.expires_at > now()
     and st.is_active
     and st.role in ('waiter', 'barista')
   limit 1;

  if found then
    update public.staff_sessions
       set last_seen_at = now()
     where token = p_token;
  end if;
end;
$$;

create or replace function public.staff_profile(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
begin
  select * into v_staff from public.staff_from_token(p_token) limit 1;

  if v_staff.staff_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_staff.staff_id,
    'name', v_staff.full_name,
    'code', v_staff.code,
    'shift', coalesce(v_staff.shift, ''),
    'role', v_staff.role,
    'isAvailable', v_staff.is_available
  );
end;
$$;

-- =============================================================
-- ورود پرسنل: ویتر و باریستا هر دو با کد پرسنلی + پین
-- =============================================================
create or replace function public.waiter_login(p_code text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code    text := btrim(public.normalize_digits(p_code));
  v_pin     text := btrim(public.normalize_digits(p_pin));
  v_staff   public.staff;
  v_fails   integer;
  v_token   text;
  v_session uuid;
begin
  if v_code = '' or v_pin = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'کد پرسنلی و پین را وارد کنید.');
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

  if v_staff.id is null
     or not v_staff.is_active
     or v_staff.pin_hash is null
     or extensions.crypt(v_pin, v_staff.pin_hash) <> v_staff.pin_hash then
    insert into public.login_attempts (staff_code, succeeded)
    values (v_code, false);

    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'کد پرسنلی یا پین اشتباه است.');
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

-- =============================================================
-- در دسترس بودن ویتر
-- =============================================================
create or replace function public.waiter_set_availability(p_token text, p_available boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff uuid := public.staff_id_from_token(p_token);
  v_role  text;
begin
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role::text into v_role from public.staff where id = v_staff;
  if v_role <> 'waiter' then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'message', 'فقط ویترها می‌توانند وضعیت در دسترس بودن را تغییر دهند.');
  end if;

  update public.staff
     set is_available = coalesce(p_available, false)
   where id = v_staff;

  return jsonb_build_object('ok', true, 'isAvailable', coalesce(p_available, false));
end;
$$;

-- =============================================================
-- انتخاب چرخشی ویترِ در دسترس
-- =============================================================
create or replace function public.pick_available_waiter()
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_last uuid;
  v_next uuid;
begin
  -- قفل تک ردیف، انتخاب چرخشی را حتی با چند باریستا همزمان ایمن میکند.
  select c.last_waiter_id into v_last
    from public.order_assignment_cursor c
   where c.singleton
   for update;

  select st.id into v_next
    from public.staff st
   where st.role = 'waiter'
     and st.is_active
     and st.is_available
     and (v_last is null or st.id > v_last)
   order by st.id
   limit 1;

  if v_next is null then
    select st.id into v_next
      from public.staff st
     where st.role = 'waiter'
       and st.is_active
       and st.is_available
     order by st.id
     limit 1;
  end if;

  if v_next is not null then
    update public.order_assignment_cursor
       set last_waiter_id = v_next,
           updated_at = now()
     where singleton;
  end if;

  return v_next;
end;
$$;

-- =============================================================
-- محافظ گذار وضعیت + اختصاص خودکار هنگام ready
-- =============================================================
create or replace function public.enforce_order_transition()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  ok boolean := false;
  v_waiter uuid;
begin
  if new.status = old.status then
    return new;
  end if;

  -- نام مستعار وضعیتهای قدیمی، رفتار یکسانی با وضعیتهای جدید دارند.
  ok := case old.status::text
    when 'sent_to_admin'  then new.status::text in ('confirmed', 'in_preparation', 'preparing', 'cancelled')
    when 'confirmed'      then new.status::text in ('in_preparation', 'preparing', 'cancelled')
    when 'in_preparation' then new.status::text in ('ready', 'cancelled')
    when 'preparing'      then new.status::text in ('ready', 'cancelled')
    when 'ready'          then new.status::text in ('delivered', 'cancelled')
    when 'delivered'      then new.status::text in ('paid', 'cancelled')
    else false
  end;

  if not ok then
    raise exception 'گذار وضعیت نامجاز: % → %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  if new.status::text in ('in_preparation', 'preparing') then
    new.confirmed_at := now();
  end if;

  if new.status::text = 'ready' and old.status::text <> 'ready' then
    if new.assigned_waiter_id is null then
      v_waiter := public.pick_available_waiter();
      if v_waiter is null then
        raise exception 'هیچ ویتر در دسترس برای اختصاص این سفارش وجود ندارد.'
          using errcode = 'check_violation';
      end if;
      new.assigned_waiter_id := v_waiter;
    end if;

    new.ready_at := now();
    new.delivery_call_sent_at := now();

    insert into public.delivery_calls (order_id, waiter_id, table_number)
    values (new.id, new.assigned_waiter_id, (select t.number from public.tables t where t.id = new.table_id))
    on conflict (order_id) do nothing;
  end if;

  if new.status::text = 'delivered' then
    new.delivered_at := now();
    update public.delivery_calls
       set resolved_at = now()
     where order_id = new.id;
  end if;

  if new.status::text = 'paid' then
    new.paid_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists orders_transition_guard on public.orders;
create trigger orders_transition_guard
  before update of status on public.orders
  for each row execute function public.enforce_order_transition();

-- سفارشهای جدید مستقیماً وارد صف باریستا میشوند.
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

  -- قیمت و نام از دیتابیس خوانده میشود، نه از مرورگر.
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
        return jsonb_build_object('ok', false, 'error', 'item_unavailable', 'message', 'یکی از اقلام سفارش موجود نیست. منو را تازهسازی کنید.');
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
     and status in ('pending', 'seen');

  update public.tables set status = 'active' where id = v_table.id;

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order.id,
    'number', v_order.number,
    'total', v_order.total
  );
end;
$$;

-- =============================================================
-- نام مستعار وضعیتها در RPCهای قدیمی (سازگاری با UI فعلی)
-- =============================================================
create or replace function public.waiter_update_order_status(
  p_token text,
  p_order_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff uuid := public.staff_id_from_token(p_token);
  v_status text := p_status;
begin
  if v_staff is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  v_status := case p_status
    when 'pending' then 'confirmed'
    when 'in_preparation' then 'preparing'
    when 'sent_to_admin' then 'confirmed'
    else p_status
  end;

  if v_status not in ('confirmed', 'preparing', 'ready', 'delivered', 'paid', 'cancelled') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  if v_status = 'ready' and not exists (
    select 1 from public.orders where id = p_order_id and assigned_waiter_id = v_staff
  ) then
    -- فقط باریستا مجاز است سفارش را آماده اعلام کند.
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  update public.orders
     set status = v_status::public.order_status
   where id = p_order_id;

  return jsonb_build_object('ok', true);
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'این تغییر وضعیت مجاز نیست.');
end;
$$;

create or replace function public.admin_update_order_status(p_order_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_status text := p_status;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  v_status := case p_status
    when 'pending' then 'confirmed'
    when 'in_preparation' then 'preparing'
    when 'sent_to_admin' then 'confirmed'
    else p_status
  end;

  if v_status not in ('confirmed', 'preparing', 'ready', 'delivered', 'paid', 'cancelled') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  update public.orders
     set status = v_status::public.order_status
   where id = p_order_id;

  return jsonb_build_object('ok', true);
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'این تغییر وضعیت مجاز نیست.');
end;
$$;

-- =============================================================
-- پنل باریستا
-- =============================================================
create or replace function public.barista_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
begin
  select * into v_staff from public.staff_from_token(p_token) limit 1;

  if v_staff.staff_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if v_staff.role <> 'barista' then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  return jsonb_build_object(
    'ok', true,
    'staff', jsonb_build_object(
      'id', v_staff.staff_id,
      'name', v_staff.full_name,
      'code', v_staff.code,
      'shift', coalesce(v_staff.shift, '')
    ),
    'orders', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'number', o.number,
          'status', o.status,
          'tableNumber', t.number,
          'note', o.note,
          'createdAt', o.created_at,
          'driverName', coalesce(st.full_name, ''),
          'items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'name', oi.name,
              'quantity', oi.quantity,
              'ingredients', oi.ingredients
            ) order by oi.name)
            from public.order_items oi
            where oi.order_id = o.id
          ), '[]'::jsonb)
        ) order by o.created_at asc, o.number asc
      )
      from public.orders o
      join public.tables t on t.id = o.table_id
      left join public.staff st on st.id = o.waiter_id
      where o.status::text in ('sent_to_admin', 'confirmed', 'in_preparation', 'preparing')
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.barista_start_order(p_token text, p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff record;
  v_rows  integer;
begin
  select * into v_staff from public.staff_from_token(p_token) limit 1;
  if v_staff.staff_id is null or v_staff.role <> 'barista' then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  update public.orders
     set status = 'preparing'::public.order_status
   where id = p_order_id
     and status::text in ('sent_to_admin', 'confirmed');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'سفارش قابل شروع نیست.');
  end if;

  return jsonb_build_object('ok', true);
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'تغییر وضعیت ناموفق بود.');
end;
$$;

create or replace function public.barista_finish_order(p_token text, p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff   record;
  v_order   public.orders;
  v_waiter  public.staff;
  v_table   integer;
  v_rows    integer;
begin
  select * into v_staff from public.staff_from_token(p_token) limit 1;
  if v_staff.staff_id is null or v_staff.role <> 'barista' then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.status::text not in ('preparing', 'in_preparation') then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'سفارش در حال آمادهسازی نیست.');
  end if;

  update public.orders
     set status = 'ready'::public.order_status
   where id = p_order_id;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition');
  end if;

  select * into v_order from public.orders where id = p_order_id;
  select * into v_waiter from public.staff where id = v_order.assigned_waiter_id;
  select t.number into v_table from public.tables t where t.id = v_order.table_id;

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order.id,
    'tableNumber', v_table,
    'assignedWaiter', jsonb_build_object(
      'id', v_waiter.id,
      'name', coalesce(v_waiter.full_name, ''),
      'code', coalesce(v_waiter.code, '')
    )
  );
exception
  when check_violation then
    return jsonb_build_object(
      'ok', false,
      'error', 'no_available_waiter',
      'message', 'هیچ ویتر در دسترس نیست؛ ابتدا ویتری را در دسترس قرار دهید.'
    );
end;
$$;

-- =============================================================
-- پنل ویتر: سفارشهای آماده اختصاصیافته و تحویل
-- =============================================================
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
    ), '[]'::jsonb)
  );
end;
$$;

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
     and assigned_waiter_id = v_staff;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'فراخوانی برای این سفارش یافت نشد.');
  end if;

  update public.delivery_calls
     set seen_at = coalesce(seen_at, now()),
         resolved_at = now()
   where order_id = p_order_id
     and waiter_id = v_staff;

  return jsonb_build_object('ok', true);
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition', 'message', 'تغییر وضعیت ناموفق بود.');
end;
$$;

-- =============================================================
-- ادمین: ثبت پرسنل با نقش ویتر/باریستا
-- =============================================================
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
    if v_pin = '' then
      return jsonb_build_object('ok', false, 'error', 'pin_required', 'message', 'برای پرسنل جدید پین ۴ رقمی لازم است.');
    end if;

    insert into public.staff (full_name, code, role, pin_hash, shift, is_available)
    values (
      btrim(p_name),
      btrim(public.normalize_digits(p_code)),
      v_role::public.staff_role,
      extensions.crypt(v_pin, extensions.gen_salt('bf', 10)),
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

-- نسخه قدیمی برای سازگاری، همیشه ویتر ثبت میکند.
create or replace function public.admin_upsert_waiter(
  p_id uuid,
  p_name text,
  p_code text,
  p_pin text,
  p_shift text
)
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  select public.admin_upsert_staff(p_id, p_name, p_code, p_pin, p_shift, 'waiter');
$$;

create or replace function public.admin_set_waiter_pin(p_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_pin text := btrim(public.normalize_digits(p_pin));
  v_rows integer;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if length(v_pin) < 4 then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin', 'message', 'پین باید حداقل ۴ رقم باشد.');
  end if;

  update public.staff
     set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 10))
   where id = p_id
     and role in ('waiter', 'barista');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_delete_waiter(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  -- حذف فیزیکی ممکن است به سفارشهای قبلی آسیب بزند؛ غیرفعال میکنیم.
  update public.staff
     set is_active = false,
         is_available = false
   where id = p_id
     and role in ('waiter', 'barista');

  update public.staff_sessions
     set ended_at = now()
   where staff_id = p_id
     and ended_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

-- =============================================================
-- Realtime: جدول فراخوان تحویل نیز پخش شود
-- =============================================================
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach t in array array['orders', 'delivery_calls']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- =============================================================
-- دسترسیها
-- =============================================================
revoke all on function public.staff_from_token(text) from public;
revoke all on function public.staff_profile(text) from public;
revoke all on function public.waiter_set_availability(text, boolean) from public;
revoke all on function public.pick_available_waiter() from public;
revoke all on function public.barista_state(text) from public;
revoke all on function public.barista_start_order(text, uuid) from public;
revoke all on function public.barista_finish_order(text, uuid) from public;
revoke all on function public.waiter_deliveries(text) from public;
revoke all on function public.waiter_mark_delivered(text, uuid) from public;
revoke all on function public.admin_upsert_staff(uuid, text, text, text, text, text) from public;

grant execute on function public.staff_profile(text) to anon, authenticated;
grant execute on function public.waiter_set_availability(text, boolean) to anon, authenticated;
grant execute on function public.barista_state(text) to anon, authenticated;
grant execute on function public.barista_start_order(text, uuid) to anon, authenticated;
grant execute on function public.barista_finish_order(text, uuid) to anon, authenticated;
grant execute on function public.waiter_deliveries(text) to anon, authenticated;
grant execute on function public.waiter_mark_delivered(text, uuid) to anon, authenticated;
grant execute on function public.admin_upsert_staff(uuid, text, text, text, text, text) to authenticated;

-- گزارشی کوچک برای بررسی اجرای مایگریشن
select
  (select count(*) from public.staff where role::text = 'barista') as baristas,
  (select count(*) from public.staff where role = 'waiter' and is_available) as available_waiters,
  (select count(*) from public.delivery_calls where resolved_at is null) as open_delivery_calls;
