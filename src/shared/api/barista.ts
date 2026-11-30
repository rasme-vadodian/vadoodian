import { supabase } from './supabase';
import type { BaristaOrder } from '../../types';
import { notifyDeliveryCall, notifyOrdersChanged } from './realtime';
import { notifyBoard } from '../realtime/board';

/**
 * لایه داده پنل باریستا.
 *
 * باریستا مانند ویتر با کد پرسنلی و پین وارد میشود (RPC ورود مشترک)، اما فقط
 * به صف سفارشها و تغییر وضعیت confirmed → preparing → ready دسترسی دارد.
 * قیمت به عمد در RPC برگردانده نمیشود.
 */

export interface BaristaQueue {
  ok: boolean;
  staff?: { id: string; name: string; code: string; shift: string };
  orders: BaristaOrder[];
}

export interface FinishResult {
  ok: boolean;
  orderId?: string;
  tableNumber?: number;
  assignedWaiter?: { id: string; name: string; code: string };
  message?: string;
}

export async function fetchBaristaQueue(token: string): Promise<BaristaQueue> {
  const { data, error } = await supabase.rpc('barista_state', { p_token: token });
  if (error) throw new Error(error.message);

  const payload = data as {
    ok?: boolean;
    staff?: { id: string; name: string; code: string; shift: string };
    orders?: Array<{
      id: string;
      number: number;
      status: string;
      tableNumber: number;
      note?: string | null;
      createdAt: string;
      driverName?: string;
      items?: Array<{ name: string; quantity: number; ingredients?: string | null }>;
    }>;
  };

  if (!payload?.ok) return { ok: false, orders: [] };

  return {
    ok: true,
    staff: payload.staff,
    orders: (payload.orders ?? []).map((order) => ({
      id: order.id,
      number: order.number,
      status:
        order.status === 'preparing' || order.status === 'in_preparation'
          ? 'preparing'
          : 'confirmed',
      tableNumber: order.tableNumber,
      note: order.note ?? undefined,
      createdAt: order.createdAt,
      driverName: order.driverName ?? undefined,
      items: (order.items ?? []).map((item) => ({
        name: item.name,
        quantity: item.quantity,
        ingredients: item.ingredients ?? undefined,
      })),
    })),
  };
}

export async function startBaristaOrder(token: string, orderId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('barista_start_order', {
    p_token: token,
    p_order_id: orderId,
  });
  if (error) throw new Error(error.message);

  const payload = data as { ok?: boolean; message?: string };
  if (!payload?.ok) throw new Error(payload?.message || 'شروع آمادهسازی ناموفق بود.');

  notifyOrdersChanged();
  notifyBoard();
  return true;
}

export async function finishBaristaOrder(
  token: string,
  orderId: string
): Promise<FinishResult> {
  const { data, error } = await supabase.rpc('barista_finish_order', {
    p_token: token,
    p_order_id: orderId,
  });
  if (error) throw new Error(error.message);

  const payload = data as {
    ok?: boolean;
    orderId?: string;
    tableNumber?: number;
    assignedWaiter?: { id: string; name: string; code: string };
    message?: string;
  };
  if (!payload?.ok) {
    return {
      ok: false,
      message: payload?.message || 'اتمام سفارش ناموفق بود.',
    };
  }

  if (payload.assignedWaiter?.id) {
    notifyDeliveryCall({
      orderId: payload.orderId ?? orderId,
      waiterId: payload.assignedWaiter.id,
      tableNumber: payload.tableNumber ?? 0,
    });
  }
  notifyOrdersChanged();
  notifyBoard();

  return {
    ok: true,
    orderId: payload.orderId,
    tableNumber: payload.tableNumber,
    assignedWaiter: payload.assignedWaiter,
    message: payload.message,
  };
}
