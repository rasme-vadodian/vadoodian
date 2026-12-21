import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MenuItem, Order } from '../../types';

interface OrderEditModalProps {
  order: Order;
  onClose: () => void;
}

interface EditableItem {
  key: string;
  productId: string;
  name: string;
  price: number;
  quantity: number;
  ingredients?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUuid = (value: string) => UUID_PATTERN.test(value);

const buildInitialItems = (order: Order): EditableItem[] =>
  order.items.map((item, index) => ({
    key: `${item.productId || 'custom'}-${index}`,
    productId: item.productId || '',
    name: item.name,
    price: item.price,
    quantity: item.quantity,
    ingredients: item.ingredients,
  }));

export const OrderEditModal: React.FC<OrderEditModalProps> = ({ order, onClose }) => {
  const {
    products,
    tables,
    waiters,
    updateOrder,
    toPersianDigits,
    formatPrice,
  } = useApp();

  const [items, setItems] = useState<EditableItem[]>(() => buildInitialItems(order));
  const [tableNumber, setTableNumber] = useState<number>(order.tableNumber);
  const [waiterId, setWaiterId] = useState<string>(order.waiterId ?? '');
  const [note, setNote] = useState<string>(order.guestNote ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'pos' | 'online'>(
    order.paymentMethod === 'online' ? 'online' : 'pos'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const tableNumbers = Array.from(
    new Set([...tables.map((table) => table.id), order.tableNumber])
  ).sort((a, b) => a - b);

  const currentWaiterMissing =
    Boolean(order.waiterId) && !waiters.some((waiter) => waiter.id === order.waiterId);

  const query = searchTerm.trim().toLowerCase();
  const filteredProducts = products.filter((product) => {
    if (!query) return true;
    return (
      product.name.toLowerCase().includes(query) ||
      product.code.toLowerCase().includes(query) ||
      product.ingredients.toLowerCase().includes(query)
    );
  });

  const addProduct = (product: MenuItem) => {
    setItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.productId === product.id);
      if (existingIndex >= 0) {
        return prev.map((item, index) =>
          index === existingIndex ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          key: `new-${product.id}-${Date.now()}`,
          productId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
          ingredients: product.ingredients,
        },
      ];
    });
    setError('');
  };

