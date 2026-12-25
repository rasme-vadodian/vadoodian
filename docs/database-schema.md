# مستندات جامع معماری و اسکیمای پایگاه داده ودودیان

> این سند مشخصات فنی کامل پایگاه داده PostgreSQL در سامانه Supabase را ارائه می‌دهد و وضعیت نهایی پس از اجرای مایگریشن‌های `0001` تا `0024` را توصیف می‌کند. این فایل برای راهنمایی دقیق مدل‌های هوش مصنوعی، کوئری‌نویسی و توسعه افزونه‌های جدید ایجاد شده است.

---

## ۰. فهرست مایگریشن‌ها

| مایگریشن | موضوع |
|---|---|
| `0001_init.sql` | انواع داده، جداول پایه، تریگرهای اولیه، ایمنی RLS و Realtime |
| `0002_orders_guards_realtime.sql` | تکمیل RLS منو و ایندکس‌های زنده سفارش |
| `0003_admin_auth.sql` | `is_admin()`، `staff_select_self`، پالیسی‌های `*_admin_all` |
| `0004_drop_table_section.sql` | حذف ستون `section` از `tables` |
| `0005_sessions_qr_orders.sql` | `guest_token`، `staff_sessions`، `login_attempts` و RPCهای مشتری/ویتر |
| `0006_barista_waiter_assignment.sql` | نقش `barista`، وضعیت‌های `confirmed`/`preparing`، `delivery_calls`، `order_assignment_cursor`، اختصاص چرخشی و RPCهای باریستا |
| `0007_site_settings.sql` | جدول `site_settings` و RLS آن |
| `0008_push_subscriptions.sql` | جدول `push_subscriptions` |
| `0009_push_events.sql` | تریگر `emit_push_event` روی `pg_notify('vadoodian_push')` |
| `0010_staff_login_code_only.sql` | ورود پرسنل فقط با کد کاربری (نادیده‌گرفتن `p_pin`) |
| `0011_staff_delete_and_reactivate.sql` | حذف نرم پرسنل و فعال‌سازی مجدد کد پرسنلی |
| `0012_media_assets.sql` | جدول `media_assets` |
| `0013_fix_table_delete_readd.sql` | فعال‌سازی مجدد میز حذف‌شده و QR تازه |
| `0014_hero_slider.sql` | جدول `hero_slides`، فیلدهای چرخش بنر و RPC `admin_save_site_settings` |
| `0015_admin_delete_order.sql` | RPC `admin_delete_order` |
| `0016_waiter_release_call.sql` | RPC `waiter_release_call` و بازنگری `waiter_state`/`waiter_create_order` |
| `0017_admin_update_order.sql` | RPC `admin_update_order` |
| `0018_waiter_daily_calls_history.sql` | سابقه سفارش‌های ویتر و فیلتر روزانه فراخوان‌ها |
| `0019_waiter_state_active_statuses.sql` | افزودن `confirmed`/`preparing` به سفارش‌های فعال `waiter_state` |
| `0020_waiter_active_orders_scope.sql` | محدودکردن سفارش‌های جاری و سابقه به سفارش‌های امروز/چند روز اخیر خود ویتر |
| `0021_admin_create_order.sql` | RPC `admin_create_order` برای ثبت دستی فیش توسط ادمین |
| `0022_waiter_update_order.sql` | RPC `waiter_update_order` برای کم/زیاد کردن اقلام فیش توسط ویتر قبل از بستن و افزودن `menuItemId` به `waiter_state` |
| `0023_site_settings_instagram.sql` | افزودن `instagram_url` به `site_settings` و به‌روزرسانی RPC `admin_save_site_settings` |
| `0024_fix_site_settings_delete.sql` | اصلاح `DELETE` بدون `WHERE` در `admin_save_site_settings` برای سازگاری با safeupdate |

---

## ۱. انواع داده شمارشی اختصاصی (Custom ENUM Types)

| نام نوع داده (Enum) | مقادیر مجاز | شرح کاربرد |
|---|---|---|
| `staff_role` | `'admin'`, `'waiter'`, `'barista'` | نقش‌های پرسنل سامانه (`barista` در ۰۰۰۶ اضافه شد) |
| `table_status` | `'free'`, `'active'`, `'calling'`, `'bill_requested'` | وضعیت لحظه‌ای میز در سالن |
| `session_status` | `'open'`, `'closed'` | وضعیت باز یا بسته بودن نشست گروه مهمان |
| `guest_request_type` | `'call_waiter'`, `'order'`, `'bill'` | نوع درخواست ارسالی توسط مشتری (در UI: `call_waiter`, `service_refill`, `bill_request`) |
| `guest_request_state` | `'pending'`, `'seen'`, `'accepted'`, `'rejected'`, `'expired'` | چرخه حیات و رسیدگی به فراخوان |
| `order_status` | `'sent_to_admin'`, `'in_preparation'`, `'ready'`, `'delivered'`, `'paid'`, `'cancelled'`, `'confirmed'`, `'preparing'` | چرخه وضعیت پردازش فیش سفارش؛ `sent_to_admin`/`in_preparation` نام‌های مستعار قدیمی هستند |
| `payment_method` | `'pos'`, `'online'`, `'cash'` | روش تسویه فیش |

