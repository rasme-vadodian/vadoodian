import { supabase } from './supabase';
import type {
  DeliveryCall,
  Order,
  StaffRole,
  TableItem,
  WaiterCall,
  WaiterSession,
} from '../../types';
import { mapCall, mapOrder, mapStaff, mapTableStatus } from './mappers';
import { notifyOrdersChanged } from './realtime';
import { notifyBoard } from '../realtime/board';

/**
 * لایه داده ویتر.
 *
 * ویترها کاربر Supabase Auth ندارند؛ ورود فقط با کد کاربری انجام می‌شود و
 * سرور یک توکن کوتاه‌عمر در staff_sessions صادر می‌کند.
 */

const STORAGE_KEY = 'vadoodian_waiter_session';

export interface WaiterLoginResult {
  ok: boolean;
  session?: WaiterSession;
  error?: string;
  message?: string;
}

export interface StaffProfile {
  id: string;
  name: string;
  code: string;
  role: StaffRole;
  isAvailable: boolean;
}

export interface WaiterState {
  ok: boolean;
  staff?: {
    id: string;
    name: string;
    code: string;
    role?: StaffRole;
    isAvailable?: boolean;
  };
  tables?: TableItem[];
  calls?: WaiterCall[];
  orders?: Order[];
  /** سفارش‌های تکمیل‌شدهٔ همین ویتر در ۵ روز اخیر */
  historyOrders?: Order[];
  stats?: { todayOrders: number; monthOrders: number; totalSales: number };
}

interface RawOrderRow {
  id: string;
  number: number;
  status: string;
  subtotal: number;
  tax: number;
  serviceFee: number;
  total: number;
  note?: string | null;
  createdAt: string;
  tableNumber: number;
  waiterName: string;
  waiterCode: string;
  items: Array<{
    menuItemId?: string | null;
    name: string;
    quantity: number;
    unitPrice: number;
    ingredients?: string | null;
  }>;
}

interface RawWaiterState {
  ok: boolean;
  staff?: {
    id: string;
    name: string;
    code: string;
    role?: StaffRole;
    isAvailable?: boolean;
  };
  tables?: Array<{
    id: number;
    dbId: string;
    number: number;
    capacity: number;
    status: string;
  }>;
  calls?: Array<{
    id: string;
    tableNumber: number;
    tableName: string;
    type: string;
    status: string;
    createdAt: string;
    note?: string | null;
  }>;
  orders?: RawOrderRow[];
  historyOrders?: RawOrderRow[];
  stats?: { todayOrders: number; monthOrders: number; totalSales: number };
}

export function readStoredWaiter(): WaiterSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WaiterSession;
    if (!parsed?.token || !parsed?.staff) return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeWaiter(session: WaiterSession): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredWaiter(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** هویت پرسنل واردشده (نقش + در دسترس بودن) از سرور خوانده میشود. */
export async function fetchStaffProfile(token: string): Promise<StaffProfile | null> {
  const { data, error } = await supabase.rpc('staff_profile', { p_token: token });
  if (error) throw new Error(error.message);

  const payload = data as {
    ok?: boolean;
    id?: string;
    name?: string;
    code?: string;
    role?: string;
    isAvailable?: boolean;
  };
  if (!payload?.ok || !payload.id) return null;

  return {
    id: payload.id,
    name: payload.name ?? '',
    code: payload.code ?? '',
    role: payload.role === 'barista' || payload.role === 'admin' ? payload.role : 'waiter',
    isAvailable: payload.isAvailable !== false,
  };
}

/** ویتر هنگام رفتن به سرویس یا استراحت در دسترس بودن خود را تغییر میدهد. */
export async function setWaiterAvailability(
  token: string,
  isAvailable: boolean
): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_set_availability', {
    p_token: token,
    p_available: isAvailable,
  });
  if (error) throw new Error(error.message);

  const payload = data as { ok?: boolean; message?: string; isAvailable?: boolean };
  if (!payload?.ok) throw new Error(payload?.message || 'تغییر وضعیت ناموفق بود.');

  // نشست محلی را هم بهروز میکنیم تا بعد از تازهسازی وضعیت حفظ شود.
  const stored = readStoredWaiter();
  if (stored) {
    storeWaiter({
      ...stored,
      staff: { ...stored.staff, isAvailable: payload.isAvailable ?? isAvailable },
    });
  }

  notifyOrdersChanged();
  notifyBoard();
  return true;
}

