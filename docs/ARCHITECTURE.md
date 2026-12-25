# معماری جامع نرم‌افزار ودودیان (Architecture & Client Design)

> این سند مرجع رسمی تصمیم‌گیری‌های فنی، مهندسی نرم‌افزار، لایه‌بندی فرانت‌اند، سرور Node و نحوه ارتباط با پایگاه داده است. این فایل به صورت ویژه برای مدل‌های هوش مصنوعی (AI-Friendly) و نگهداشت آسان توسعه‌دهندگان طراحی شده است.

---

## ۱. اصول بنیادین و پارادایم سیستم

سیستم مدیریت سفارشات و سالن ودودیان بر پایه اصول زیر استوار است:

1. **مدل چهارنقشی مجزا (Role Segregation):**
   - **مشتری (Guest / Customer):** بدون حساب کاربری و کلمه عبور. ورود صرفاً از طریق توکن تصادفی میز (`/t/:qrToken`). دسترسی کاملاً خواندنی به منو و ثبت رویداد فراخوان ویتر. مسیر `/menu` نیز پیش‌نمایش عمومی منو بدون نشست میز است.
   - **ویتر / مهماندار (Waiter / Floor Staff):** بدون حساب ایمیلی Supabase Auth. ورود فقط با **کد کاربری** (`code`) از طریق RPC `waiter_login` و دریافت توکن نشست ۱۶ ساعته در جدول `staff_sessions`. ثبت سفارش سر میز، پذیرش/رفع فراخوان، تغییر وضعیت در دسترس بودن، تحویل سفارش‌های آماده و آزادسازی میز.
   - **باریستا (Barista):** ورود با همان کد کاربری مشترک پرسنل. فقط به صف سفارش‌های جدید و تغییر وضعیت `confirmed → preparing → ready` دسترسی دارد؛ قیمت اقلام به عمد به پنل باریستا برگردانده نمی‌شود.
   - **مدیر (Admin / Cashier):** ورود رسمی با ایمیل و رمز عبور در **Supabase Auth**. احراز هویت مضاعف با رکورد فعال در جدول `public.staff` با نقش `admin`. دسترسی کامل به مانیتورینگ سالن، سفارش‌ها، منو، محتوای صفحه اول، کتابخانه رسانه و پرسنل.

2. **الگوی امنیتی RPC-First (Zero Direct Access for Public):**
   - مشتری و پرسنل (ویتر/باریستا) هیچ دسترسی مستقیم خواندن یا نوشتنی روی جداول حساس ندارند (`anon` اجازه `select/insert/update/delete` روی `tables`, `orders`, `guest_requests` و ... ندارد).
   - تمام تراکنش‌های بیزینسی از طریق توابع رویه‌ای ذخیره‌شده با دسترسی امنیتی بالا (`SECURITY DEFINER` RPC) کنترل و اعتبارسنجی می‌شوند.
   - خواندن عمومی فقط برای کاتالوگ منو (`menu_items` با شروط موجودی/نمایش QR، `categories` فعال)، تنظیمات صفحه اول (`site_settings`) و اسلایدهای بنر (`hero_slides`) مجاز است.

3. **جلوگیری از تداخل نشست‌های میز (`table_sessions`):**
   - یک میز فیزیکی در طول روز بارها خالی و پر می‌شود؛ بنابراین تمام فیش‌ها، درخواست‌ها و زمان‌بندی‌ها به نشست فعال (`table_sessions` با وضعیت `open`) متصل می‌شوند.
   - بستن حساب میز (`waiter_close_table`) نشست را مختومه و میز را برای گروه بعدی آزاد می‌کند.

4. **عدم وجود سبد خرید مستقیم برای مشتری (No Customer Direct Cart):**
   - مشتری مستقیماً فیش صادر نمی‌کند؛ اقلام منو را مشاهده کرده و با زدن دکمه «فراخوان ویتر»، سالن‌کار را به میز فرا می‌خواند تا ثبت نهایی در حضور مشتری انجام شود.