> وضعیت UI برای سفارش: `confirmed` (در صف باریستا)، `preparing` (در حال آماده‌سازی)، `ready` (آماده سرو)، `delivered`، `paid` (بسته شده)، `cancelled`. مپر `mapOrderStatus` مقادیر قدیمی `sent_to_admin` و `in_preparation` را به ترتیب به `confirmed` و `preparing` نگاشت می‌کند.

---

## ۲. مشخصات جداول پایگاه داده (Tables & Columns)

### ۱. جدول پرسنل (`staff`)
نگهداری اطلاعات حساب مدیران، ویترها و باریستاها.

| نام ستون | نوع داده (PostgreSQL) | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه یکتای پرسنل |
| `auth_user_id` | `uuid` | FK, Unique | `references auth.users (id) on delete set null` | ارجاع به Supabase Auth (فقط ادمین‌ها) |
| `full_name` | `text` | - | `not null` | نام و نام خانوادگی |
| `code` | `text` | Unique | `not null` | کد پرسنلی برای ورود ویتر/باریستا (فقط با کد کاربری) |
| `role` | `staff_role` | - | `not null default 'waiter'` | نقش کاربر (`admin` / `waiter` / `barista`) |
| `pin_hash` | `text` | - | `null` | هش قدیمی پین؛ از مایگریشن ۰۰۱۰ در ورود استفاده نمی‌شود |
| `shift` | `text` | - | `null` | Legacy؛ مفهوم شیفت از UI و لایه داده حذف شده و خالی نگه داشته می‌شود |
| `is_available` | `boolean` | - | `not null default true` | در دسترس بودن ویتر برای اختصاص سفارش‌های آماده (۰۰۰۶) |
| `is_active` | `boolean` | - | `not null default true` | وضعیت فعال بودن کاربر؛ حذف پرسنل به‌صورت غیرفعال‌سازی است |
| `created_at` | `timestamptz` | - | `not null default now()` | تاریخ و زمان ثبت پرسنل |

*ایندکس:* `staff_available_idx` روی `(role, is_available)` با شرط `is_active`.

---

### ۲. جدول نشست‌های پرسنل (`staff_sessions`)
مدیریت توکن‌های ورود تبلت/مرورگر ویترها و باریستاها (بدون نیاز به Supabase Auth).

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه نشست |
| `staff_id` | `uuid` | FK | `not null references staff (id) on delete cascade` | پرسنل متصل به این نشست |
| `token` | `text` | Unique | `not null default encode(gen_random_bytes(32), 'hex')` | توکن احراز هویت درخواست‌های پرسنل |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ورود |
| `last_seen_at` | `timestamptz` | - | `not null default now()` | آخرین فعالیت ثبت‌شده |
| `expires_at` | `timestamptz` | - | `not null default now() + interval '16 hours'` | زمان انقضای نشست (۱۶ ساعت) |
| `ended_at` | `timestamptz` | - | `null` | زمان خروج رسمی یا بسته‌شدن نشست قبلی |

*قاعده:* با هر ورود موفق جدید، نشست‌های باز قبلی همان پرسنل بسته می‌شوند (`ended_at = now()`).

---

### ۳. جدول تلاش‌های ورود (`login_attempts`)
محافظت در برابر تلاش‌های ناموفق ورود پرسنل.

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `bigserial` | PK | `auto-increment` | شناسه تلاش |
| `staff_code` | `text` | - | `not null` | کد پرسنلی واردشده |
| `succeeded` | `boolean` | - | `not null default false` | نتیجه ورود |
| `attempted_at` | `timestamptz` | - | `not null default now()` | زمان تلاش |

*قاعده امنیتی:* اگر طی ۱۵ دقیقه اخیر تعداد تلاش‌های ناموفق یک کد پرسنلی به ۵ برسد، `waiter_login` خطای `rate_limited` برمی‌گرداند.

---

### ۴. جدول میزها (`tables`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه میز |
| `number` | `integer` | Unique | `not null` | شماره فیزیکی میز |
| `capacity` | `integer` | - | `not null default 4 check (capacity > 0)` | ظرفیت میز |
| `qr_token` | `text` | Unique | `not null default encode(gen_random_bytes(9), 'hex')` | توکن ۱۸ کاراکتری QR میز |
| `status` | `table_status` | - | `not null default 'free'` | وضعیت میز |
| `is_active` | `boolean` | - | `not null default true` | فعال بودن میز |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان تعریف میز |

*نکته:* حذف میز نرم است (`is_active = false`) و در صورت افزودن دوباره همان شماره، رکورد فعال و `qr_token` تازه تولید می‌شود.

