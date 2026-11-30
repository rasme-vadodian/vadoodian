import { supabase } from './supabase';

/**
 * کانال زنده سفارشها.
 *
 * تغییر وضعیتها از طریق RPC امن انجام میشود و جدولها دسترسی مستقیم anon
 * ندارند؛ بنابراین از broadcast سبک Realtime استفاده میکنیم تا ویترها که
 * کاربر Auth ندارند نیز فوراً از فراخوان تحویل و صف باریستا باخبر شوند.
 */

const CHANNEL_NAME = 'vadoodian:orders';

export interface DeliveryNotice {
  orderId: string;
  waiterId: string;
  tableNumber: number;
}

export function subscribeToOrders(
  onChange: () => void,
  onDeliveryCall?: (notice: DeliveryNotice) => void
): () => void {
  const channel = supabase
    .channel(CHANNEL_NAME)
    .on('broadcast', { event: 'changed' }, () => onChange())
    .on('broadcast', { event: 'delivery_call' }, ({ payload }) => {
      onDeliveryCall?.(payload as DeliveryNotice);
      onChange();
    })
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

function broadcast(event: 'changed' | 'delivery_call', payload: object): void {
  const channel = supabase.channel(CHANNEL_NAME);
  channel.subscribe((status) => {
    if (status !== 'SUBSCRIBED') return;
    void channel.send({ type: 'broadcast', event, payload });
    window.setTimeout(() => {
      void supabase.removeChannel(channel);
    }, 800);
  });
}

export function notifyOrdersChanged(): void {
  broadcast('changed', { at: Date.now() });
}

export function notifyDeliveryCall(notice: DeliveryNotice): void {
  broadcast('delivery_call', notice);
}
