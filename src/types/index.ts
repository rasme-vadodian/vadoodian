export type CategoryId = 'hot' | 'cold' | 'snack' | 'dessert';

export interface MenuItem {
  id: string;
  name: string;
  code: string;
  category: string;
  price: number;
  ingredients: string;
  story: string;
  image: string;
  isAvailable: boolean;
  isFeatured: boolean;
  showInQR: boolean;
}

export type StaffRole = 'admin' | 'waiter' | 'barista';

export interface Waiter {
  id: string;
  name: string;
  code: string;
  /** فقط در داده‌های نمونه استفاده می‌شد؛ دیگر از دیتابیس خوانده نمی‌شود. */
  pin: string;
  ordersCount: number;
  totalSales: number;
  todayOrders: number;
  monthOrders: number;
  isActive?: boolean;
  role?: StaffRole;
  isAvailable?: boolean;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  ingredients?: string;
  image?: string;
}

export interface Order {
  id: string;
  /** شماره فیش قابل نمایش (از دیتابیس) */
  number?: number;
  /** وضعیت خام دیتابیس؛ برای جلوگیری از گم‌شدن معنی ready/cancelled */
  dbStatus?: string;
  tableNumber: number;
  waiterId?: string | null;
  waiterName: string;
  waiterCode: string;
  status:
    | 'confirmed'
    | 'preparing'
    | 'ready'
    | 'delivered'
    | 'paid'
    | 'cancelled'
    | 'pending'
    | 'in_preparation';
  time: string;
  date: string;
  createdAt?: string;
  /** ویترِ در دسترسی که سفارش آماده به او اختصاص یافته است. */
  assignedWaiterId?: string | null;
  readyAt?: string;
  deliveryCallSentAt?: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  serviceFee: number;
  total: number;
  guestNote?: string;
  paymentMethod: 'pos' | 'online';
  isPaid: boolean;
}

export interface TableItem {
  id: number;
  dbId?: string;
  capacity: number;
  status: 'available' | 'occupied' | 'calling_waiter' | 'in_preparation';
  activeReceiptId?: string;
  qrToken?: string;
}

export interface WaiterCall {
  id: string;
  tableNumber: number;
  tableName: string;
  time: string;
  minutesAgo: number;
  type: 'call_waiter' | 'bill_request' | 'service_refill';
  status: 'pending' | 'accepted' | 'resolved';
  createdAt?: string;
  note?: string;
}

export interface Category {
  id: CategoryId | string;
  name: string;
  icon: string;
  order: number;
  isActive: boolean;
  itemCount: number;
}

export interface WaiterSession {
  token: string;
  staff: {
    id: string;
    name: string;
    code: string;
    role?: StaffRole;
    isAvailable?: boolean;
  };
}

/** سفارش در صف باریستا؛ قیمت به عمد ارسال/نمایش نمیشود. */
export interface BaristaOrderItem {
  name: string;
  quantity: number;
  ingredients?: string;
}

export interface BaristaOrder {
  id: string;
  number: number;
  status: 'confirmed' | 'preparing' | 'sent_to_admin' | 'in_preparation';
  tableNumber: number;
  note?: string;
  createdAt: string;
  driverName?: string;
  items: BaristaOrderItem[];
}

/** فراخوان تحویل اختصاصیافته به ویتر. */
export interface DeliveryCall {
  id: string;
  orderId: string;
  number: number;
  tableNumber: number;
  note?: string;
  createdAt: string;
  readyAt?: string;
  callId?: string;
  calledAt?: string;
  items: BaristaOrderItem[];
}

export interface CustomerSession {
  token: string;
  sessionId: string;
  tableNumber: number;
  tableCapacity: number;
  tableName: string;
}

/** یک اسلاید از بنر چرخان صفحهٔ اول منو. */
export interface HeroSlide {
  id: string;
  image: string;
  title: string;
  subtitle: string;
}

/** محتوای قابل ویرایش صفحهٔ اول منوی مشتری. */
export interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  heroSlides: HeroSlide[];
  heroAutoplay: boolean;
  heroIntervalSeconds: number;
  serviceTitle: string;
  serviceDescription: string;
  servicePhoneLabel: string;
  servicePhone: string;
  serviceIcon: string;
  /** لینک صفحهٔ اینستاگرام؛ خالی یعنی آیکون نمایش داده نشود. */
  instagramUrl: string;
}