---

### ۵. جدول نشست‌های میز (`table_sessions`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه نشست مهمان |
| `table_id` | `uuid` | FK | `not null references tables (id) on delete cascade` | میز مربوطه |
| `guest_token` | `text` | Unique | `not null default encode(gen_random_bytes(18), 'hex')` | توکن دسترسی مشتری برای RPCها (اضافه‌شده در ۰۰۰۵) |
| `status` | `session_status` | - | `not null default 'open'` | وضعیت نشست |
| `guest_count` | `integer` | - | `null` | تعداد مهمان (اختیاری) |
| `opened_by` | `uuid` | FK | `references staff (id) on delete set null` | پرسنل بازکننده نشست |
| `opened_at` | `timestamptz` | - | `not null default now()` | زمان ورود مهمان |
| `closed_at` | `timestamptz` | - | `null` | زمان تسویه و خروج |

*ایندکس‌ها:* `one_open_session_per_table` (یکتای شرطی: حداکثر یک نشست `open` برای هر میز) و `table_sessions_guest_token_key`.

---

### ۶. جدول دسته‌بندی‌های منو (`categories`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه دسته‌بندی |
| `slug` | `text` | Unique | `not null` | شناسه متنی یکتا |
| `name` | `text` | - | `not null` | عنوان فارسی دسته |
| `icon` | `text` | - | `not null default 'local_cafe'` | شناسه آیکون |
| `sort_order` | `integer` | - | `not null default 0` | ترتیب نمایش |
| `is_active` | `boolean` | - | `not null default true` | فعال بودن دسته |

---

### ۷. جدول اقلام منو (`menu_items`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه محصول |
| `code` | `text` | Unique | `not null` | کد اختصاصی آیتم |
| `name` | `text` | - | `not null` | نام محصول |
| `category_id` | `uuid` | FK | `not null references categories (id) on delete restrict` | دسته منو |
| `price` | `integer` | - | `not null check (price >= 0)` | قیمت به تومان |
| `ingredients` | `text` | - | `not null default ''` | ترکیبات |
| `story` | `text` | - | `not null default ''` | داستان/توضیحات محصول |
| `image_url` | `text` | - | `null` | آدرس تصویر محصول (معمولاً S3) |
| `is_available` | `boolean` | - | `not null default true` | موجودی فعلی |
| `is_featured` | `boolean` | - | `not null default false` | نمایش در بخش محصولات برگزیده |
| `show_in_qr` | `boolean` | - | `not null default true` | مجوز نمایش در منوی QR |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان درج |

*ایندکس:* `menu_items_category_idx` روی `(category_id)` با شرط `is_available`.

---

### ۸. جدول درخواست‌های مهمان و فراخوان‌ها (`guest_requests`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه درخواست |
| `session_id` | `uuid` | FK | `not null references table_sessions (id) on delete cascade` | نشست مهمان |
| `table_id` | `uuid` | FK | `not null references tables (id) on delete cascade` | میز |
| `type` | `guest_request_type` | - | `not null` | نوع فراخوان |
| `status` | `guest_request_state` | - | `not null default 'pending'` | وضعیت رسیدگی |
| `items` | `jsonb` | - | `not null default '[]'::jsonb` | اسنپ‌شات اقلام |
| `note` | `text` | - | `null` | یادداشت مهمان |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ثبت |
| `seen_at` | `timestamptz` | - | `null` | زمان مشاهده |
| `resolved_at` | `timestamptz` | - | `null` | زمان رفع |
| `handled_by` | `uuid` | FK | `references staff (id) on delete set null` | پرسنل رسیدگی‌کننده |

*ایندکس:* `guest_requests_pending_idx` روی `(table_id, created_at)` با شرط `status in ('pending','seen')`.
*پاک‌سازی روزانه:* در `waiter_state` فراخوان‌های حل‌نشده روزهای قبل (به وقت تهران) به `expired` تغییر می‌کنند.

---