  const setQuantity = (key: string, quantity: number) => {
    const next = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, quantity: next } : item))
    );
  };

  const setPrice = (key: string, price: number) => {
    const next = Number.isFinite(price) ? Math.max(0, Math.round(price)) : 0;
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, price: next } : item))
    );
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const serviceFee = Math.round(subtotal * 0.1);
  const total = subtotal + serviceFee;

  const validate = (): string => {
    if (items.length === 0) return 'سفارش باید حداقل یک قلم داشته باشد.';
    if (items.some((item) => !item.name.trim())) return 'نام همه اقلام باید مشخص باشد.';
    if (items.some((item) => !Number.isFinite(item.price) || item.price < 0)) {
      return 'قیمت واحد اقلام نمی‌تواند منفی باشد.';
    }
    if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity < 1)) {
      return 'تعداد اقلام باید حداقل ۱ باشد.';
    }
    return '';
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setIsSaving(true);
    try {
      const saved = await updateOrder(order.id, {
        items: items.map((item) => ({
          menuItemId: isUuid(item.productId) ? item.productId : null,
          name: item.name.trim(),
          unitPrice: Math.round(item.price),
          quantity: Math.round(item.quantity),
          ingredients: item.ingredients ?? null,
        })),
        note: note.trim(),
        tableNumber,
        waiterId: waiterId || null,
        paymentMethod,
      });

      if (saved) onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-edit-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-[#EADBCE]">
        {/* Header */}
        <div className="bg-[#002252] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-2xl text-[#F8BA84]">edit_square</span>
            <div>
              <h3 id="order-edit-title" className="text-xl font-bold">
                ویرایش سفارش #{toPersianDigits(order.number ?? '-')}
              </h3>
              <p className="text-xs text-white/70 mt-0.5">
                میز فعلی: میز {toPersianDigits(order.tableNumber)} • وضعیت سفارش تغییر نمی‌کند
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="text-white hover:bg-white/10 rounded-lg p-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="بستن"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">error</span>
                <span>{error}</span>
              </div>
            )}

            {/* Order meta */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-[#6E6B67]">میز سفارش</label>
                <select
                  value={tableNumber}
                  onChange={(event) => setTableNumber(Number(event.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base font-bold text-[#002252] outline-none focus:border-[#002252]"
                >
                  {tableNumbers.map((number) => (
                    <option key={number} value={number}>
                      میز {toPersianDigits(number)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-[#6E6B67]">مهماندار ثبت‌کننده</label>
                <select
                  value={waiterId}
                  onChange={(event) => setWaiterId(event.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base font-bold text-[#002252] outline-none focus:border-[#002252]"
                >
                  <option value="">بدون مهماندار</option>
                  {currentWaiterMissing && order.waiterId && (
                    <option value={order.waiterId}>{order.waiterName}</option>
                  )}
                  {waiters.map((waiter) => (
                    <option key={waiter.id} value={waiter.id}>
                      {waiter.name}
                      {waiter.role === 'barista' ? ' (باریستا)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-[#6E6B67]">روش پرداخت</label>
                <select
                  value={paymentMethod}
                  onChange={(event) =>
                    setPaymentMethod(event.target.value === 'online' ? 'online' : 'pos')
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-base font-bold text-[#002252] outline-none focus:border-[#002252]"
                >
                  <option value="pos">کارتخوان / پرداخت در محل</option>
                  <option value="online">پرداخت آنلاین</option>
                </select>
              </div>
            </div>

            {/* Items */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-lg font-bold text-[#002252] flex items-center gap-2">
                  <span className="material-symbols-outlined text-xl text-[#BD8655]">restaurant_menu</span>
                  اقلام سفارش
                </h4>
                <span className="text-sm font-bold text-[#6E6B67]">
                  {toPersianDigits(items.length)} ردیف کالا
                </span>
              </div>

              {items.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-[#EADBCE] bg-[#FAF2EC]/50 text-center text-[#6E6B67] text-sm font-bold">
                  هیچ قلمی در سفارش نیست؛ از بخش پایین قلم جدید اضافه کنید.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {items.map((item) => {
                    const product = products.find((candidate) => candidate.id === item.productId);
                    const image = product?.image || '';
                    return (
                      <div
                        key={item.key}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center p-3 rounded-xl border border-[#EADBCE] bg-[#FAF2EC]/40"
                      >
                        <div className="md:col-span-5 flex items-center gap-3 min-w-0">
                          {image && (
                            <img
                              src={image}
                              alt={item.name}
                              className="w-11 h-11 rounded-xl object-cover border border-[#EADBCE] shrink-0"
                            />
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-base text-[#002252] truncate">{item.name}</span>
                            {item.ingredients && (
                              <span className="text-xs text-[#6E6B67] line-clamp-1">{item.ingredients}</span>
                            )}
                          </div>
                        </div>

                        <div className="md:col-span-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQuantity(item.key, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            className="w-8 h-8 rounded-lg bg-white border border-[#EADBCE] text-[#002252] font-bold hover:bg-[#EADBCE] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title="کاهش تعداد"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(event) => setQuantity(item.key, Number(event.target.value))}
                            className="w-14 text-center px-2 py-1.5 rounded-lg bg-white border border-[#EADBCE] font-bold text-[#002252] outline-none focus:border-[#002252]"
                            aria-label={`تعداد ${item.name}`}
                          />
                          <button
                            type="button"
                            onClick={() => setQuantity(item.key, item.quantity + 1)}
                            className="w-8 h-8 rounded-lg bg-white border border-[#EADBCE] text-[#002252] font-bold hover:bg-[#EADBCE] transition-colors cursor-pointer"
                            title="افزایش تعداد"
                          >
                            +
                          </button>
                        </div>

                        <div className="md:col-span-2">
                          <div className="relative">
                            <input
                              type="number"
                              min={0}
                              step={1000}
                              value={item.price}
                              onChange={(event) => setPrice(item.key, Number(event.target.value))}
                              className="w-full pl-2 pr-12 py-1.5 rounded-lg bg-white border border-[#EADBCE] font-bold text-[#002252] text-sm outline-none focus:border-[#002252]"
                              aria-label={`قیمت واحد ${item.name}`}
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-[#6E6B67] pointer-events-none">
                              تومان
                            </span>
                          </div>
                        </div>

                        <div className="md:col-span-2 flex items-center justify-between gap-2">
                          <span className="font-bold text-[#002252] text-sm whitespace-nowrap">
                            {formatPrice(item.price * item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(item.key)}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="حذف قلم"
                          >
                            <span className="material-symbols-outlined text-lg">delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add products */}
            <div className="rounded-2xl border border-[#EADBCE] p-4 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-base font-bold text-[#002252] flex items-center gap-2">
                  <span className="material-symbols-outlined text-xl text-[#BD8655]">add_circle</span>
                  افزودن قلم از منو
                </h4>
                <div className="relative sm:w-64">
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6B67] text-lg pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="جستجوی نام یا کد محصول..."
                    className="w-full bg-[#FAF2EC] text-[#1E1B18] text-sm pr-9 pl-3 py-1.5 rounded-xl border border-[#EADBCE] outline-none focus:bg-white focus:border-[#002252] transition-colors"
                  />
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredProducts.length === 0 ? (
                  <div className="col-span-full p-4 text-center text-sm text-[#6E6B67]">
                    محصولی مطابق جستجو یافت نشد.
                  </div>
                ) : (
                  filteredProducts.map((product) => (
                    <button
                      type="button"
                      key={product.id}
                      onClick={() => addProduct(product)}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#EADBCE] bg-[#FAF2EC]/40 hover:bg-[#FAF2EC] hover:border-[#BD8655] transition-colors text-right cursor-pointer"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-sm text-[#002252] truncate">{product.name}</span>
                        <span className="text-xs text-[#6E6B67]">
                          {formatPrice(product.price)} تومان
                          {!product.isAvailable ? ' • ناموجود' : ''}
                        </span>
                      </div>
                      <span className="material-symbols-outlined text-xl text-[#835428] shrink-0">add</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Note */}
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-bold text-[#6E6B67]">یادداشت سفارش</label>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                placeholder="یادداشت ویژه مشتری یا آشپزخانه (اختیاری)"
                className="w-full px-3 py-2 rounded-xl bg-[#FAF2EC] border border-[#EADBCE] text-sm text-[#1E1B18] outline-none focus:bg-white focus:border-[#002252] resize-y"
              />
            </div>

            {/* Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[#FAF2EC] border border-[#EADBCE]">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[#6E6B67]">جمع اقلام</span>
                <span className="font-bold text-[#002252]">{formatPrice(subtotal)} تومان</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[#6E6B67]">حق سرویس (۱۰٪)</span>
                <span className="font-bold text-[#002252]">{formatPrice(serviceFee)} تومان</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[#835428] font-bold">مبلغ نهایی</span>
                <span className="font-bold text-xl text-[#002252]">{formatPrice(total)} تومان</span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 bg-[#FAF2EC] border-t border-[#EADBCE] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-white border border-[#EADBCE] text-[#1E1B18] font-bold hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#002252] text-white font-bold hover:bg-[#00377B] shadow-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-lg">
                {isSaving ? 'hourglass_top' : 'save'}
              </span>
              <span>{isSaving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
