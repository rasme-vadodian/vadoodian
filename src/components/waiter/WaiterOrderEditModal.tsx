import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MenuItem, Order } from '../../types';
import { productImageUrl } from '../../shared/image';

interface WaiterOrderEditModalProps {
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

const buildInitialItems = (order: Order): EditableItem[] =>
  order.items.map((item, index) => ({
    key: `${item.productId || 'custom'}-${index}`,
    productId: item.productId || '',
    name: item.name,
    price: item.price,
    quantity: item.quantity,
    ingredients: item.ingredients,
  }));

export const WaiterOrderEditModal: React.FC<WaiterOrderEditModalProps> = ({
  order,
  onClose,
}) => {
  const {
    products,
    updateWaiterOrderItems,
    toPersianDigits,
    formatPrice,
  } = useApp();

  const [items, setItems] = useState<EditableItem[]>(() => buildInitialItems(order));
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const availableProducts = useMemo(
    () => products.filter((product) => product.isAvailable),
    [products]
  );

  const query = searchTerm.trim().toLowerCase();
  const filteredProducts = useMemo(() => {
    if (!query) return availableProducts;
    return availableProducts.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.code.toLowerCase().includes(query) ||
        product.ingredients.toLowerCase().includes(query)
    );
  }, [availableProducts, query]);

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
          key: `menu-${product.id}-${Date.now()}`,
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