### ۹. جدول فیش‌های سفارش (`orders`)

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه سفارش |
| `number` | `bigint` | Unique | `generated always as identity` | شماره فیش ترتیبی |
| `session_id` | `uuid` | FK | `not null references table_sessions (id) on delete restrict` | نشست مهمان |
| `table_id` | `uuid` | FK | `not null references tables (id) on delete restrict` | میز |
| `waiter_id` | `uuid` | FK | `references staff (id) on delete set null` | ثبت‌کننده سفارش |
| `assigned_waiter_id` | `uuid` | FK | `references staff (id) on delete set null` | ویتر مسئول تحویل سفارش آماده (۰۰۰۶) |
| `guest_request_id` | `uuid` | FK, Unique | `references guest_requests (id) on delete set null` | فراخوان منجر به سفارش |
| `status` | `order_status` | - | `not null default 'sent_to_admin'` | وضعیت فیش؛ سفارش‌های جدید عملاً `confirmed` می‌گیرند |
| `subtotal` | `integer` | - | `not null default 0` | جمع اقلام (تومان) |
| `tax` | `integer` | - | `not null default 0` | مالیات |
| `service_fee` | `integer` | - | `not null default 0` | حق سرویس (۱۰٪) |
| `total` | `integer` | - | `not null default 0` | مبلغ کل |
| `note` | `text` | - | `null` | یادداشت کلی |
| `payment_method` | `payment_method` | - | `null` | روش پرداخت |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ثبت |
| `confirmed_at` | `timestamptz` | - | `null` | زمان شروع آماده‌سازی (`preparing`/`in_preparation`) |
| `ready_at` | `timestamptz` | - | `null` | زمان آماده شدن سفارش (۰۰۰۶) |
| `delivery_call_sent_at` | `timestamptz` | - | `null` | زمان ارسال فراخوان تحویل (۰۰۰۶) |
| `delivered_at` | `timestamptz` | - | `null` | زمان تحویل به میز |
| `paid_at` | `timestamptz` | - | `null` | زمان تسویه |

*ایندکس‌ها:* `orders_live_idx`, `orders_session_idx`, `orders_waiter_idx`, `orders_assigned_waiter_idx` (روی `assigned_waiter_id, status, created_at desc` با شرط `status = 'ready'`), و `orders_waiter_history_idx` (روی `waiter_id, created_at desc` با شرط `status in ('delivered','paid')`).

---

### ۱۰. جدول اقلام سفارش (`order_items`)
ریز اقلام با مکانیزم فریز قیمت و نام (Snapshotting).

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه آیتم |
| `order_id` | `uuid` | FK | `not null references orders (id) on delete cascade` | سفارش والد |
| `menu_item_id` | `uuid` | FK | `references menu_items (id) on delete set null` | ارجاع به منو |
| `name` | `text` | - | `not null` | نام فریز‌شده |
| `unit_price` | `integer` | - | `not null check (unit_price >= 0)` | قیمت واحد فریز‌شده |
| `quantity` | `integer` | - | `not null check (quantity > 0)` | تعداد |
| `ingredients` | `text` | - | `null` | ترکیبات در زمان سفارش |
| `note` | `text` | - | `null` | درخواست ویژه |

---

### ۱۱. جدول فراخوان‌های تحویل (`delivery_calls`) — از ۰۰۰۶
هر سفارش آماده‌شده (در چرخه ویتر/باریستا) یک رکورد تحویل اختصاص‌یافته به ویتر دارد.

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه فراخوان تحویل |
| `order_id` | `uuid` | FK, Unique | `not null references orders (id) on delete cascade` | سفارش آماده |
| `waiter_id` | `uuid` | FK | `references staff (id) on delete set null` | ویتر مسئول تحویل |
| `table_number` | `integer` | - | `null` | شماره میز در زمان آماده‌شدن |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ایجاد |
| `seen_at` | `timestamptz` | - | `null` | زمان مشاهده |
| `resolved_at` | `timestamptz` | - | `null` | زمان ثبت تحویل |

*ایندکس:* `delivery_calls_waiter_idx` روی `(waiter_id, created_at desc)` با شرط `resolved_at is null`.

---

### ۱۲. جدول نشانگر چرخش اختصاص ویتر (`order_assignment_cursor`) — از ۰۰۰۶
تک‌ردیفی برای پیاده‌سازی اختصاص Round-Robin بین ویترهای در دسترس.

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `singleton` | `boolean` | PK | `default true check (singleton)` | همیشه یک ردیف `true` |
| `last_waiter_id` | `uuid` | FK | `references staff (id) on delete set null` | آخرین ویتر انتخاب‌شده |
| `updated_at` | `timestamptz` | - | `not null default now()` | زمان آخرین به‌روزرسانی |

---

### ۱۳. جدول تنظیمات صفحه اول منو (`site_settings`) — از ۰۰۰۷ و ۰۰۱۴

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `integer` | PK | `default 1 check (id = 1)` | تک‌ردیف تنظیمات |
| `hero_title` | `text` | - | `not null default 'کافه و موزه تاریخی ودودیان'` | عنوان بنر (همگام با اسلاید اول) |
| `hero_subtitle` | `text` | - | `not null default '...'` | زیرعنوان بنر |
| `hero_image_url` | `text` | - | `not null default ''` | تصویر بنر |
| `hero_autoplay` | `boolean` | - | `not null default true` | چرخش خودکار اسلایدها (۰۰۱۴) |
| `hero_interval_seconds` | `integer` | - | `not null default 5` | فاصله چرخش، محدود به ۲ تا ۳۰ ثانیه (۰۰۱۴) |
| `service_title` | `text` | - | `not null default 'سفارش با مهماندار سر میز'` | عنوان کارت خدمات |
| `service_description` | `text` | - | `not null default '...'` | توضیح کارت خدمات |
| `service_phone_label` | `text` | - | `not null default 'هماهنگی اختصاصی رویداد:'` | برچسب تلفن |
| `service_phone` | `text` | - | `not null default '۰۲۱-۳۳۹۰۰۰۰۰'` | شماره تماس |
| `service_icon` | `text` | - | `not null default 'room_service'` | آیکون کارت خدمات |
| `instagram_url` | `text` | - | `not null default ''` | لینک اینستاگرام (۰۰۲۳)؛ خالی یعنی آیکون نمایش داده نشود |
| `updated_at` | `timestamptz` | - | `not null default now()` | زمان آخرین ویرایش |

