import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { BaristaOrder } from '../../types';
import {
  fetchBaristaQueue,
  finishBaristaOrder,
  startBaristaOrder,
} from '../../shared/api/barista';
import { subscribeToOrders } from '../../shared/api/realtime';
import {
  isAlertsMuted,
  playAlert,
  setAlertsMuted,
  testAlert,
  unlockAlerts,
} from '../../shared/audio/alerts';
import { PushToggle } from '../common/PushToggle';

/** صف باریستا: قدیمیترین سفارش بالاترین کارت (FIFO). */
export const BaristaWorkspace: React.FC = () => {
  const { waiterSession, logoutWaiter, showToast, toPersianDigits } = useApp();

  const [orders, setOrders] = useState<BaristaOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [alertsMuted, setAlertsMutedState] = useState(false);

  const token = waiterSession?.token;

  // شناسهٔ سفارش‌هایی که قبلاً دیده شده‌اند؛ برای تشخیص سفارش تازه.
  const seenOrdersRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    setAlertsMutedState(isAlertsMuted());
  }, []);

  useEffect(() => {
    const handler = () => {
      unlockAlerts();
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    };
    window.addEventListener('pointerdown', handler);
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    };
  }, []);

  const toggleAlertsMuted = () => {
    const next = !alertsMuted;
    setAlertsMutedState(next);
    setAlertsMuted(next);
    unlockAlerts();
    if (!next) playAlert('new_order', true);
    showToast(
      next ? 'صدا قطع شد' : 'صدا وصل شد',
      next
        ? 'زنگ سفارش‌های جدید دیگر پخش نمی‌شود.'
        : 'از این پس سفارش‌های جدید با صدا اطلاع داده می‌شوند.'
    );
  };

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const result = await fetchBaristaQueue(token);
      if (!result.ok) return;
      setOrders(result.orders);

      const activeIds = result.orders
        .filter(
          (order) => order.status === 'confirmed' || order.status === 'preparing'
        )
        .map((order) => order.id);

      if (seenOrdersRef.current === null) {
        // اولین بار: سفارش‌های موجود قدیمی هستند و نباید صدا بدهند.
        seenOrdersRef.current = new Set(activeIds);
      } else {
        const hasNew = activeIds.some(
          (id) => !seenOrdersRef.current?.has(id)
        );
        seenOrdersRef.current = new Set(activeIds);
        if (hasNew) playAlert('new_order');
      }
    } catch (error) {
      console.warn('بارگذاری صف باریستا ناموفق بود.', error);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!token) return;

    const unsubscribe = subscribeToOrders(() => void load());
    const refreshId = window.setInterval(() => void load(), 5000);
    const tickId = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => {
      unsubscribe();
      window.clearInterval(refreshId);
      window.clearInterval(tickId);
    };
  }, [token, load]);

  /** فقط سفارشهای confirmed و preparing در صف باریستا نمایش داده میشوند. */
  const queue = useMemo(
    () =>
      [...orders]
        .filter((order) => order.status === 'confirmed' || order.status === 'preparing')
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        ),
    [orders]
  );

  const elapsedMinutes = (createdAt: string): number => {
    const created = new Date(createdAt).getTime();
    if (!Number.isFinite(created)) return 0;
    return Math.max(0, Math.floor((now - created) / 60_000));
  };

  const handleStart = async (order: BaristaOrder) => {
    if (!token || busyId) return;
    setBusyId(order.id);
    try {
      await startBaristaOrder(token, order.id);
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id ? { ...item, status: 'preparing' } : item
        )
      );
      showToast('آمادهسازی آغاز شد', `سفارش میز ${toPersianDigits(order.tableNumber)} در حال تهیه است.`);
      await load();
    } catch (error) {
      showToast(
        'خطا',
        error instanceof Error ? error.message : 'تغییر وضعیت ناموفق بود.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleFinish = async (order: BaristaOrder) => {
    if (!token || busyId) return;
    setBusyId(order.id);
    try {
      const result = await finishBaristaOrder(token, order.id);
      if (!result.ok) {
        showToast('فراخوان ویتر ناموفق بود', result.message ?? 'دوباره تلاش کنید.');
        return;
      }

      setOrders((prev) => prev.filter((item) => item.id !== order.id));
      const waiterName = result.assignedWaiter?.name || 'ویتر اختصاصیافته';
      showToast(
        'آماده و فراخوانده شد',
        `سفارش میز ${toPersianDigits(order.tableNumber)} به ${waiterName} اختصاص یافت.`
      );
      await load();
    } catch (error) {
      showToast(
        'خطا',
        error instanceof Error ? error.message : 'اتمام سفارش ناموفق بود.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto min-h-screen flex flex-col bg-[#FFF8F4] relative overflow-hidden pb-10 select-none">
      <header className="bg-[#2B1D16] text-white px-4 pt-4 pb-4 border-b border-[#BD8655]/30 relative z-10 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[#BD8655] border border-white/20 flex items-center justify-center text-white font-bold text-lg shadow-inner">
              <span className="material-symbols-outlined text-xl">local_cafe</span>
            </div>
            <div>
              <h1 className="text-xl font-bold leading-none tracking-tight">پنل باریستا</h1>
              <span className="text-xs text-[#F8BA84] font-mono">صف آمادهسازی سفارشها</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <PushToggle
              staffId={waiterSession?.staff.id}
              role="barista"
              className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 text-[#F8BA84] flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={toggleAlertsMuted}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                alertsMuted
                  ? 'bg-red-500/80 border-red-300/40 text-white'
                  : 'bg-white/10 border-white/20 text-[#F8BA84]'
              }`}
              title={alertsMuted ? 'وصل کردن صدا' : 'قطع صدا'}
            >
              <span className="material-symbols-outlined text-lg">
                {alertsMuted ? 'volume_off' : 'volume_up'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => testAlert('new_order')}
              className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 text-[#F8BA84] flex items-center justify-center transition-all cursor-pointer active:scale-95"
              title="تست صدا"
            >
              <span className="material-symbols-outlined text-lg">graphic_eq</span>
            </button>

            <button
              type="button"
              onClick={() => void logoutWaiter()}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1 transition-all cursor-pointer active:scale-95"
              title="خروج از حساب"
            >
              <span className="material-symbols-outlined text-base">logout</span>
              <span>خروج</span>
            </button>
          </div>
        </div>

        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#00377B] border border-white/20 flex items-center justify-center text-white font-bold shrink-0">
              <span className="material-symbols-outlined text-xl">person</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-lg leading-tight text-white truncate">
                {waiterSession?.staff?.name || 'باریستا'}
              </span>
              <span className="text-xs text-[#F8BA84] truncate">
                کد {toPersianDigits(waiterSession?.staff?.code ?? '-')}
              </span>
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 bg-[#BD8655] px-3 py-1.5 rounded-xl text-white shrink-0">
            <span className="text-2xl font-bold font-mono">{toPersianDigits(queue.length)}</span>
            <span className="text-xs font-bold">در صف</span>
          </div>
        </div>
      </header>

      <main className="px-4 mt-4 flex-1 space-y-3">
        {loading ? (
          <div className="p-6 text-center bg-white border border-[#EADBCE] rounded-2xl text-[#6E6B67] font-bold">
            در حال بارگذاری صف سفارشها...
          </div>
        ) : queue.length === 0 ? (
          <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-900">
            <span className="material-symbols-outlined text-2xl text-emerald-600">
              check_circle
            </span>
            <div>
              <p className="font-bold text-base">صف باریستا خالی است.</p>
              <p className="text-xs text-emerald-700">سفارش جدید به صورت زنده نمایش داده میشود.</p>
            </div>
          </div>
        ) : (
          queue.map((order) => {
            const isPreparing = order.status === 'preparing';
            const minutes = elapsedMinutes(order.createdAt);

            return (
              <article
                key={order.id}
                className={`rounded-2xl bg-white border p-4 shadow-xs space-y-3 ${
                  isPreparing ? 'border-blue-200' : 'border-[#EADBCE]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#EADBCE] pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="px-3 py-1.5 rounded-xl bg-[#2B1D16] text-white flex items-baseline gap-1">
                      <span className="text-xs font-medium">میز</span>
                      <span className="text-xl font-bold font-mono leading-none">
                        {toPersianDigits(order.tableNumber)}
                      </span>
                    </div>
                    <div>
                      <h2 className="font-bold text-base text-[#1E1B18] leading-tight">
                        {isPreparing ? 'در حال آمادهسازی' : 'در صف تهیه'}
                      </h2>
                      <span className="text-xs text-[#6E6B67]">
                        {minutes > 0
                          ? `${toPersianDigits(minutes)} دقیقه از ثبت سفارش`
                          : 'همین حالا ثبت شد'}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full border font-bold shrink-0 ${
                      isPreparing
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {isPreparing ? 'preparing' : 'confirmed'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {order.items.map((item, index) => (
                    <div
                      key={`${order.id}-${index}`}
                      className="flex items-center justify-between gap-2 text-sm bg-[#FAF2EC] border border-[#EADBCE]/60 rounded-xl px-2.5 py-1.5"
                    >
                      <span className="font-bold text-[#1E1B18] truncate">{item.name}</span>
                      <span className="text-[#835428] font-mono font-bold shrink-0">
                        ×{toPersianDigits(item.quantity)}
                      </span>
                    </div>
                  ))}
                  {order.items.length === 0 && (
                    <p className="text-sm text-[#6E6B67]">اقلامی ثبت نشده است.</p>
                  )}
                </div>

                {order.note && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 text-sm">
                    <span className="material-symbols-outlined text-lg shrink-0">stylus_note</span>
                    <span>{order.note}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isPreparing || busyId === order.id}
                    onClick={() => void handleStart(order)}
                    className="py-2.5 rounded-xl border border-[#BD8655] text-[#835428] hover:bg-[#FFDCC1]/40 text-sm font-bold flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-lg">play_arrow</span>
                    <span>شروع</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isPreparing || busyId === order.id}
                    onClick={() => void handleFinish(order)}
                    className="py-2.5 rounded-xl bg-[#2B1D16] text-white hover:bg-[#3D2A20] text-sm font-bold flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-lg">room_service</span>
                    <span>پایان / فراخوان ویتر</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </main>
    </div>
  );
};