export async function loginWaiter(code: string): Promise<WaiterLoginResult> {
  const { data, error } = await supabase.rpc('waiter_login', {
    p_code: code,
    // برای سازگاری با نسخه‌های قدیمی تابع؛ مقدارش نادیده گرفته می‌شود.
    p_pin: '',
  });

  if (error) {
    return { ok: false, error: 'network', message: 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.' };
  }

  const payload = data as {
    ok: boolean;
    token?: string;
    sessionId?: string;
    staff?: {
      id: string;
      name: string;
      code: string;
      role?: StaffRole;
      isAvailable?: boolean;
    };
    error?: string;
    message?: string;
  };

  if (!payload?.ok || !payload.token || !payload.staff) {
    return {
      ok: false,
      error: payload?.error ?? 'invalid',
      message: payload?.message ?? 'کد کاربری اشتباه است.',
    };
  }

  const session: WaiterSession = { token: payload.token, staff: payload.staff };
  storeWaiter(session);
  return { ok: true, session };
}

export async function logoutWaiter(token: string): Promise<void> {
  clearStoredWaiter();
  try {
    await supabase.rpc('waiter_logout', { p_token: token });
  } catch {
    // اگر شبکه قطع بود، نشست سمت سرور با انقضا بسته می‌شود.
  }
}

function mapRawWaiterOrders(rows: RawOrderRow[] | undefined): Order[] {
  return (rows ?? []).map((order) =>
    mapOrder(
      {
        id: order.id,
        number: order.number,
        status: order.status,
        subtotal: order.subtotal,
        tax: order.tax,
        service_fee: order.serviceFee,
        total: order.total,
        note: order.note ?? null,
        created_at: order.createdAt,
        table_id: '',
        waiter_id: null,
      },
      order.items.map((item) => ({
        order_id: order.id,
        menu_item_id: item.menuItemId ?? null,
        name: item.name,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        ingredients: item.ingredients,
      })),
      order.tableNumber,
      order.waiterName,
      order.waiterCode
    )
  );
}

export async function fetchWaiterState(token: string): Promise<WaiterState> {
  const { data, error } = await supabase.rpc('waiter_state', { p_token: token });
  if (error) throw new Error(error.message);

  const raw = data as RawWaiterState;
  if (!raw?.ok) return { ok: false };

  const calls = (raw.calls ?? []).map((call) =>
    mapCall({
      id: call.id,
      table_number: call.tableNumber,
      table_name: call.tableName,
      type: call.type,
      status: call.status,
      created_at: call.createdAt,
      note: call.note,
    })
  );
  const tables: TableItem[] = (raw.tables ?? []).map((table) => ({
    id: table.number,
    dbId: table.dbId,
    capacity: table.capacity,
    status:
      calls.some((call) => call.tableNumber === table.number && call.status === 'pending')
        ? 'calling_waiter'
        : mapTableStatus(table.status),
  }));

  const orders = mapRawWaiterOrders(raw.orders);
  const historyOrders = mapRawWaiterOrders(raw.historyOrders);

  return {
    ok: true,
    staff: raw.staff,
    tables,
    calls,
    orders,
    historyOrders,
    stats: raw.stats,
  };
}

export async function acceptCall(token: string, callId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_accept_call', {
    p_token: token,
    p_call_id: callId,
  });
  if (error) throw new Error(error.message);
  return Boolean((data as { ok?: boolean })?.ok);
}

export async function resolveCall(token: string, callId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_resolve_call', {
    p_token: token,
    p_call_id: callId,
  });
  if (error) throw new Error(error.message);
  return Boolean((data as { ok?: boolean })?.ok);
}

export async function releaseCall(token: string, callId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_release_call', {
    p_token: token,
    p_call_id: callId,
  });
  if (error) throw new Error(error.message);
  const ok = Boolean((data as { ok?: boolean })?.ok);
  if (ok) notifyBoard();
  return ok;
}

export async function openTable(token: string, tableNumber: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_open_table', {
    p_token: token,
    p_table_number: tableNumber,
  });
  if (error) throw new Error(error.message);
  const payload = data as { ok?: boolean; message?: string };
  if (!payload?.ok) throw new Error(payload?.message || 'باز کردن میز ناموفق بود.');
  return true;
}

export async function closeTable(token: string, tableNumber: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_close_table', {
    p_token: token,
    p_table_number: tableNumber,
  });
  if (error) throw new Error(error.message);
  return Boolean((data as { ok?: boolean })?.ok);
}

export interface CreateOrderInput {
  tableNumber: number;
  items: Array<{ menuItemId: string; quantity: number }>;
  note?: string;
}