---

### ۱۴. جدول اسلایدهای بنر صفحه اول (`hero_slides`) — از ۰۰۱۴

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه اسلاید |
| `image_url` | `text` | - | `not null` | آدرس تصویر اسلاید |
| `title` | `text` | - | `not null default ''` | عنوان اسلاید |
| `subtitle` | `text` | - | `not null default ''` | زیرعنوان اسلاید |
| `sort_order` | `integer` | - | `not null default 0` | ترتیب نمایش |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ایجاد |
| `updated_at` | `timestamptz` | - | `not null default now()` | زمان بروزرسانی |

*ایندکس:* `hero_slides_sort_idx` روی `(sort_order, created_at)`.
*محدودیت‌ها (در RPC):* حداقل ۱ و حداکثر ۱۰ اسلاید؛ عنوان حداکثر ۹۰ و زیرعنوان حداکثر ۱۶۰ کاراکتر؛ تصویر الزامی.

---

### ۱۵. جدول اشتراک‌های اعلان_push (`push_subscriptions`) — از ۰۰۰۸

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه اشتراک |
| `endpoint` | `text` | Unique | `not null` | آدرس endpoint مرورگر |
| `subscription` | `jsonb` | - | `not null` | آبجکت کامل PushSubscription |
| `staff_id` | `uuid` | - | `null` | شناسه پرسنل (اختیاری برای هدف‌گیری اختصاصی) |
| `role` | `text` | - | `not null default 'waiter' check (role in ('waiter','barista'))` | نقش دریافت‌کننده |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ثبت |
| `updated_at` | `timestamptz` | - | `not null default now()` | زمان بروزرسانی |

*ایندکس‌ها:* `push_subscriptions_role_idx` و `push_subscriptions_staff_idx`. فقط سرور Node با اتصال مستقیم دیتابیس به این جدول دسترسی دارد (`revoke all ... from anon, authenticated`).

---

### ۱۶. جدول کتابخانه رسانه (`media_assets`) — از ۰۰۱۲

| نام ستون | نوع داده | کلید | ویژگی / پیش‌فرض | توضیحات |
|---|---|---|---|---|
| `id` | `uuid` | PK | `default gen_random_uuid()` | شناسه رسانه |
| `object_key` | `text` | Unique | `not null` | کلید شیء در آبجکت‌استورج (مثل `site/202612/<hex>.webp`) |
| `public_url` | `text` | - | `not null` | آدرس عمومی تصویر |
| `size_bytes` | `bigint` | - | `not null check (size_bytes >= 0)` | حجم فایل |
| `mime_type` | `text` | - | `not null` | نوع MIME (jpeg/png/webp) |
| `original_name` | `text` | - | `null` | نام فایل اصلی |
| `sha256` | `text` | - | `null` | هش محتوا |
| `uploaded_by` | `uuid` | FK | `references staff (id) on delete set null` | آپلودکننده (ادمین) |
| `created_at` | `timestamptz` | - | `not null default now()` | زمان ثبت |

*ایندکس:* `media_assets_created_idx` روی `(created_at desc)`.
*حذف:* API سرور پیش از حذف، استفاده تصویر در `menu_items.image_url`، `site_settings.hero_image_url` و `hero_slides.image_url` را بررسی می‌کند و در صورت استفاده پاسخ `409` می‌دهد.

---

## ۳. روابط بین جداول (Entity Relationship)

```
[categories] 1 ──── ∞ [menu_items]
                             │
                             │ (0..1 references)
                             ▼
  [tables] 1 ──── ∞ [table_sessions] 1 ──── ∞ [orders] 1 ──── ∞ [order_items]
      │                     │                     │
      │                     │                     ├── waiter_id ──────► [staff]
      │ 1                   │                     ├── assigned_waiter_id ► [staff]
      │                     │                     │
      ▼                     ▼                     ▼
   ∞ [guest_requests] ──────┘             [delivery_calls] ──► [staff]
                                                   │
                                                   ▼
                                          [order_assignment_cursor] ──► [staff]

[staff] 1 ──── ∞ [staff_sessions]
[staff] 1 ──── ∞ [login_attempts] (با staff_code)
[staff] 1 ──── ∞ [media_assets] (uploaded_by)

[site_settings] (تک‌ردیف)     [hero_slides] (چند اسلاید)
[push_subscriptions] (مستقل؛ role/staff_id)
```