5. **زنجیره سفارش و تقسیم کار سالن/باریستا:**
   - سفارش جدید مستقیماً با وضعیت `confirmed` وارد صف باریستا می‌شود.
   - باریستا سفارش را `preparing` و سپس `ready` می‌کند.
   - هنگام `ready`، تریگر دیتابیس با الگوریتم چرخشی (Round-Robin روی ویترهای فعال و در دسترس) یک ویتر به سفارش اختصاص می‌دهد و رکورد `delivery_calls` می‌سازد.
   - ویتر تحویل را ثبت می‌کند (`delivered`) و در نهایت مدیر/صندوق فیش را `paid` یا `cancelled` می‌کند.

6. **چاپ حرارتی سمت مشتری/سرور با Agent محلی:**
   - رندر فیش در مرورگر روی Canvas انجام و به رستر ۱-بیتی Base64 تبدیل می‌شود.
   - سرور آن را از طریق WebSocket به Print Agent روی کامپیوتر متصل به پرینتر می‌فرستد و Agent خروجی خام ESC/POS را به صف چاپ ویندوز ارسال می‌کند.

---

## ۲. معماری کلی و جریان ارتباط

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                           FRONTEND (SPA - React 19)                          │
│  Custom Router (History API) + AppContext + Tailwind RTL + Canvas Receipt     │
└───────┬───────────────────────┬──────────────────────┬───────────────────────┘
        │ (1) QR / RPC          │ (2) Staff Code / RPC │ (3) Supabase Auth + RLS
        ▼                       ▼                      ▼