export async function createWaiterOrder(
  token: string,
  input: CreateOrderInput
): Promise<{ ok: boolean; orderId?: string; number?: number; total?: number; message?: string }> {
  const { data, error } = await supabase.rpc('waiter_create_order', {
    p_token: token,
    p_table_number: input.tableNumber,
    p_items: input.items,
    p_note: input.note?.trim() || null,
  });

  if (error) throw new Error(error.message);
  const payload = data as {
    ok: boolean;
    orderId?: string;
    number?: number;
    total?: number;
    message?: string;
  };

  if (payload?.ok) {
    notifyOrdersChanged();
    notifyBoard();
  }

  return payload;
}

export interface WaiterOrderItemInput {
  menuItemId: string | null;
  name?: string;
  unitPrice?: number;
  quantity: number;
}

/** ویرایش اقلام فیش توسط ویترِ ثبت‌کننده یا ویترِ اختصاص‌یافته، قبل از بستن فیش. */
export async function updateWaiterOrderItems(
  token: string,
  orderId: string,
  items: WaiterOrderItemInput[]
): Promise<{ ok: boolean; total?: number; message?: string }> {
  const { data, error } = await supabase.rpc('waiter_update_order', {
    p_token: token,
    p_order_id: orderId,
    p_items: items,
  });
  if (error) throw new Error(error.message);

  const payload = data as { ok?: boolean; total?: number; message?: string };
  if (!payload?.ok) {
    return { ok: false, message: payload?.message || 'ویرایش فیش ناموفق بود.' };
  }

  notifyOrdersChanged();
  notifyBoard();
  return { ok: true, total: payload.total };
}

export async function updateWaiterOrderStatus(
  token: string,
  orderId: string,
  status: string
): Promise<boolean> {
  const canonical =
    status === 'pending' || status === 'sent_to_admin'
      ? 'confirmed'
      : status === 'in_preparation'
      ? 'preparing'
      : status;

  const { data, error } = await supabase.rpc('waiter_update_order_status', {
    p_token: token,
    p_order_id: orderId,
    p_status: canonical,
  });
  if (error) throw new Error(error.message);
  const payload = data as { ok?: boolean; message?: string };
  if (!payload?.ok) throw new Error(payload?.message || 'تغییر وضعیت ناموفق بود.');

  notifyOrdersChanged();
  notifyBoard();
  return true;
}

/** سفارشهای آمادهای که چرخشی به این ویتر اختصاص یافتهاند. */
export async function fetchWaiterDeliveries(token: string): Promise<DeliveryCall[]> {
  const { data, error } = await supabase.rpc('waiter_deliveries', { p_token: token });
  if (error) throw new Error(error.message);

  const payload = data as {
    ok?: boolean;
    deliveries?: Array<{
      id: string;
      orderId: string;
      number: number;
      tableNumber: number;
      note?: string | null;
      createdAt: string;
      readyAt?: string | null;
      callId?: string | null;
      calledAt?: string | null;
      items: Array<{ name: string; quantity: number; ingredients?: string | null }>;
    }>;
  };
  if (!payload?.ok) return [];

  return (payload.deliveries ?? []).map((delivery) => ({
    id: delivery.id,
    orderId: delivery.orderId,
    number: delivery.number,
    tableNumber: delivery.tableNumber,
    note: delivery.note ?? undefined,
    createdAt: delivery.createdAt,
    readyAt: delivery.readyAt ?? undefined,
    callId: delivery.callId ?? undefined,
    calledAt: delivery.calledAt ?? undefined,
    items: (delivery.items ?? []).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      ingredients: item.ingredients ?? undefined,
    })),
  }));
}

/** تحویل نهایی فقط توسط ویترِ اختصاصیافته ثبت میشود. */
export async function markDeliveryDelivered(
  token: string,
  orderId: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc('waiter_mark_delivered', {
    p_token: token,
    p_order_id: orderId,
  });
  if (error) throw new Error(error.message);

  const payload = data as { ok?: boolean; message?: string };
  if (!payload?.ok) throw new Error(payload?.message || 'ثبت تحویل ناموفق بود.');

  notifyOrdersChanged();
  notifyBoard();
  return true;
}

export function waiterStatsToWaiter(
  staff: { id: string; name: string; code: string },
  stats?: { todayOrders: number; monthOrders: number; totalSales: number }
) {
  return mapStaff(
    {
      id: staff.id,
      full_name: staff.name,
      code: staff.code,
      is_active: true,
      role: 'waiter',
    },
    { orders: stats?.monthOrders ?? 0, sales: stats?.totalSales ?? 0 }
  );
}