1. **`categories` ──(1:N)──> `menu_items`:** حذف دسته منوط به نبود آیتم فعال است (`on delete restrict`).
2. **`tables` ──(1:N)──> `table_sessions`:** با ایندکس یکتای شرطی، همزمان فقط یک نشست `'open'` برای هر میز وجود دارد.
3. **`table_sessions` ──(1:N)──> `orders`:** یک نشست ممکن است چندین سفارش داشته باشد.
4. **`orders` ──(1:N)──> `order_items`:** با حذف سفارش (مثلاً از `admin_delete_order`)، اقلام نیز حذف می‌شوند (`on delete cascade`).
5. **`orders` ──(1:1)──> `delivery_calls`:** هر سفارش آماده یک فراخوان تحویل دارد؛ با حذف سفارش حذف می‌شود.
6. **`staff` ──(1:N)──> `staff_sessions`:** هر پرسنل می‌تواند نشست‌های ورود متعدد (با بسته شدن قبلی‌ها) داشته باشد.
7. **`table_sessions` ──(1:N)──> `guest_requests`:** فراخوان‌های مهمان متعلق به همان نشست و میز هستند.
8. **`staff` ──(1:N)──> `media_assets`:** ثبت آپلودکننده تصویر.

---

## ۴. تریگرها و توابع محافظتی (Triggers & Integrity Guards)

### ۱. محافظ گذار وضعیت سفارش (`enforce_order_transition`) — به‌روزرسانی‌شده در ۰۰۰۶
تریگر `BEFORE UPDATE OF status ON orders`:

```
[confirmed] ──► [preparing] ──► [ready] ──► [delivered] ──► [paid]
     │               │              │              │
     └───────────────┴──────────────┴──────────────┴──────► [cancelled]
```

نام‌های مستعار قدیمی:
- `sent_to_admin` می‌تواند به `confirmed`, `in_preparation`, `preparing`, `cancelled` برود.
- `in_preparation` همانند `preparing` به `ready` یا `cancelled` می‌رود.

رفتار خودکار:
- ورود به `preparing` یا `in_preparation` ──> `confirmed_at = now()`
- ورود به `ready` ──>
  - اگر `assigned_waiter_id` خالی باشد، تابع `pick_available_waiter()` یک ویتر فعال و در دسترس را به‌صورت چرخشی انتخاب می‌کند؛ اگر هیچ ویتر در دسترسی نباشد خطای `check_violation` صادر می‌شود.
  - `ready_at = now()` و `delivery_call_sent_at = now()`
  - درج رکورد در `delivery_calls` (با `on conflict (order_id) do nothing`)
- ورود به `delivered` ──> `delivered_at = now()` و `resolved_at = now()` برای `delivery_calls` مربوطه
- ورود به `paid` ──> `paid_at = now()`

### ۲. همگام‌سازی وضعیت میز با فراخوان (`sync_table_status`) — به‌روزرسانی‌شده در ۰۰۰۲
تریگر `AFTER INSERT OR UPDATE OF status ON guest_requests`:
- فراخوان جدید `pending`: اگر `type = 'order'` باشد میز `active` و در غیر این صورت `calling` می‌شود.
- فراخوان `accepted` / `rejected` / `expired`: وضعیت میز به `active` برمی‌گردد.

### ۳. تولید رویداد اعلان_push (`emit_push_event`) — از ۰۰۰۹
تریگرهای `AFTER INSERT` روی جداول زیر، payload JSON را با `pg_notify('vadoodian_push', payload)` منتشر می‌کنند:
- `guest_requests` (فقط برای `status = 'pending'`) ──> `{ kind: 'call', tableNumber, requestType }`
- `orders` ──> `{ kind: 'new_order', tableNumber, items }`
- `delivery_calls` ──> `{ kind: 'delivery', waiterId, tableNumber }`

---

## ۵. امنیت پایگاه داده و سیاست‌های RLS (Row Level Security)

تمامی جداول `ENABLE ROW LEVEL SECURITY` دارند. خلاصه دسترسی‌ها:

1. **دسترسی عمومی (نقش `anon`):**
   - `menu_items`: خواندن اقلام با `is_available = true` و `show_in_qr = true` (`menu_public_read`).
   - `categories`: خواندن دسته‌های فعال (`categories_public_read`).
   - `site_settings` و `hero_slides`: خواندن عمومی (`site_settings_public_read`, `hero_slides_public_read`).
   - **هیچ دسترسی مستقیمی به `staff`, `tables`, `table_sessions`, `guest_requests`, `orders`, `order_items`, `staff_sessions`, `login_attempts`, `delivery_calls`, `order_assignment_cursor`, `push_subscriptions`, `media_assets` برای `anon` وجود ندارد.** ارتباطات مشتری و پرسنل الزاماً از طریق RPCهای `SECURITY DEFINER` انجام می‌شود.