┌──────────────────┐    ┌──────────────────┐   ┌──────────────────────┐
│  Guest Client    │    │ Staff Client     │   │   Admin Client       │
│  (Role: anon)    │    │ Waiter / Barista │   │  (Role: auth'd)      │
│                  │    │  (Role: anon)    │   │                      │
└────────┬─────────┘    └────────┬─────────┘   └──────────┬───────────┘
         │ customer_session()    │ waiter_login(code)     │ signInWithPassword()
         │ create_guest_call()   │ staff_profile()        │ Direct Table Access
         │ customer_state()      │ waiter_state()         │ via RLS (*_admin_all)
         │                       │ barista_state()        │ + Admin RPCs
         ▼                       ▼                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                          SUPABASE / POSTGRESQL                               │
│  - Row Level Security (RLS) Active                                           │
│  - Security Definer RPCs (DB-side validation & price lookup)                 │
│  - Triggers (Order Transition Guard, Table Sync, Push pg_notify)             │
└───────────────┬───────────────────────────────────────────────┬──────────────┘
                │ Realtime Broadcast                            │ pg_notify('vadoodian_push')
                ▼                                               ▼
┌──────────────────────────────┐              ┌──────────────────────────────────┐
│  Broadcast Channels          │              │   Node/Express Server (8080)     │
│  vadoodian:board             │              │  - /api/uploads + /api/media/*   │
│  vadoodian:orders            │              │  - /api/push/* + LISTEN push     │
│  (فقط سیگنال تغییر؛ داده با  │              │  - /api/print/* + WS Print Agent │
│   RPC امن رفرش می‌شود)      │              │  - Static dist + SPA fallback    │
└──────────────────────────────┘              └───────────┬───────────┬──────────┘
                                                          │           │ WebSocket
                                              ┌───────────▼──┐   ┌────▼───────────┐
                                              │ S3 Object    │   │ Print Agent    │
                                              │ Storage      │   │ (ESC/POS خام)  │
                                              └──────────────┘   └────────────────┘
```

---

## ۳. لایه‌های دسترسی داده

### الف. لایه دسترسی مشتری (`src/shared/api/customer.ts`)
1. **ورود با توکن QR:** `supabase.rpc('customer_session', { p_qr_token })`؛ اگر میز فعال باشد نشست باز ایجاد/بازیابی شده و `guest_token` ۱۸ بایتی در `localStorage` ذخیره می‌شود.
2. **بازیابی نشست:** `resumeCustomerSession` در صورت وجود نشست همان QR در مرورگر بدون تماس دوباره استفاده می‌کند.
3. **دریافت وضعیت:** `customer_state(p_guest_token)` وضعیت فعلی میز، فراخوان در جریان و فیش‌های ثبت‌شده را برمی‌گرداند.
4. **فراخوان ویتر:** `create_guest_call(p_guest_token, p_type, p_note)` با انواع `call_waiter` (و در RPC: `order`, `bill`) درخواست جدید در `guest_requests` درج و وضعیت میز همگام می‌شود.

### ب. لایه دسترسی پرسنل — ویتر و باریستا (`src/shared/api/waiter.ts`, `barista.ts`)
1. **ورود با کد کاربری:** `waiter_login(code, p_pin)`؛ مایگریشن `0010` بررسی پین را حذف کرده و `p_pin` صرفاً برای سازگاری پذیرفته و نادیده گرفته می‌شود. پس از ۵ تلاش ناموفق در ۱۵ دقیقه، خطای `rate_limited` برمی‌گردد.
2. **توکن نشست:** یک رکورد ۱۶ ساعته در `staff_sessions` ساخته و توکن ۳۲ بایتی در `localStorage` (کلید `vadoodian_waiter_session`) ذخیره می‌شود.
3. **تشخیص نقش:** `staff_profile(token)` نقش (`waiter` / `barista`) و وضعیت در دسترس بودن را برمی‌گرداند؛ UI بر اساس آن کارتابل ویتر یا پنل باریستا را نمایش می‌دهد.
4. **عملیات ویتر:**
   - `waiter_state(token)`: میزهای فعال، فراخوان‌های امروز حل‌نشده، سفارش‌های فعال (شامل `confirmed` و `preparing`)، سابقه سفارش‌های تکمیل‌شده ۵ روز اخیر (`historyOrders`) و آمار.
   - `waiter_set_availability(token, available)`: تغییر وضعیت در دسترس بودن برای اختصاص سفارش‌های آماده.
   - `waiter_accept_call` / `waiter_resolve_call` / `waiter_release_call`: چرخه رسیدگی به فراخوان مهمان.
   - `waiter_open_table(token, tableNumber)`: باز کردن دستی نشست میز.
   - `waiter_create_order(token, tableNumber, items, note)`: استعلام قیمت لحظه‌ای از `menu_items`، محاسبه ۱۰٪ حق سرویس، درج `orders` با وضعیت `confirmed`، درج `order_items` و بستن فراخوان‌های باز میز.
   - `waiter_update_order_status(token, orderId, status)`: تغییر وضعیت مجاز سفارش.
   - `waiter_deliveries(token)` / `waiter_mark_delivered(token, orderId)`: فهرست فراخوان‌های تحویل امروز و ثبت تحویل.
   - `waiter_close_table(token, tableNumber)`: تسویه، بستن نشست (`closed`) و آزاد کردن میز (`free`).
5. **عملیات باریستا:**
   - `barista_state(token)`: صف سفارش‌های `confirmed` و `preparing` بدون قیمت.
   - `barista_start_order(token, orderId)`: تغییر به `preparing`.
   - `barista_finish_order(token, orderId)`: تغییر به `ready`، اختصاص چرخشی ویتر در دسترس، ساخت `delivery_calls` و بازگرداندن اطلاعات ویتر مسئول.

### ج. لایه دسترسی مدیر (`src/shared/auth/admin.ts`, `src/shared/api/admin.ts`, `siteSettings.ts`, `uploads.ts`)
1. **احراز هویت استاندارد:** `supabase.auth.signInWithPassword()`؛ سپس نقش کاربر از `public.staff` (`auth_user_id = user.id`) بررسی می‌شود و فقط رکورد `role = 'admin'` و `is_active = true` پذیرفته می‌شود.
2. **تشخیص ورود یکپارچه:** در `AdminLogin` اگر ورودی شامل `@` باشد ورود ادمین و در غیر این صورت ورود پرسنل با کد کاربری انجام می‌شود. مسیر `/waiter/login` نیز صفحه اختصاصی `StaffLogin` را نشان می‌دهد.
3. **دسترسی RLS مستقیم:** طبق مایگریشن `0003_admin_auth.sql` و مایگریشن‌های بعدی، ادمین تاییدشده از طریق `public.is_admin()` به تمام جداول و RPCهای مدیریتی دسترسی دارد.
4. **مدیریت سفارش:** `admin_update_order_status`, `admin_update_order` (ویرایش اقلام/قیمت/میز/ویتر/روش پرداخت با بازمحاسبه سمت سرور), `admin_create_order` (ثبت دستی فیش جدید با اقلام منو/سفارشی), `admin_delete_order`, `admin_create_call`.
5. **مدیریت منو/میز/پرسنل:** متدهای مستقیم روی `categories`/`menu_items` برای منو، `admin_add_table`/`admin_delete_table`, `admin_upsert_staff`/`admin_delete_waiter` (غیرفعال‌سازی) و `admin_create_call`.
6. **تنظیمات صفحه اول:** خواندن مستقیم `site_settings` و `hero_slides`؛ ذخیره اتمیک از طریق RPC `admin_save_site_settings`.
7. **کتابخانه رسانه:** آپلود/حذف/همگام‌سازی از APIهای داخلی سرور با هدر `Authorization: Bearer <Supabase access_token>`؛ در صورت خطای سرور، فهرست رسانه‌ها از Supabase با RLS ادمین خوانده می‌شود (fallback).

### د. همگام‌سازی بلادرنگ و اعلان‌ها
- **کانال تابلوی سالن (`vadoodian:board`):** در `src/shared/realtime/board.ts`؛ ارسال رویداد `{ event: 'changed' }` بدون داده حساس. شنونده‌ها با دریافت سیگنال، متد RPC امن نقش خود (`waiter_state`, `customer_state` و ...) را دوباره صدا می‌زنند.
- **کانال سفارش‌ها (`vadoodian:orders`):** در `src/shared/api/realtime.ts`؛ رویدادهای `changed` و `delivery_call` (برای اطلاع فوری ویتر مسئول از سفارش آماده).
- **Web Push (PWA):** تریگر `emit_push_event` روی `guest_requests`، `orders` و `delivery_calls` رویداد را با `pg_notify('vadoodian_push', ...)` می‌فرستد. سرور Node با `LISTEN vadoodian_push` آن را دریافت و به اشتراک‌های `push_subscriptions` (بر اساس نقش `waiter`/`barista` یا `staff_id`) ارسال می‌کند. روی صفحه باز، صدای هشدار سفارشی پخش می‌شود.
- **صدای هشدار:** `src/shared/audio/alerts.ts` (انواع `call`, `new_order`, `order_ready`, قطع/وصل صدا و تست صدا).

---

## ۴. APIهای سرور Node (`server/index.mjs`)

| مسیر | احراز هویت | توضیح |
|---|---|---|
| `GET /api/healthz` | عمومی | `{ ok, storage, print }` — وضعیت S3 و پیکربندی چاپ |
| `POST /api/uploads` | `requireAdmin` | دریافت تصویر خام JPG/PNG/WebP (حداکثر ۳MB)، تشخیص نوع از محتوا، آپلود به S3 (`site/YYYYMM/<hex>.<ext>`) و ثبت در `media_assets` |
| `GET /api/media` | `requireAdmin` | فهرست `media_assets` همراه با نام محصولات استفاده‌کننده، استفاده در بنر و خلاصه حجم/فایل‌های بلااستفاده |
| `POST /api/media/sync` | `requireAdmin` | فهرست اشیای `site/` در باکت و افزودن موارد ثبت‌نشده به `media_assets` |
| `DELETE /api/media/:id` | `requireAdmin` | جلوگیری از حذف تصویر در حال استفاده (محصول/بنر)، سپس حذف از S3 و جدول |
| `GET /api/push/key` | عمومی | کلید عمومی VAPID |
| `POST /api/push/subscribe` | عمومی | درج/به‌روزرسانی اشتراک بر اساس `endpoint`، `role` (waiter/barista) و `staff_id` |
| `POST /api/push/unsubscribe` | عمومی | حذف اشتراک بر اساس `endpoint` |
| `POST /api/push/send` | هدر `x-push-secret` | ارسال دستی Push (نیازمند `PUSH_SEND_SECRET`) |
| `GET /api/print/status` | `requireAdmin` | وضعیت `PRINT_AGENT_TOKEN` و Agentهای متصل به تفکیک ایستگاه |
| `POST /api/print` | `requireAdmin` | اعتبارسنجی رستر ۱-بیتی (`widthBytes` 8..128، `height` 1..4000)، ارسال job به Agent ایستگاه و انتظار ack |
| `WS /api/print/agent?station=main` | `Authorization: Bearer <PRINT_AGENT_TOKEN>` | اتصال خروجی Agent؛ پاسخ `ready`، دریافت `print` و ارسال `ack` |

نکات پیاده‌سازی سرور:
- احراز هویت ادمین: ابتدا توکن با `/auth/v1/user` Supabase اعتبارسنجی و سپس نقش ادمین فعال از طریق REST (`staff?...&role=eq.admin&is_active=eq.true`) با همان توکن بررسی می‌شود؛ در صورت خطای REST، اتصال مستقیم `pg` به‌عنوان fallback استفاده می‌شود.
- تنظیمات Supabase سرور از `SUPABASE_URL`/`SUPABASE_ANON_KEY` یا در نبود آن‌ها از `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` (و فایل `.env.production`) خوانده می‌شود.
- Push و LISTEN/NOTIFY و fallbackهای دیتابیس از `SUPABASE_DB_*` استفاده می‌کنند.
- فایل‌های استاتیک `dist/` با کش بلند برای `/assets` و بدون کش برای `index.html` و `/sw.js` سرو می‌شوند؛ مسیرهای غیر `/api/*` به `index.html` (SPA fallback) می‌روند.

---

## ۵. مسیریابی و ساختار صفحات (Routing Architecture)

روتر سبک مبتنی بر History API در `src/shared/router.ts`:

```
┌─────────────────────────────────┬───────────────────┬────────────────────────────────────────────┐
│ آدرس مسیر                       │ نام Route در تایپ │ کامپوننت متناظر                            │
├─────────────────────────────────┼───────────────────┼────────────────────────────────────────────┤
│ /                               │ home              │ LandingPage                                │
│ /menu                           │ menu              │ MenuPreview (پیش‌نمایش عمومی منو)          │
│ /t/:qrToken                     │ customer          │ CustomerGate (CustomerMenu / Detail)       │
│ /waiter/login                   │ waiter-login      │ StaffLogin (ورود با کد کاربری)             │
│ /waiter                         │ waiter-workspace  │ WaiterWorkspace / BaristaWorkspace         │
│ /waiter/order/:tableNumber      │ waiter-order      │ WaiterOrderTaking                          │
│ /admin/login                    │ admin-login       │ AdminLogin (ورود یکپارچه پرسنل/مدیر)       │
│ /admin                          │ admin-live        │ AdminLayout > LiveTablesMonitoring         │
│ /admin/orders                   │ admin-orders      │ AdminLayout > OrdersList                   │
│ /admin/orders/:orderId          │ admin-order       │ AdminLayout > OrderDetailView              │
│ /admin/menu                     │ admin-menu        │ AdminLayout > MenuManagement               │
│ /admin/menu/:productId          │ admin-product     │ AdminLayout > ProductEditForm              │
│ /admin/staff                    │ admin-staff       │ AdminLayout > StaffPerformance             │
│ /admin/site                     │ admin-site        │ AdminLayout > SiteContentManagement        │
│ /admin/media                    │ admin-media       │ AdminLayout > MediaLibrary                 │
└─────────────────────────────────┴───────────────────┴────────────────────────────────────────────┘
```

---

## ۶. مدیریت وضعیت‌ها و کامپوننت‌های اصلی

### الف. استیت مرکزی (`src/context/AppContext.tsx`)
- **احراز هویت ادمین:** `adminSession`, `adminAuthLoading`, `adminView`
- **احراز هویت پرسنل:** `waiterSession`, `waiterAuthLoading`, `waiterView`, `waiterStats`, `activeWaiter`
- **نشست مشتری:** `customerSession`, `customerLoading`, `customerError`, `customerCall`, `customerView`
- **کاتالوگ منو:** `products`, `categories`, `menuLoading`
- **تنظیمات صفحه اول:** `siteSettings`, `saveSiteSettings`
- **وضعیت زنده سالن:** `tables`, `orders`, `historyOrders`, `calls`, `waiters`
- **مدال‌ها و انتخاب‌ها:** `selectedProductId`, `selectedOrderId`, `selectedTableForOrder`, `categoryModalOpen`, `waiterProfileModalOpen`, `orderConfirmModalOpen`, `quickInvoiceOrder`, `callWaiterModalOpen`
- **پیام‌های سیستم:** سیستم توست سراسری (`showToast`, `toast`)

### ب. سلسله‌مراتب کامپوننت‌ها (Component Hierarchy)

```
App
├── GlobalModeBar (فقط در محیط DEV و با ?demo=1)
├── LandingPage (مسیر /)
├── MenuPreview (مسیر /menu)
├── CustomerGate (مسیر /t/:qrToken)
│   ├── CustomerMenu (بنر چرخان، جستجو، دسته‌بندی چسبان، کارت محصولات)
│   ├── CustomerItemDetail (تصویر بزرگ، ترکیبات و داستان محصول)
│   └── CallWaiterFloatingModal (مودال فراخوان ویتر)
├── Waiter Section (مسیرهای /waiter/*)
│   ├── StaffLogin (ورود با کد کاربری — ویتر/باریستا)
│   ├── WaiterWorkspace (کارتابل ویتر: فراخوان‌ها، تحویل‌ها، در دسترس بودن، سابقه، سفارش دستی)
│   │   ├── BaristaWorkspace (در صورت نقش barista: صف FIFO و وضعیت آماده‌سازی)
│   │   ├── WaiterOrderTaking (فرم سفارش‌گیری سر میز با منوی سریع)
│   │   ├── OrderConfirmModal (تایید اقلام، جمع کل و ارسال به باریستا)
│   │   └── WaiterProfileModal (خروج و مشاهده آمار)
│   └── PushToggle (فعال/قطع اعلان_push در هدر ویتر/باریستا)
└── Admin Section (مسیرهای /admin/*)
    ├── AdminLogin (فرم ورود یکپارچه کد کاربری/ایمیل و رمز)
    └── AdminLayout (سایدبار دسکتاپ، نوار موبایل، پیش‌نمایش منو، QR میزها)
        ├── LiveTablesMonitoring (دید کلی سالن، وضعیت میزها و فراخوان‌ها)
        ├── OrdersList (فیلتر وضعیت/روز، آمار، چاپ فیش/فاکتور، ویرایش و حذف)
        ├── OrderDetailView (جزئیات فیش، چاپ حرارتی، ویرایش/تغییر وضعیت)
        ├── MenuManagement (مدیریت دسته‌ها، اقلام، موجودی و میزها/QR)
        ├── ProductEditForm (ویرایش تصویر، ترکیبات، قیمت و معرفی محصول)
        ├── SiteContentManagement (بنر چرخان چنداسلایدی، سرعت، کارت خدمات)
        ├── MediaLibrary (آپلود، همگام‌سازی باکت، فیلتر بلااستفاده و حذف)
        └── StaffPerformance (ثبت/ویرایش ویتر و باریستا، آمار ماهانه)
```

---

## ۷. Print Agent و چاپ فیش

- رندر فیش در `src/shared/print/receipt.ts`: فیش روی Canvas با فونت فارسی و چیدمان RTL رندر، به رستر ۱-بیتی ۵۷۶ نقطه‌ای (۸۰mm) تبدیل و Base64 به `POST /api/print` ارسال می‌شود.
- سرور job را روی WebSocket Agent ایستگاه (`station`) می‌فرستد و تا دریافت `ack` منتظر می‌ماند (`PRINT_ACK_TIMEOUT_MS`، پیش‌فرض ۲۰ ثانیه).
- `print-agent/index.mjs` اتصال خروجی به `wss://<domain>/api/print/agent?station=main` با هدر `Authorization: Bearer <PRINT_AGENT_TOKEN>` برقرار می‌کند و از طریق `raw-print.ps1` بایت خام ESC/POS را به صف چاپ ویندوز می‌فرستد.
- جزئیات کامل در `docs/PRINTING.md` و `print-agent/README.md`.

---

## ۸. قوانین و استانداردهای کدنویسی جهت نگهداشت و توسعه AI

1. **مرجع یگانه حقیقت (Single Source of Truth):**
   - تمامی انواع داده در `src/types/index.ts` تعریف می‌شوند. از ساخت تایپ‌های موازی و تکراری خودداری شود.
   - مپینگ ساختار دیتابیس به کمل‌کیس منحصراً در `src/shared/api/mappers.ts` انجام شود.

2. **ایزولاسیون فراخوانی‌های دیتابیس:**
   - کامپوننت‌های UI نباید به صورت مستقیم کوئری SQL یا کلاینت خام `supabase.from()` را فراخوانی کنند.
   - تمام تراکنش‌ها باید از طریق توابع ماژولار در پوشه `src/shared/api/` صورت گیرد (به‌جز خواندن‌های مستقیم مستند در لایه‌های admin/siteSettings).

3. **رعایت RTL و بومی‌سازی تقویم و ارقام:**
   - رابط کاربری به صورت کامل راست‌به‌چپ (`dir="rtl"`) و با تایپوگرافی فارسی طراحی شده است.
   - برای نمایش اعداد در UI، همواره از تابع تبدیل ارقام فارسی (`toPersianDigits`) و فرمت استاندارد قیمت به تومان (`formatPrice`) استفاده شود.
   - محاسبه روز/ماه بر اساس منطقه زمانی `Asia/Tehran` انجام می‌شود (`src/shared/date.ts` و توابع SQL).

4. **تغییرناپذیری فیش‌های صادرشده (Snapshot Preservation):**
   - در صورت تغییر قیمت یا عنوان یک محصول در منو، فیش‌های قبلی نباید دستخوش تغییر شوند. جدول `order_items` اطلاعات قیمت و نام را در زمان سفارش فریز (Snapshot) می‌کند. استثناء: ویرایش عمدی سفارش توسط ادمین از طریق `admin_update_order`.

5. **گاردهای گذار وضعیت (State Transition Integrity):**
   - مراحل سفارش (`orders.status`) یک‌طرفه و تحت کنترل تریگر دیتابیس هستند:
     `confirmed` → `preparing` → `ready` → `delivered` → `paid`
   - وضعیت‌های قدیمی `sent_to_admin` و `in_preparation` به‌عنوان نام مستعار سازگار پذیرفته می‌شوند (به `confirmed` و `preparing` نگاشت می‌شوند).
   - تغییر از هر مرحله قبل از `paid` به `cancelled` مجاز است. هیچ کامپوننتی نباید وضعیت را با پرش غیرمجاز تغییر دهد (موجب خطای `check_violation` خواهد شد).
   - هنگام `ready`، تریگر به‌صورت خودکار ویتر در دسترس را اختصاص می‌دهد؛ اگر هیچ ویتر در دسترسی نباشد خطای `check_violation` رخ می‌دهد.

6. **ورود پرسنل بدون پین:**
   - ویتر و باریستا فقط با `code` وارد می‌شوند؛ ستون `pin_hash` و پارامتر `p_pin` صرفاً برای سازگاری تاریخی باقی مانده‌اند و نباید در UI جدید استفاده شوند.
   - مفهوم شیفت کاری از UI و لایه داده حذف شده است؛ ستون `shift` دیتابیس قدیمی است و مقدار خالی می‌گیرد.