  const changeQuantity = (key: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...item, quantity: Math.max(1, item.quantity + delta) }
          : item
      )
    );
    setError('');
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
    setError('');
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const serviceFee = Math.round(subtotal * 0.1);
  const total = subtotal + serviceFee;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (items.length === 0) {
      setError('فیش باید حداقل یک قلم داشته باشد.');
      return;
    }
    if (items.some((item) => item.quantity < 1)) {
      setError('تعداد اقلام باید حداقل ۱ باشد.');
      return;
    }

    setError('');
    setIsSaving(true);
    try {
      const saved = await updateWaiterOrderItems(
        order.id,
        items.map((item) => ({
          productId: item.productId,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          ingredients: item.ingredients,
        }))
      );
      if (saved) onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="waiter-order-edit-title"
    >
      <div className="bg-white w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#EADBCE]">
        {/* Header */}
        <div className="bg-[#002252] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-2xl text-[#F8BA84]">edit_square</span>
            <div className="min-w-0">
              <h3 id="waiter-order-edit-title" className="text-lg font-bold leading-tight truncate">
                ویرایش اقلام فیش #{toPersianDigits(order.number ?? '-')}
              </h3>
              <p className="text-[11px] text-white/70 mt-0.5">
                میز {toPersianDigits(order.tableNumber)} • افزایش، کاهش یا حذف محصولات
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="w-8 h-8 rounded-lg text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
            title="بستن"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-start gap-2">
                <span className="material-symbols-outlined text-lg shrink-0">error</span>
                <span>{error}</span>
              </div>
            )}

            {/* Current items */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-base text-[#002252] flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-lg text-[#BD8655]">restaurant_menu</span>
                  اقلام فعلی فیش
                </h4>
                <span className="text-xs font-bold text-[#6E6B67]">
                  {toPersianDigits(items.length)} قلم
                </span>
              </div>

              {items.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-[#EADBCE] bg-[#FAF2EC]/60 text-center text-sm font-bold text-[#6E6B67]">
                  فیش خالی است؛ از منوی پایین محصول اضافه کنید.
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.key}
                      className="rounded-2xl border border-[#EADBCE] bg-[#FAF2EC]/50 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-[#1E1B18] truncate">{item.name}</p>
                          <p className="text-[11px] text-[#6E6B67]">
                            {formatPrice(item.price)} تومان
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.key)}
                          className="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="حذف قلم"
                        >
                          <span className="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => changeQuantity(item.key, -1)}
                            disabled={item.quantity <= 1}
                            className="w-8 h-8 rounded-full bg-white border border-[#EADBCE] text-[#002252] flex items-center justify-center font-bold text-lg transition-transform active:scale-90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title="کاهش تعداد"
                          >
                            −
                          </button>
                          <span className="font-bold text-lg text-[#002252] min-w-[1.5rem] text-center font-mono">
                            {toPersianDigits(item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQuantity(item.key, 1)}
                            className="w-8 h-8 rounded-full bg-[#002252] text-white flex items-center justify-center font-bold text-lg transition-transform active:scale-90 cursor-pointer"
                            title="افزایش تعداد"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-bold text-sm text-[#002252] font-mono">
                          {formatPrice(item.price * item.quantity)}{' '}
                          <span className="text-[10px] font-normal text-[#6E6B67]">تومان</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Add products */}
            <section className="rounded-2xl border border-[#EADBCE] p-3 space-y-2.5">
              <h4 className="font-bold text-base text-[#002252] flex items-center gap-1.5">
                <span className="material-symbols-outlined text-lg text-[#BD8655]">add_circle</span>
                افزودن محصول از منو
              </h4>

              <div className="relative">
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6B67] text-lg pointer-events-none">
                  search
                </span>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="جستجوی نام یا کد محصول..."
                  className="w-full bg-[#FAF2EC] text-[#1E1B18] text-sm pr-9 pl-3 py-2 rounded-xl border border-[#EADBCE] outline-none focus:bg-white focus:border-[#002252] transition-colors"
                />
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {filteredProducts.length === 0 ? (
                  <div className="p-3 text-center text-xs text-[#6E6B67]">
                    محصول موجودی مطابق جستجو یافت نشد.
                  </div>
                ) : (
                  filteredProducts.map((product) => (
                    <button
                      type="button"
                      key={product.id}
                      onClick={() => addProduct(product)}
                      className="w-full flex items-center justify-between gap-2 p-2 rounded-xl border border-[#EADBCE] bg-[#FAF2EC]/40 hover:bg-[#FAF2EC] hover:border-[#BD8655] transition-colors text-right cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={productImageUrl(product.image)}
                          alt={product.name}
                          className="w-9 h-9 rounded-lg object-cover border border-[#EADBCE] shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold text-sm text-[#002252] truncate">
                            {product.name}
                          </span>
                          <span className="text-[11px] text-[#6E6B67]">
                            {formatPrice(product.price)} تومان
                          </span>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-xl text-[#835428] shrink-0">
                        add
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>

            {/* Summary */}
            <section className="rounded-2xl bg-[#FAF2EC] border border-[#EADBCE] p-3 space-y-2 text-sm">
              <div className="flex items-center justify-between text-[#6E6B67]">
                <span>جمع اقلام</span>
                <span className="font-bold text-[#1E1B18]">
                  {formatPrice(subtotal)} تومان
                </span>
              </div>
              <div className="flex items-center justify-between text-[#6E6B67]">
                <span>حق سرویس (۱۰٪)</span>
                <span className="font-bold text-[#1E1B18]">
                  {formatPrice(serviceFee)} تومان
                </span>
              </div>
              <div className="h-px bg-[#EADBCE]" />
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#835428]">مبلغ نهایی فیش</span>
                <span className="font-bold text-lg text-[#002252] font-mono">
                  {formatPrice(total)}{' '}
                  <span className="text-xs font-normal text-[#835428]">تومان</span>
                </span>
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="p-3 bg-[#FAF2EC] border-t border-[#EADBCE] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#EADBCE] text-[#1E1B18] font-bold text-sm hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-40"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSaving || items.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#002252] text-white font-bold text-sm hover:bg-[#00377B] shadow-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-lg">
                {isSaving ? 'hourglass_top' : 'save'}
              </span>
              <span>{isSaving ? 'در حال ذخیره...' : 'ذخیره تغییرات فیش'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