2. **دسترسی کاربران واردشده (نقش `authenticated`):**
   - هر پرسنل با سیاست `staff_select_self` می‌تواند رکورد خودش در `staff` را بخواند (`auth_user_id = auth.uid()`).
   - تابع `public.is_admin()` وجود رکورد فعال با `role = 'admin'` و `auth_user_id = auth.uid()` را بررسی می‌کند.
   - ادمین تاییدشده با پالیسی‌های `*_admin_all` (روی جداول موجود در ۰۰۰۳) و پالیسی‌های اختصاصی `site_settings_admin_write`، `hero_slides_admin_write` و `media_assets_admin_all` دسترسی کامل دارد.
   - `push_subscriptions` هیچ دسترسی مستقیمی برای `anon/authenticated` ندارد (`revoke all`) و فقط سرور Node با اتصال مستقیم به آن دسترسی دارد.

---

## ۶. فهرست توابع ذخیره‌شده و رویه‌های امنیتی (RPC List)

### الف. توابع عمومی مشتری (Grant: `anon, authenticated`)

| نام تابع (RPC) | پارامترها | شرح عملکرد |
|---|---|---|
| `customer_session` | `p_qr_token text` | استعلام میز فعال با QR، ایجاد یا اتصال به نشست باز و صدور/بازگرداندن `guest_token` |
| `customer_state` | `p_guest_token text` | دریافت وضعیت فعلی میز، فراخوان در جریان و فیش‌های باز مشتری |
| `create_guest_call` | `p_guest_token text, p_type text default 'call_waiter', p_note text default null` | ثبت فراخوان ویتر/سرویس/صورت‌حساب با جلوگیری از تکرار فراخوان باز |
| `waiter_login` | `p_code text, p_pin text default ''` | ورود پرسنل (`waiter`/`barista`) فقط با کد کاربری، کنترل نرخ ۵ تلاش/۱۵ دقیقه، بستن نشست قبلی و صدور توکن؛ مقدار `p_pin` نادیده گرفته می‌شود |
| `waiter_logout` | `p_token text` | ابطال توکن نشست پرسنل (`ended_at = now()`) |
| `staff_profile` | `p_token text` | هویت پرسنل واردشده شامل نقش و `isAvailable` |
| `waiter_state` | `p_token text` | واکشی اطلاعات سالن: میزها، فراخوان‌های امروز حل‌نشده، سفارش‌های فعال (`confirmed`, `preparing`, `ready`, `delivered` و نام‌های مستعار)، سابقه ۵ روز اخیر (`historyOrders`) و آمار |
| `waiter_set_availability` | `p_token text, p_available boolean` | تغییر وضعیت در دسترس بودن فقط برای نقش `waiter` |
| `waiter_accept_call` | `p_token text, p_call_id uuid` | پذیرش فراخوان (`pending`/`seen`/`accepted`) و ثبت `seen_at` و `handled_by` |
| `waiter_resolve_call` | `p_token text, p_call_id uuid` | رفع فراخوان (`resolved_at = now()`) |
| `waiter_release_call` | `p_token text, p_call_id uuid` | بازگرداندن فراخوان پذیرفته‌نشده به `pending` هنگام خروج از صفحه سفارش |
| `waiter_open_table` | `p_token text, p_table_number integer` | باز کردن دستی نشست برای میز |
| `waiter_create_order` | `p_token text, p_table_number integer, p_items jsonb, p_note text default null` | استعلام قیمت از `menu_items`، محاسبه ۱۰٪ حق سرویس، ایجاد `orders` با وضعیت `confirmed` و `order_items`، بستن فراخوان‌های باز/پذیرفته‌شده میز |
| `waiter_update_order` | `p_token text, p_order_id uuid, p_items jsonb` | ویرایش اقلام فیش توسط ویتر ثبت‌کننده یا ویتر اختصاص‌یافته تا قبل از بستن (`paid`/`cancelled` نه)؛ قیمت اقلام منو از دیتابیس، محدودیت اقلام سفارشی به اقلام قبلی همان فیش، بازمحاسبه ۱۰٪ حق سرویس و مجموع؛ وضعیت را تغییر نمی‌دهد |
| `waiter_update_order_status` | `p_token text, p_order_id uuid, p_status text` | به‌روزرسانی وضعیت سفارش بر اساس قوانین تریگر |
| `waiter_close_table` | `p_token text, p_table_number integer` | بستن نشست باز میز (`closed`) و آزادسازی میز (`free`) |
| `waiter_deliveries` | `p_token text` | فهرست فراخوان‌های تحویل امروز اختصاص‌یافته به ویتر (سفارش‌های `ready`) |
| `waiter_mark_delivered` | `p_token text, p_order_id uuid` | ثبت تحویل سفارش آماده (`delivered`) توسط ویتر مسئول |
| `barista_state` | `p_token text` | صف سفارش‌های `confirmed` و `preparing` بدون قیمت |
| `barista_start_order` | `p_token text, p_order_id uuid` | شروع آماده‌سازی: `confirmed` ──► `preparing` (فقط نقش `barista`) |
| `barista_finish_order` | `p_token text, p_order_id uuid` | اتمام آماده‌سازی: `preparing` ──► `ready`، اختصاص ویتر چرخشی، ساخت `delivery_calls` و بازگرداندن مشخصات ویتر مسئول |

