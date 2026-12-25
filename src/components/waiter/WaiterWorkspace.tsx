import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { DeliveryCall, Order, StaffRole } from '../../types';
import {
  fetchStaffProfile,
  fetchWaiterDeliveries,
  markDeliveryDelivered,
  setWaiterAvailability,
} from '../../shared/api/waiter';
import { subscribeToOrders } from '../../shared/api/realtime';
import { buildRecentDays, tehranDateKey } from '../../shared/date';
import {
  isAlertsMuted,
  playAlert,
  setAlertsMuted,
  testAlert,
  unlockAlerts,
} from '../../shared/audio/alerts';
import { BaristaWorkspace } from '../barista/BaristaWorkspace';
import { PushToggle } from '../common/PushToggle';
import { WaiterOrderEditModal } from './WaiterOrderEditModal';

const statusLabel: Record<string, { label: string; className: string }> = {
  sent_to_admin: { label: 'در صف باریستا', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  confirmed: { label: 'در صف باریستا', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  pending: { label: 'در صف باریستا', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  preparing: { label: 'در حال آمادهسازی', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  in_preparation: { label: 'در حال آماده‌سازی', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  ready: { label: 'آماده سرو', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  delivered: { label: 'تحویل شده', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  paid: { label: 'بسته شده', className: 'bg-gray-100 text-gray-700 border-gray-200' },
  cancelled: { label: 'لغو شده', className: 'bg-red-50 text-red-700 border-red-200' },
};

const LAST_ORDER_TABLE_KEY = 'vadoodian_waiter_last_order_table';

export const WaiterWorkspace: React.FC = () => {
  const {
    activeWaiter,
    waiterSession,
    calls,
    orders,
    historyOrders,
    tables,
    acceptCall,
    resolveCall,
    updateOrderStatus,
    logoutWaiter,
    setSelectedTableForOrder,
    setWaiterView,
    setWaiterProfileModalOpen,
    toPersianDigits,
    formatPrice,
    showToast,
  } = useApp();

  const [manualTableNumber, setManualTableNumber] = useState('');
  const [busyCallId, setBusyCallId] = useState<string | null>(null);

  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [isAvailable, setIsAvailable] = useState(true);
  const [deliveries, setDeliveries] = useState<DeliveryCall[]>([]);
  const [busyDeliveryId, setBusyDeliveryId] = useState<string | null>(null);
  const [alertsMuted, setAlertsMutedState] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [historyDay, setHistoryDay] = useState<string>('all');
  const [lastOrderTable, setLastOrderTable] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(LAST_ORDER_TABLE_KEY);
      const num = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(num) ? num : null;
    } catch {
      return null;
    }
  });

  const token = waiterSession?.token;

  // زمان باز شدن پنل؛ برای اینکه فراخوان‌های قدیمی هنگام ورود صدا ندهند.
  const openedAtRef = useRef(Date.now());
  const seenCallsRef = useRef<Set<string>>(new Set());
  const seenDeliveriesRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    setAlertsMutedState(isAlertsMuted());
  }, []);

  // مرورگر پخش صدا را تا اولین تعامل مسدود می‌کند؛ یک بار فعالش می‌کنیم.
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
    if (!next) playAlert('call', true);
    showToast(
      next ? 'صدا قطع شد' : 'صدا وصل شد',
      next
        ? 'زنگ فراخوان و تحویل دیگر پخش نمی‌شود.'
        : 'از این پس فراخوان‌های جدید با صدا اطلاع داده می‌شوند.'
    );
  };

  // باریستا همان مسیر ورود را استفاده میکند؛ پنل خودش را در اینجا انتخاب میکند.
  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchStaffProfile(token)
      .then((profile) => {
        if (!active || !profile) return;
        setStaffRole(profile.role);
        setIsAvailable(profile.isAvailable);
      })
      .catch(() => {
        // در صورت قطع شبکه، نقش ویتر به عنوان پیشفرض باقی میماند.
      });
    return () => {
      active = false;
    };
  }, [token]);

  const loadDeliveries = useCallback(async () => {
    if (!token) return;
    try {
      const next = await fetchWaiterDeliveries(token);
      setDeliveries(next);

      const ids = next.map((delivery) => delivery.orderId);
      if (seenDeliveriesRef.current === null) {
        // اولین بار: فراخوان‌های موجود قدیمی هستند و نباید صدا بدهند.
        seenDeliveriesRef.current = new Set(ids);
      } else {
        const hasNew = ids.some((id) => !seenDeliveriesRef.current?.has(id));
        seenDeliveriesRef.current = new Set(ids);
        if (hasNew) playAlert('order_ready');
      }
    } catch (error) {
      console.warn('بارگذاری فراخوانهای تحویل ناموفق بود.', error);
    }
  }, [token]);

  useEffect(() => {
    if (staffRole !== 'waiter') return;
    void loadDeliveries();

    const unsubscribe = subscribeToOrders(
      () => void loadDeliveries(),
      () => void loadDeliveries()
    );
    const refreshId = window.setInterval(() => void loadDeliveries(), 5000);

    return () => {
      unsubscribe();
      window.clearInterval(refreshId);
    };
  }, [staffRole, loadDeliveries]);

  // فراخوان جدید مهمان: زنگ برای همهٔ ویترهای آنلاین.
  useEffect(() => {
    if (staffRole !== 'waiter') return;

    const pending = calls.filter((call) => call.status === 'pending');
    let hasNew = false;

    pending.forEach((call) => {
      if (seenCallsRef.current.has(call.id)) return;
      seenCallsRef.current.add(call.id);

      const createdAt = call.createdAt ? new Date(call.createdAt).getTime() : 0;
      // فقط فراخوانی که بعد از باز شدن پنل ساخته شده صدا می‌دهد.
      if (createdAt && createdAt >= openedAtRef.current - 2000) hasNew = true;
    });

    if (hasNew) playAlert('call');
  }, [calls, staffRole]);

  const handleToggleAvailability = async () => {
    if (!token) return;
    const next = !isAvailable;
    setIsAvailable(next);
    try {
      await setWaiterAvailability(token, next);
      showToast(
        next ? 'در دسترس' : 'در دسترس نیستید',
        next
          ? 'سفارشهای آماده دوباره به شما اختصاص داده میشود.'
          : 'دیگر سفارشی به شما اختصاص داده نخواهد شد.'
      );
    } catch (error) {
      setIsAvailable(!next);
      showToast('خطا', error instanceof Error ? error.message : 'تغییر وضعیت ناموفق بود.');
    }
  };

  const deliverOrder = async (orderId: string, tableNumber: number) => {
    if (!token || busyDeliveryId) return;
    setBusyDeliveryId(orderId);
    try {
      await markDeliveryDelivered(token, orderId);
      setDeliveries((prev) => prev.filter((item) => item.orderId !== orderId));
      showToast('تحویل ثبت شد', `سفارش میز ${toPersianDigits(tableNumber)} تحویل داده شد.`);
    } catch (error) {
      showToast('خطا', error instanceof Error ? error.message : 'ثبت تحویل ناموفق بود.');
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleDelivered = async (delivery: DeliveryCall) => {
    await deliverOrder(delivery.orderId, delivery.tableNumber);
  };

  const recentDays = buildRecentDays();
  const todayKey = recentDays[0].key;

  // فقط فراخوان‌های امروز و حل‌نشده در صفحه ویتر دیده می‌شوند.
  const todaysCalls = calls.filter((call) => {
    if (call.status === 'resolved') return false;
    return !call.createdAt || tehranDateKey(call.createdAt) === todayKey;
  });
  const pendingCalls = todaysCalls.filter((c) => c.status === 'pending');

  const todaysDeliveries = deliveries.filter((delivery) => {
    const stamp = delivery.calledAt || delivery.readyAt || delivery.createdAt;
    return !stamp || tehranDateKey(stamp) === todayKey;
  });

  // سفارش‌های تحویل‌شده به سابقه منتقل می‌شوند و در «سفارش‌های جاری» نمی‌مانند.
  const activeOrders = orders.filter(
    (o) => !['paid', 'cancelled', 'delivered'].includes(o.dbStatus ?? o.status)
  );

  const filteredHistory =
    historyDay === 'all'
      ? historyOrders
      : historyOrders.filter(
          (order) => order.createdAt && tehranDateKey(order.createdAt) === historyDay
        );

  const canResumeLastOrder =
    lastOrderTable !== null && tables.some((t) => t.id === lastOrderTable);

  const openOrderTaking = (tableNumber: number) => {
    try {
      localStorage.setItem(LAST_ORDER_TABLE_KEY, String(tableNumber));
    } catch {
      // اگر ذخیره‌سازی مرورگر در دسترس نبود، جریان عادی ادامه پیدا می‌کند.
    }
    setLastOrderTable(tableNumber);
    setSelectedTableForOrder(tableNumber);
    setWaiterView('waiter_ordering', tableNumber);
  };

  // اگر ویتر از صفحه سفارش خارج شد، از نوار پایین دوباره وارد همان میز می‌شود.
  const handleResumeOrder = () => {
    if (lastOrderTable !== null && tables.some((t) => t.id === lastOrderTable)) {
      openOrderTaking(lastOrderTable);
      return;
    }
    document
      .getElementById('manual-table-order')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleManualTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tableNum = parseInt(manualTableNumber, 10);
    if (!tableNum || !tables.some((t) => t.id === tableNum)) {
      showToast('خطا', 'شماره میز معتبر نیست. شماره میزهای فعال را از فهرست انتخاب کنید.');
      return;
    }
    openOrderTaking(tableNum);
  };

  const handleAccept = (callId: string) => {
    const call = calls.find((item) => item.id === callId);
    if (call) {
      try {
        localStorage.setItem(LAST_ORDER_TABLE_KEY, String(call.tableNumber));
      } catch {
        // نادیده گرفتن خطای دسترسی به localStorage
      }
      setLastOrderTable(call.tableNumber);
    }
    setBusyCallId(callId);
    acceptCall(callId);
    window.setTimeout(() => setBusyCallId(null), 800);
  };

  const handleResolve = (callId: string) => {
    setBusyCallId(callId);
    resolveCall(callId);
    window.setTimeout(() => setBusyCallId(null), 800);
  };

  // باریستا با همان کد کاربری وارد میشود، اما پنل مخصوص خود را میبیند.
  if (staffRole === 'barista') return <BaristaWorkspace />;

  return (
    <div className="w-full max-w-md mx-auto min-h-screen flex flex-col bg-[#FFF8F4] relative overflow-hidden pb-40 select-none">
      {/* Top Header */}
      <header className="bg-[#002252] text-white px-4 pt-4 pb-4 border-b border-[#00377B] relative z-10 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[#00377B] border border-white/20 flex items-center justify-center text-white font-bold text-lg shadow-inner">
              <span className="material-symbols-outlined text-xl">restaurant_menu</span>
            </div>
            <div>
              <h1 className="text-xl font-bold leading-none tracking-tight">کافه و موزه ودودیان</h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <PushToggle
              staffId={waiterSession?.staff.id}
              role="waiter"
              className="w-8 h-8 rounded-full bg-white/10 border border-white/20 text-[#FFDCC1] flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={toggleAlertsMuted}
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                alertsMuted
                  ? 'bg-red-500/80 border-red-300/40 text-white'
                  : 'bg-white/10 border-white/20 text-[#FFDCC1]'
              }`}
              title={alertsMuted ? 'وصل کردن صدا' : 'قطع صدا'}
            >
              <span className="material-symbols-outlined text-lg">
                {alertsMuted ? 'volume_off' : 'volume_up'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => testAlert('call')}
              className="w-8 h-8 rounded-full bg-white/10 border border-white/20 text-[#FFDCC1] flex items-center justify-center transition-all cursor-pointer active:scale-95"
              title="تست صدا"
            >
              <span className="material-symbols-outlined text-lg">graphic_eq</span>
            </button>
          </div>
        </div>
      </header>

      {/* Compact Status Strip: Active Calls + Availability */}
      <section className="px-4 pt-2.5 pb-2 bg-[#FAF2EC] border-b border-[#EADBCE]">
        <div className="bg-white rounded-2xl border border-[#EADBCE] shadow-xs px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`material-symbols-outlined text-xl shrink-0 ${
                pendingCalls.length ? 'text-red-600 animate-bounce' : 'text-red-400'
              }`}
            >
              notifications_active
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-[#1E1B18] whitespace-nowrap">فراخوان‌های فعال</span>
              <span className="flex items-baseline gap-0.5 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-lg text-red-700 shrink-0">
                <span className="text-sm font-bold font-mono leading-none">
                  {toPersianDigits(pendingCalls.length)}
                </span>
                <span className="text-[10px] font-bold leading-none">میز</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[11px] font-bold whitespace-nowrap ${
                isAvailable ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {isAvailable ? 'در دسترس' : 'در دسترس نیستم'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isAvailable}
              onClick={() => void handleToggleAvailability()}
              className={`shrink-0 w-11 h-6 rounded-full p-0.5 flex items-center transition-colors cursor-pointer ${
                isAvailable ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
              title="تغییر در دسترس بودن"
            >
              <span
                className={`w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                  isAvailable ? '-translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      <main className="px-4 mt-3 space-y-4 flex-1">
        {/* Ready Delivery Calls */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-700 text-xl">room_service</span>
              <h3 className="font-bold text-lg text-[#002252] leading-tight">فراخوان تحویل سفارش</h3>
            </div>
            <span className="text-xs bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full font-bold">
              {toPersianDigits(todaysDeliveries.length)} آماده
            </span>
          </div>

          {todaysDeliveries.length === 0 ? (
            <p className="text-center text-sm text-[#6E6B67] py-4 bg-white border border-[#EADBCE] rounded-2xl">
              سفارش آمادهای به شما اختصاص نیافته است.
            </p>
          ) : (
            todaysDeliveries.map((delivery) => (
              <article
                key={delivery.id}
                className="rounded-2xl bg-white border border-emerald-300 p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#EADBCE] pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white flex items-baseline gap-1">
                      <span className="text-xs font-medium">میز</span>
                      <span className="text-xl font-bold font-mono leading-none">
                        {toPersianDigits(delivery.tableNumber)}
                      </span>
                    </div>
                    <div>
                      <h4 className="font-bold text-base text-[#1E1B18] leading-tight">
                        فراخوان تحویل فیش #{toPersianDigits(delivery.number)}
                      </h4>
                      <span className="text-xs text-[#6E6B67]">
                        {delivery.calledAt || delivery.readyAt
                          ? `آماده شده ${new Date(delivery.readyAt || delivery.calledAt || '').toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`
                          : 'همین حالا'}
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full border font-bold shrink-0 bg-emerald-50 text-emerald-800 border-emerald-200">
                    ready
                  </span>
                </div>

                <div className="space-y-1.5">
                  {delivery.items.map((item, index) => (
                    <div
                      key={`${delivery.id}-${index}`}
                      className="flex items-center justify-between gap-2 text-sm bg-[#FAF2EC] border border-[#EADBCE]/60 rounded-xl px-2.5 py-1.5"
                    >
                      <span className="font-bold text-[#1E1B18] truncate">{item.name}</span>
                      <span className="text-[#835428] font-mono font-bold shrink-0">
                        ×{toPersianDigits(item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {delivery.note && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 text-sm">
                    <span className="material-symbols-outlined text-lg shrink-0">stylus_note</span>
                    <span>{delivery.note}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={busyDeliveryId === delivery.id}
                  onClick={() => void handleDelivered(delivery)}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-lg">check_circle</span>
                  <span>تحویل داده شد</span>
                </button>
              </article>
            ))
          )}
        </section>

        {/* Calls */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#BD8655] text-xl">notifications</span>
              <h3 className="font-bold text-lg text-[#002252] leading-tight">درخواست‌های مهمانان</h3>
            </div>
            <span className="text-xs bg-[#FFDCC1] text-[#835428] px-2.5 py-0.5 rounded-full font-bold">
              {toPersianDigits(todaysCalls.length)} درخواست
            </span>
          </div>

          {todaysCalls.length === 0 ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-900">
              <span className="material-symbols-outlined text-2xl text-emerald-600">check_circle</span>
              <div>
                <p className="font-bold text-base">در حال حاضر درخواست بازی وجود ندارد.</p>
                <p className="text-xs text-emerald-700">آماده دریافت فراخوان‌های بعدی از سر میزها</p>
              </div>
            </div>
          ) : (
            todaysCalls.map((call) => (
              <div
                key={call.id}
                className={`rounded-2xl border p-3.5 shadow-xs space-y-3 transition-colors ${
                  call.status === 'pending'
                    ? 'bg-red-50 border-2 border-red-500 shadow-red-100/60'
                    : 'bg-amber-50/60 border-amber-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`px-3 py-1.5 rounded-xl flex items-baseline gap-1 border ${
                        call.status === 'pending'
                          ? 'bg-red-600 border-red-700 text-white'
                          : 'bg-amber-100 border-amber-300 text-amber-900'
                      }`}
                    >
                      <span className="text-xs font-medium">میز</span>
                      <span className="text-xl font-bold font-mono leading-none">
                        {toPersianDigits(call.tableNumber)}
                      </span>
                    </div>
                    <div>
                      <h4 className="font-bold text-base text-[#1E1B18] leading-tight">
                        {call.type === 'bill_request'
                          ? 'درخواست صورتحساب'
                          : call.type === 'service_refill'
                          ? 'درخواست سفارش / سرویس'
                          : 'فراخوان مهماندار'}
                      </h4>
                      <span className="text-xs text-[#6E6B67]">
                        {call.minutesAgo > 0
                          ? `${toPersianDigits(call.minutesAgo)} دقیقه پیش`
                          : 'همین حالا'}{' '}
                        • {call.time}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[11px] px-2.5 py-1 rounded-full border font-bold shrink-0 flex items-center gap-1 ${
                      call.status === 'pending'
                        ? 'bg-red-600 text-white border-red-700'
                        : 'bg-amber-100 text-amber-900 border-amber-300'
                    }`}
                  >
                    {call.status === 'pending' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    )}
                    <span>{call.status === 'pending' ? 'فراخوان جدید' : 'در حال بررسی'}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleAccept(call.id)}
                    className="bg-[#002252] hover:bg-[#00377B] text-white py-2.5 px-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-lg">receipt_long</span>
                    <span>پذیرش و ثبت سفارش</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleResolve(call.id)}
                    className="bg-white border border-[#EADBCE] text-[#002252] hover:bg-[#FAF2EC] py-2.5 px-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-lg text-emerald-700">check</span>
                    <span>انجام شد</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Active Orders */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#BD8655] text-xl">receipt_long</span>
              <h3 className="font-bold text-lg text-[#002252] leading-tight">سفارش‌های جاری</h3>
            </div>
            <span className="text-xs bg-[#FFDCC1] text-[#835428] px-2.5 py-0.5 rounded-full font-bold">
              {toPersianDigits(activeOrders.length)} سفارش فعال
            </span>
          </div>

          {activeOrders.length === 0 ? (
            <p className="text-center text-sm text-[#6E6B67] py-4 bg-white border border-[#EADBCE] rounded-2xl">
              سفارش جاری برای سالن ثبت نشده است.
            </p>
          ) : (
            activeOrders.map((order) => {
              const meta = statusLabel[order.dbStatus ?? order.status] || statusLabel.pending;
              const nextAction = (() => {
                switch (order.dbStatus) {
                  case 'sent_to_admin':
                  case 'confirmed':
                  case 'in_preparation':
                  case 'preparing':
                    return null;
                  case 'ready':
                    return { kind: 'deliver' as const, label: 'تحویل داده شد', icon: 'room_service' };
                  case 'delivered':
                    return { kind: 'close' as const, label: 'بستن فیش', icon: 'receipt_long' };
                  default:
                    return null;
                }
              })();
              return (
                <div key={order.id} className="rounded-2xl bg-white border border-[#EADBCE] shadow-xs p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EADBCE] pb-2.5 gap-2">
                    <div className="flex items-center gap-2">
                      <div className="px-2.5 py-1 rounded-xl bg-[#002252] text-white font-bold text-sm font-mono">
                        میز {toPersianDigits(order.tableNumber)}
                      </div>
                      <div>
                        <h4 className="font-bold text-base text-[#1E1B18] leading-tight">
                          فیش #{toPersianDigits(order.number ?? '-')}
                        </h4>
                        <span className="text-xs text-[#6E6B67]">
                          {order.time} • {toPersianDigits(order.items.length)} قلم
                        </span>
                      </div>
                    </div>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-bold shrink-0 ${meta.className}`}>
                      {meta.label}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {order.items.map((item, idx) => (
                      <div
                        key={`${order.id}-${idx}`}
                        className="flex items-center justify-between gap-2 text-sm bg-[#FAF2EC] border border-[#EADBCE]/60 rounded-xl px-2.5 py-1.5"
                      >
                        <span className="font-bold text-[#1E1B18] truncate">
                          {item.name}
                          <span className="text-[#835428] font-mono mr-1">×{toPersianDigits(item.quantity)}</span>
                        </span>
                        <span className="text-[#6E6B67] font-mono shrink-0">
                          {formatPrice(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-[#EADBCE] pt-2">
                    <span className="text-sm text-[#6E6B67]">مبلغ فیش</span>
                    <span className="font-bold text-lg text-[#002252]">
                      {formatPrice(order.total)} <span className="text-xs text-[#835428]">تومان</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingOrder(order)}
                      className="py-2 rounded-xl border border-dashed border-[#BD8655] text-[#835428] hover:bg-[#FFDCC1]/30 text-sm font-bold flex items-center justify-center gap-1 transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-lg">edit</span>
                      <span>کم/زیاد اقلام</span>
                    </button>

                    {nextAction ? (
                      <button
                        type="button"
                        disabled={busyDeliveryId === order.id}
                        onClick={() => {
                          if (nextAction.kind === 'deliver') {
                            void deliverOrder(order.id, order.tableNumber);
                          } else {
                            updateOrderStatus(order.id, 'paid');
                          }
                        }}
                        className={`py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-60 ${
                          nextAction.kind === 'deliver'
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            : 'bg-[#002252] text-white hover:bg-[#00377B]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-lg">{nextAction.icon}</span>
                        <span>{nextAction.label}</span>
                      </button>
                    ) : (
                      <span className={`py-2 rounded-xl border text-sm font-bold flex items-center justify-center gap-1 ${meta.className}`}>
                        <span className="material-symbols-outlined text-lg">
                          {order.dbStatus === 'ready' ? 'room_service' : 'hourglass_top'}
                        </span>
                        <span>{meta.label}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>

        {/* Completed Orders History (last 5 days) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#BD8655] text-xl">history</span>
              <h3 className="font-bold text-lg text-[#002252] leading-tight">
                سفارش‌های انجام‌شدهٔ اخیر
              </h3>
            </div>
            <span className="text-xs bg-[#FFDCC1] text-[#835428] px-2.5 py-0.5 rounded-full font-bold">
              {toPersianDigits(filteredHistory.length)} فیش
            </span>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setHistoryDay('all')}
              className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                historyDay === 'all'
                  ? 'bg-[#002252] text-white border-[#002252]'
                  : 'bg-white text-[#6E6B67] border-[#EADBCE] hover:bg-[#FAF2EC]'
              }`}
            >
              ۵ روز اخیر
            </button>
            {recentDays.map((day) => (
              <button
                key={day.key}
                type="button"
                onClick={() => setHistoryDay(day.key)}
                className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  historyDay === day.key
                    ? 'bg-[#002252] text-white border-[#002252]'
                    : 'bg-white text-[#6E6B67] border-[#EADBCE] hover:bg-[#FAF2EC]'
                }`}
              >
                {day.label}
              </button>
            ))}
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-center text-sm text-[#6E6B67] py-4 bg-white border border-[#EADBCE] rounded-2xl">
              سفارش انجام‌شده‌ای در این بازه ثبت نشده است.
            </p>
          ) : (
            filteredHistory.map((order) => {
              const meta = statusLabel[order.dbStatus ?? order.status] ?? statusLabel.delivered;
              return (
                <div
                  key={order.id}
                  className="rounded-2xl bg-white border border-[#EADBCE] shadow-xs p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2.5 py-1 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-[#002252] font-bold text-sm font-mono shrink-0">
                        میز {toPersianDigits(order.tableNumber)}
                      </span>
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-[#1E1B18] leading-tight truncate">
                          فیش #{toPersianDigits(order.number ?? '-')}
                        </h4>
                        <span className="text-[11px] text-[#6E6B67]">
                          {order.date} • {order.time}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border font-bold shrink-0 ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <div className="text-xs text-[#6E6B67] leading-relaxed break-words">
                    {order.items
                      .map((item) => `${item.name} ×${toPersianDigits(item.quantity)}`)
                      .join(' • ')}
                  </div>

                  <div className="flex items-center justify-between border-t border-[#EADBCE] pt-2">
                    <span className="text-xs text-[#6E6B67]">
                      {toPersianDigits(order.items.length)} قلم
                    </span>
                    <span className="font-bold text-base text-[#002252]">
                      {formatPrice(order.total)}{' '}
                      <span className="text-xs text-[#835428]">تومان</span>
                    </span>
                  </div>

                  {order.dbStatus === 'delivered' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingOrder(order)}
                        className="py-2 rounded-xl border border-dashed border-[#BD8655] text-[#835428] hover:bg-[#FFDCC1]/30 text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-base">edit</span>
                        <span>کم/زیاد اقلام</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(order.id, 'paid')}
                        className="py-2 rounded-xl bg-[#002252] text-white hover:bg-[#00377B] text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-base">receipt_long</span>
                        <span>بستن فیش</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>

        {/* Manual Table Order Section */}
        <section
          id="manual-table-order"
          className="rounded-2xl bg-white border border-[#EADBCE] shadow-xs p-4 space-y-3"
        >
          <div className="flex items-center gap-2 border-b border-[#EADBCE] pb-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#FAF2EC] text-[#002252] flex items-center justify-center">
              <span className="material-symbols-outlined text-lg">table_restaurant</span>
            </span>
            <h3 className="font-bold text-base text-[#002252] leading-tight">انتخاب دستی میز و ثبت سفارش</h3>
          </div>

          <form onSubmit={handleManualTableSubmit} className="flex flex-col gap-3">
            <div className="relative w-full">
              <input
                type="number"
                min={1}
                value={manualTableNumber}
                onChange={(e) => setManualTableNumber(e.target.value)}
                placeholder="شماره میز"
                className="w-full bg-[#FAF2EC] border-2 border-[#EADBCE] focus:border-[#002252] rounded-xl px-4 py-2.5 text-center text-2xl font-bold font-mono text-[#002252] outline-none"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6E6B67] text-xs pointer-events-none font-bold">
                شماره میز:
              </span>
            </div>

            <button
              type="submit"
              className="w-full bg-[#002252] hover:bg-[#00377B] text-white py-3 px-4 rounded-xl font-bold text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl">note_add</span>
              <span>ورود و ثبت سفارش میز</span>
            </button>
          </form>
        </section>
      </main>

      {/* Fixed Bottom Area */}
      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40">
        {/* Waiter Identity Strip */}
        <div className="px-3 pb-2 bg-[#FFF8F4]/95 backdrop-blur-md">
          <div className="rounded-2xl p-2.5 bg-[#002252] border border-[#00377B] flex items-center gap-2.5 shadow-sm">
            <div className="w-9 h-9 rounded-full bg-[#BD8655] border border-white/20 flex items-center justify-center text-white font-bold shrink-0">
              <span className="material-symbols-outlined text-xl">person</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-base leading-tight text-white truncate">
                {activeWaiter ? activeWaiter.name : 'مهماندار'}
              </span>
              <span className="text-xs text-[#FFDCC1] truncate">
                کد {activeWaiter ? toPersianDigits(activeWaiter.code) : '-'}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white/95 backdrop-blur-md border-t border-[#EADBCE] px-3 py-2 grid grid-cols-3 items-center gap-2">
        <button
          type="button"
          onClick={() => setWaiterProfileModalOpen(true)}
          className="flex flex-col items-center gap-0.5 text-[#00377B] cursor-pointer hover:opacity-80 transition-opacity"
        >
          <div className="w-8 h-8 rounded-full bg-[#FAF2EC] flex items-center justify-center text-[#00377B]">
            <span className="material-symbols-outlined text-xl">person</span>
          </div>
          <p className="text-[11px] font-bold whitespace-nowrap">پروفایل و عملکرد</p>
        </button>

        <button
          type="button"
          onClick={handleResumeOrder}
          className="flex flex-col items-center gap-0.5 text-white cursor-pointer hover:opacity-90 transition-opacity"
        >
          <div className="h-8 px-4 rounded-full bg-[#002252] flex items-center justify-center text-white shadow-sm">
            <span className="material-symbols-outlined text-lg">restaurant_menu</span>
          </div>
          <p className="text-[11px] font-bold whitespace-nowrap text-[#002252]">
            {canResumeLastOrder
              ? `سفارش میز ${toPersianDigits(lastOrderTable ?? '')}`
              : 'ثبت سفارش'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => void logoutWaiter()}
          className="flex flex-col items-center gap-0.5 text-red-700 cursor-pointer hover:opacity-80 transition-opacity"
        >
          <div className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center text-red-700">
            <span className="material-symbols-outlined text-xl">logout</span>
          </div>
          <p className="text-[11px] font-bold whitespace-nowrap">خروج از حساب</p>
        </button>
        </div>
      </div>

      {editingOrder && (
        <WaiterOrderEditModal
          order={editingOrder}
          onClose={() => setEditingOrder(null)}
        />
      )}
    </div>
  );
};