### ب. توابع مدیریتی (Grant: `authenticated` — فقط ادمین فعال با `is_admin()`)

| نام تابع (RPC) | پارامترها | شرح عملکرد |
|---|---|---|
| `is_admin` | - | بررسی ادمین فعال بودن کاربر جاری (`auth.uid()`) |
| `admin_upsert_staff` | `p_id uuid, p_name text, p_code text, p_pin text, p_shift text, p_role text default 'waiter'` | افزودن یا ویرایش ویتر/باریستا؛ در صورت وجود کد غیرفعال قبلی همان رکورد را دوباره فعال می‌کند؛ `p_pin`/`p_shift` صرفاً برای سازگاری ذخیره می‌شوند |
| `admin_upsert_waiter` | `p_id uuid, p_name text, p_code text, p_pin text, p_shift text` | پوشش سازگاری برای `admin_upsert_staff(..., 'waiter')` |
| `admin_set_waiter_pin` | `p_id uuid, p_pin text` | تغییر هش پین قدیمی (در UI جدید استفاده نمی‌شود) |
| `admin_delete_waiter` | `p_id uuid` | غیرفعال‌سازی حساب ویتر/باریستا (`is_active=false`, `is_available=false`) و بستن نشست‌های فعال؛ در صورت نبود رکورد `not_found` |
| `admin_add_table` | `p_number integer, p_capacity integer` | افزودن میز جدید یا فعال‌سازی مجدد میز غیرفعال با `qr_token` تازه؛ در صورت تکرار میز فعال `duplicate_table` |
| `admin_delete_table` | `p_number integer` | بستن نشست‌های باز میز، غیرفعال‌سازی میز (`is_active=false`) و وضعیت `free` |
| `admin_create_call` | `p_table_number integer, p_type text default 'call_waiter'` | ایجاد فراخوان دستی از پنل مدیریت برای میز |
| `admin_update_order_status` | `p_order_id uuid, p_status text` | تغییر وضعیت سفارش از پنل مدیریت (پس از نرمال‌سازی وضعیت‌های مستعار در کلاینت) |
| `admin_update_order` | `p_order_id uuid, p_items jsonb, p_note text default null, p_table_number integer default null, p_waiter_id uuid default null, p_payment_method text default null` | ویرایش کامل اقلام (تعداد/قیمت/افزودن/حذف)، یادداشت، میز، ویتر و روش پرداخت؛ بازمحاسبه جمع‌ها سمت سرور؛ وضعیت را تغییر نمی‌دهد |
| `admin_create_order` | `p_table_number integer, p_items jsonb, p_note text default null, p_waiter_id uuid default null, p_payment_method text default null, p_status text default 'confirmed'` | ثبت دستی فیش جدید توسط ادمین با اقلام منو یا سفارشی، محاسبه ۱۰٪ حق سرویس سمت سرور، ایجاد نشست باز در صورت نیاز و انتخاب وضعیت اولیه `confirmed`/`delivered`/`paid` |
| `admin_delete_order` | `p_order_id uuid` | حذف فیزیکی سفارش و (با cascade) اقلام و `delivery_calls` |
| `admin_save_site_settings` | `p_payload jsonb` | ذخیره اتمیک تنظیمات صفحه اول و اسلایدهای بنر با اعتبارسنجی کامل (۱ تا ۱۰ اسلاید، بازه ۲ تا ۳۰ ثانیه) |

### ج. توابع کمکی داخلی

| نام تابع | توضیح |
|---|---|
| `normalize_digits(p text)` | تبدیل ارقام فارسی/عربی به لاتین |
| `waiter_from_token(p_token text)` | اعتبارسنجی توکن نشست پرسنل (فعال، منقضی‌نشده، پرسنل فعال) و به‌روزرسانی `last_seen_at` |
| `staff_from_token(p_token text)` | اعتبارسنجی توکن پرسنل با نقش `waiter`/`barista` و وضعیت `is_available` |
| `staff_id_from_token(p_token text)` | استخراج شناسه پرسنل از توکن |
| `pick_available_waiter()` | انتخاب چرخشی (Round-Robin) یک ویتر فعال و در دسترس با قفل ردیف `order_assignment_cursor` |
| `enforce_order_transition()` | تریگر محافظ وضعیت و اختصاص خودکار در `ready` |
| `sync_table_status()` | تریگر همگام‌سازی وضعیت میز با فراخوان |
| `emit_push_event()` | تریگر انتشار رویداد روی کانال `vadoodian_push` |
