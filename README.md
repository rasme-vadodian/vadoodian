# سامانه مدیریت کافه و رستوران ودودیان (Vadoodian)

> سامانه مدرن، بلادرنگ (Real-time) و یکپارچه مدیریت سالن، فراخوان ویتر، ثبت سفارش، صف باریستا، چاپ فیش حرارتی و مانیتورینگ سفارشات برای کافه و رستوران، پیاده‌سازی‌شده با **React 19**، **Supabase** و **Node/Express**.

---

## ۱. نمای کلی و اهداف پروژه

پروژه **ودودیان** یک راهکار نرم‌افزاری تحت وب برای بهبود سرعت و کیفیت خدمات‌رسانی در سالن کافه/رستوران است. این سیستم چهار نقش کاربری مجزا را با کمترین اصطکاک به یکدیگر متصل می‌کند:

1. **مشتری (Guest / Customer):**
   - بدون نیاز به نصب اپلیکیشن یا ورود به سیستم (No Login).
   - دسترسی سریع با اسکن کد QR اختصاصی روی هر میز (`/t/:qrToken`).
   - مشاهده منوی دیجیتال تعاملی، جستجو، بنر چرخان (Hero Slider)، جزئیات آیتم‌ها، داستان و ترکیبات محصولات.
   - ثبت مستقیم فراخوان ویتر (Call Waiter) بدون سبد خرید مستقیم (سفارش نهایی در سالن توسط ویتر ثبت می‌شود).
   - پیش‌نمایش عمومی منو بدون اسکن QR در مسیر `/menu`.
2. **ویتر / مهماندار (Waiter Workspace):**
   - ورود سریع فقط با **کد کاربری** (بدون پین و بدون حساب Supabase Auth) طراحی‌شده برای تبلت و موبایل.
   - مانیتورینگ زنده میزهای سالن، صف فراخوان‌ها و فراخوان‌های تحویل اختصاص‌یافته.
   - ثبت سفارش سر میز، انتخاب اقلام منو، ثبت یادداشت و ارسال مستقیم به صف باریستا.
   - تغییر وضعیت در دسترس بودن (`is_available`) برای دریافت اختصاصی سفارش‌های آماده (چرخش Round-Robin).
   - تحویل سفارش آماده به میز، بستن حساب/آزادسازی میز و مشاهده سابقه سفارش‌های انجام‌شده (۵ روز اخیر).
   - پخش صدای هشدار سفارشی + پشتیبانی اعلان_push (PWA).
3. **باریستا (Barista Workspace):**
   - ورود با همان کد کاربری مشترک پرسنل (`/waiter/login` یا `/admin/login`).
   - مشاهده صف سفارش‌های جدید (FIFO) بدون نمایش قیمت.
   - تغییر وضعیت سفارش از `confirmed` → `preparing` → `ready`؛ با آماده شدن سفارش، به‌صورت خودکار به یک ویترِ در دسترس اختصاص می‌یابد.
4. **مدیر سالن / صندوق (Admin Dashboard):**
   - ورود امن با ایمیل و رمز عبور از طریق Supabase Auth و بررسی نقش فعال مدیر.
   - مانیتورینگ زنده میزها، فراخوان‌ها و وضعیت سالن.
   - مدیریت فیش‌های سفارش با فیلتر روزانه، ویرایش کامل اقلام/میز/ویتر/روش پرداخت، حذف و چاپ فیش حرارتی.
   - مدیریت کاتالوگ منو (دسته‌بندی‌ها، قیمت‌ها، موجودی اقلام، تصاویر).
   - مدیریت محتوای صفحه اول منو (بنر چرخان چنداسلایدی و کارت خدمات).
   - کتابخانه رسانه متصل به آبجکت‌استورج S3 (آپلود، همگام‌سازی باکت، حذف فایل بلااستفاده).
   - مدیریت پرسنل (ویتر/باریستا)، کدهای کاربری و مشاهده آمار عملکرد.

---

## ۲. پشته فناوری (Tech Stack)

| لایه | تکنولوژی | توضیحات |
|---|---|---|
| **Frontend Framework** | **React 19** + **TypeScript** | رندرینگ سریع، تایپ‌های دقیق و مدرن |
| **Build Tool / Bundler** | **Vite 8** | بیلد سریع با بهینه‌سازی کدهای فرانت‌اند |
| **Styling** | **Tailwind CSS v4** | استایل‌دهی مدرن Utility-first، پشتیبانی کامل از راست‌به‌چپ (`dir="rtl"`) |
| **UI Components & Icons** | **Lucide React** + **Google Material Symbols** | آیکون‌های استاندارد و هماهنگ |
| **Animations** | **Motion** (Framer Motion v12) | انیمیشن‌های روان برای کارت‌ها، مودال‌ها و نوتیفیکیشن‌ها |
| **Backend & Database** | **Supabase** (PostgreSQL 15+) | پایگاه داده رابطه‌ای، توابع RPC، Realtime Broadcast و Auth |
| **Security & Policies** | **PostgreSQL RLS (Row Level Security)** | امنیت داده در سطح رکوردها و تفکیک دسترسی مشتری، ویتر، باریستا و ادمین |
| **App Server** | **Node.js 20+ / Express 4** | سرو فایل‌های استاتیک SPA، API آپلود/رسانه، Web Push، وب‌سوکت Print Agent و `/api/healthz` |
| **Object Storage** | **S3-compatible (هم‌روش)** | ذخیره تصاویر منو، بنر و کتابخانه رسانه |
| **Push Notifications** | **Web Push (web-push) + PWA** | اعلان برای ویتر و باریستا هنگام بسته/قفل بودن صفحه |
| **Thermal Printing** | **Print Agent (Windows/ESC-POS)** | چاپ فیش آشپزخانه و فاکتور روی پرینتر حرارتی از طریق WebSocket |
| **Database Tooling** | **pg (node-postgres)** + **tsx** | اسکریپت‌های مدیریت مستقیم مایگریشن‌ها، Seed و بکاپ |

---

## ۳. ساختار پوشه‌ها و فایل‌ها (Folder Structure)

```text
vadoodian-main/
├── docs/                              # مستندات جامع معماری، دیتابیس، استقرار و چاپ
│   ├── ARCHITECTURE.md                # معماری کلاینت، جریان داده، جریان نقش‌ها و کامپوننت‌ها
│   ├── database-schema.md             # جزئیات کامل جداول، ایندکس‌ها، تریگرها، RLS و RPCها
│   ├── DEPLOY-HAMRAVESH.md            # راهنمای دپلوی و استقرار روی هم‌روش + S3 و Push و Print
│   ├── PRINTING.md                    # معماری Print Agent و چاپ فیش حرارتی
│   └── MIGRATE-FROM-CLOUDFLARE.md     # راهنمای مهاجرت DNS/CDN از Cloudflare به زیرساخت داخلی
├── print-agent/                       # عامل چاپ فیش حرارتی روی کامپیوتر متصل به پرینتر
│   ├── index.mjs                      # اتصال WebSocket به سرور و ارسال ESC/POS خام
│   ├── raw-print.ps1                  # ارسال بایت خام به صف چاپ ویندوز (winspool)
│   └── README.md                      # راهنمای نصب و اجرای Print Agent
├── public/                            # فایل‌های استاتیک، آیکون‌ها، PWA
│   ├── manifest.webmanifest           # مانیفست PWA
│   └── sw.js                          # سرویس‌ورکر نمایش اعلان_push
├── scripts/                           # اسکریپت‌های مدیریتی Node.js
│   ├── admin.mjs                      # ابزار CLI ساخت و ارتقای کاربر ادمین در Supabase
│   ├── backup.mjs                     # بکاپ کامل schema public به SQL + JSON
│   ├── db.mjs                         # ابزار CLI اجرای کوئری و مایگریشن‌های SQL
│   ├── generate-icons.mjs             # تولید آیکون‌های PNG برای PWA
│   ├── generate-vapid.mjs             # تولید کلیدهای VAPID برای Web Push
│   ├── seed.ts                        # انتقال داده‌های منوی اولیه به دیتابیس
│   └── set-password.mjs               # تعیین/بازنشانی رمز کاربر ادمین در auth.users
├── server/                            # سرور Node/Express (استاتیک + APIهای داخلی)
│   ├── index.mjs                      # APIها، احراز هویت ادمین، Web Push، LISTEN/NOTIFY و WebSocket چاپ
│   └── s3.mjs                         # کلاینت S3-compatible برای آپلود/حذف/فهرست اشیا
├── src/                               # سورس کد فرانت‌اند
│   ├── components/
│   │   ├── admin/                     # پنل مدیریت (میزها، سفارش‌ها، منو، محتوا، رسانه، پرسنل)
│   │   ├── barista/                   # پنل باریستا (صف سفارش‌های FIFO)
│   │   ├── common/                    # صفحه لندینگ، بنر چرخان، لودر، PushToggle، GlobalModeBar
│   │   ├── customer/                  # منوی مشتری، جزئیات آیتم و پیش‌نمایش منو
│   │   └── waiter/                    # ورود پرسنل، کارتابل ویتر، ثبت سفارش و مودال‌ها
│   ├── context/                       # کانتکست‌های سراسری وضعیت اپلیکیشن (AppContext)
│   ├── data/                          # داده‌های موک/اولیه منو و تنظیمات پیش‌فرض صفحه اول
│   ├── shared/
│   │   ├── api/                       # لایه ارتباط با Supabase/API داخلی و مپرهای داده
│   │   │   ├── admin.ts               # متدهای پنل مدیریت
│   │   │   ├── barista.ts             # صف باریستا و شروع/اتمام سفارش
│   │   │   ├── customer.ts            # نشست مشتری با QR و فراخوان ویتر
│   │   │   ├── waiter.ts              # ورود پرسنل، کارتابل، تحویل، پروفایل و در دسترس بودن
│   │   │   ├── menu.ts                # دریافت و مدیریت کاتالوگ منو
│   │   │   ├── siteSettings.ts        # تنظیمات صفحه اول منو و اسلایدهای بنر
│   │   │   ├── uploads.ts             # آپلود تصویر و کتابخانه رسانه
│   │   │   ├── push.ts                # اشتراک‌/لغو اشتراک Web Push
│   │   │   ├── realtime.ts            # کانال Broadcast سفارش‌ها و فراخوان تحویل
│   │   │   ├── mappers.ts             # تبدیل ساختار دیتابیس (snake_case) به UI (camelCase)
│   │   │   └── supabase.ts            # اینستنس کلاینت Supabase در مرورگر
│   │   ├── audio/                     # پخش و مدیریت صدای هشدار سفارش/فراخوان
│   │   ├── auth/                      # احراز هویت ادمین (Supabase Auth + نقش staff)
│   │   ├── print/                     # رندر فیش روی Canvas و تبدیل به رستر ۱-بیتی
│   │   ├── realtime/                  # کانال Realtime تابلوی سالن (vadoodian:board)
│   │   └── router.ts                  # روتر سبک مبتنی بر HTML5 History API
│   ├── types/                         # تعاریف تایپ‌های جامع سامانه (index.ts)
│   ├── App.tsx                        # کامپوننت ریشه و راه‌اندازی روت‌ها و گیت‌های نقشی
│   ├── index.css                      # استایل‌های سراسری، فونت‌ها و پیکربندی Tailwind
│   └── main.tsx                       # نقطه ورود React و رندر اولیه برنامه
├── supabase/
│   ├── migrations/                    # اسکریپت‌های رسمی SQL مایگریشن (0001 تا 0019)
│   └── tests/                         # اسکریپت‌های اعتبارسنجی و تست مایگریشن‌ها
├── Dockerfile                         # بیلد فرانت و اجرای سرور Node در کانتینر (پورت 8080)
├── .env.example                       # نمونه متغیرهای محیطی فرانت و سرور
├── index.html                         # فایل اصلی HTML و متاتگ‌های نمایش موبایل
├── package.json                       # وابستگی‌ها و اسکریپت‌های npm
├── tsconfig.json                      # تنظیمات کامپایلر TypeScript
└── vite.config.ts                     # تنظیمات بیلد و پلاگین‌های Vite
```

---

## ۴. راه‌اندازی و اجرای محلی (Local Development)

### پیش‌نیازها
- **Node.js**: نسخه 20 به بالا (Docker از نسخه 22 استفاده می‌کند)
- **npm**: نسخه 10 به بالا
- **یک پروژه فعال در Supabase** (یا اینستنس لوکال Supabase CLI)

### گام ۱: دریافت وابستگی‌ها
```bash
npm install
```

### گام ۲: تنظیم متغیرهای محیطی (`.env`)
یک فایل `.env` در ریشه پروژه بسازید. متغیرهای اصلی:

```env
# تنظیمات فرانت‌اند (برای اتصال مرورگر به Supabase)
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# تنظیمات اسکریپت‌های سیستمی، سرور و ادمین
SUPABASE_DB_HOST=aws-0-eu-central-1.pooler.supabase.com
SUPABASE_DB_PORT=5432
SUPABASE_DB_NAME=postgres
SUPABASE_DB_USER=postgres.your-project-id
SUPABASE_DB_PASSWORD=your-database-password
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# سرور Node
PORT=8080
# اختیاری: سرور APIهای داخلی و بررسی ادمین از این دو استفاده می‌کند؛
# اگر خالی باشند از VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY (و .env.production) استفاده می‌شود.
SUPABASE_URL=
SUPABASE_ANON_KEY=

# آبجکت‌استورج S3-compatible (اختیاری برای آپلود تصویر/کتابخانه رسانه)
S3_ENDPOINT=
S3_REGION=default
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
S3_PUBLIC_BASE_URL=
S3_FORCE_PATH_STYLE=true

# اعلان_push (PWA) — با `node scripts/generate-vapid.mjs` بسازید
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:info@vadoodian.ir
PUSH_SEND_SECRET=

# Print Agent (چاپ فیش حرارتی) — بدون آن /api/print غیرفعال است
PRINT_AGENT_TOKEN=
# PRINT_ACK_TIMEOUT_MS=20000
```

> متغیرهای `GEMINI_API_KEY` و `APP_URL` موجود در `.env.example` مربوط به محیط اولیه AI Studio هستند و برای اجرای فعلی سامانه لازم نیستند.

### گام ۳: اجرای مایگریشن‌های دیتابیس
برای اعمال ساختار جداول، ایندکس‌ها، تریگرها و توابع RPC روی Supabase، مایگریشن‌ها را به ترتیب اجرا کنید:

```bash
node scripts/db.mjs run supabase/migrations/0001_init.sql
node scripts/db.mjs run supabase/migrations/0002_orders_guards_realtime.sql
node scripts/db.mjs run supabase/migrations/0003_admin_auth.sql
node scripts/db.mjs run supabase/migrations/0004_drop_table_section.sql
node scripts/db.mjs run supabase/migrations/0005_sessions_qr_orders.sql
node scripts/db.mjs run supabase/migrations/0006_barista_waiter_assignment.sql
node scripts/db.mjs run supabase/migrations/0007_site_settings.sql
node scripts/db.mjs run supabase/migrations/0008_push_subscriptions.sql
node scripts/db.mjs run supabase/migrations/0009_push_events.sql
node scripts/db.mjs run supabase/migrations/0010_staff_login_code_only.sql
node scripts/db.mjs run supabase/migrations/0011_staff_delete_and_reactivate.sql
node scripts/db.mjs run supabase/migrations/0012_media_assets.sql
node scripts/db.mjs run supabase/migrations/0013_fix_table_delete_readd.sql
node scripts/db.mjs run supabase/migrations/0014_hero_slider.sql
node scripts/db.mjs run supabase/migrations/0015_admin_delete_order.sql
node scripts/db.mjs run supabase/migrations/0016_waiter_release_call.sql
node scripts/db.mjs run supabase/migrations/0017_admin_update_order.sql
node scripts/db.mjs run supabase/migrations/0018_waiter_daily_calls_history.sql
node scripts/db.mjs run supabase/migrations/0019_waiter_state_active_statuses.sql
node scripts/db.mjs run supabase/migrations/0020_waiter_active_orders_scope.sql
node scripts/db.mjs run supabase/migrations/0021_admin_create_order.sql
node scripts/db.mjs run supabase/migrations/0022_waiter_update_order.sql
node scripts/db.mjs run supabase/migrations/0023_site_settings_instagram.sql
node scripts/db.mjs run supabase/migrations/0024_fix_site_settings_delete.sql
```

### گام ۴: تزریق داده‌های منو (Seed Data)
```bash
npm run seed
```

### گام ۵: ساخت کاربر مدیر (Admin)
```bash
# ایجاد مستقیم ادمین جدید (نیازمند SUPABASE_SERVICE_ROLE_KEY):
npm run admin:create -- admin@example.com "YourSecurePassword123" "مدیر اصلی" ADMIN

# یا ارتقای کاربری که قبلاً در Supabase Auth ساخته شده است:
npm run admin:promote -- admin@example.com "مدیر اصلی" ADMIN

# تعیین/بازنشانی رمز کاربر ادمین موجود:
npm run admin:set-password -- admin@example.com "NewPassword123"
```

### گام ۶: اجرای فرانت‌اند و سرور
حالت توسعه فرانت‌اند:
```bash
npm run dev
```
آدرس پیش‌فرض: `http://localhost:3000`

برای استفاده از APIهای داخلی (آپلود تصویر، کتابخانه رسانه، Push، چاپ و احراز هویت ادمین) سرور Node را نیز اجرا کنید:
```bash
npm run dev:server
```
آدرس پیش‌فرض سرور: `http://localhost:8080/api/healthz`

یا برای اجرای پروداکشن به‌صورت یکجا:
```bash
npm run build
npm start
```

---

## ۵. اسکریپت‌های موجود در پروژه

| اسکریپت | دستور | توضیحات |
|---|---|---|
| اجرای محیط توسعه فرانت | `npm run dev` | اجرای Vite با هات‌لودینگ روی پورت 3000 |
| اجرای سرور Node | `npm run dev:server` | اجرای `server/index.mjs` (APIها، استاتیک، Web Push، چاپ) |
| اجرای پروداکشن | `npm start` | اجرای مستقیم سرور Node روی `dist/` |
| بیلد پروداکشن | `npm run build` | کامپایل فرانت‌اند به پوشه `dist/` |
| پیش‌نمایش بیلد | `npm run preview` | پیش‌نمایش نسخه کامپایل‌شده |
| بررسی خطاهای تایپ | `npm run lint` | بررسی استاتیک کد بدون کامپایل (`tsc --noEmit`) |
| سید اولیه منو | `npm run seed` | انتقال داده‌های اولیه به جداول Supabase |
| ابزار مدیریت دیتابیس | `npm run db` | اتصال مستقیم و اجرای کوئری/مایگریشن SQL |
| بکاپ دیتابیس | `npm run backup` | خروجی SQL و JSON از schema `public` در پوشه `backups/` |
| ساخت کاربر ادمین | `npm run admin:create` | ساخت اکانت ادمین در Supabase Auth و جدول پرسنل |
| ارتقا به نقش ادمین | `npm run admin:promote` | انتساب نقش `admin` به ایمیل موجود در دیتابیس |
| تعیین رمز ادمین | `npm run admin:set-password` | تعیین/بازنشانی رمز کاربر در `auth.users` |
| تولید آیکون‌های PWA | `npm run icons` | ساخت آیکون‌های PNG در `public/icons` |
| تولید کلیدهای VAPID | `node scripts/generate-vapid.mjs` | تولید `VAPID_PUBLIC_KEY` و `VAPID_PRIVATE_KEY` |
| اجرای Print Agent | `npm run print:agent` | اجرای سرویس چاپ روی ویندوز متصل به پرینتر حرارتی |

---

## ۶. مایگریشن‌های دیتابیس

| فایل | خلاصه تغییرات |
|---|---|
| `0001_init.sql` | ساختار پایه جداول، اینام‌ها، تریگرهای گذار وضعیت و RLS |
| `0002_orders_guards_realtime.sql` | تکمیل فیش‌ها، محافظ وضعیت، همگام‌سازی میز و Realtime |
| `0003_admin_auth.sql` | احراز هویت ادمین با Supabase Auth (`is_admin`, `*_admin_all`) |
| `0004_drop_table_section.sql` | حذف ستون قدیمی `section` از میزها |
| `0005_sessions_qr_orders.sql` | نشست ویتر (`staff_sessions`)، محدودیت ورود، QR مشتری و RPCهای اصلی |
| `0006_barista_waiter_assignment.sql` | نقش `barista`، وضعیت‌های `confirmed/preparing`، `delivery_calls`، اختصاص چرخشی ویتر و RPCهای باریستا |
| `0007_site_settings.sql` | جدول تنظیمات صفحه اول منو |
| `0008_push_subscriptions.sql` | جدول اشتراک‌های Web Push |
| `0009_push_events.sql` | تریگرهای `pg_notify` روی کانال `vadoodian_push` |
| `0010_staff_login_code_only.sql` | ورود پرسنل فقط با کد کاربری (بدون پین) |
| `0011_staff_delete_and_reactivate.sql` | غیرفعال‌سازی پرسنل و فعال‌سازی دوباره کد حذف‌شده |
| `0012_media_assets.sql` | جدول کتابخانه رسانه (`media_assets`) |
| `0013_fix_table_delete_readd.sql` | فعال‌سازی دوباره میز حذف‌شده با QR جدید |
| `0014_hero_slider.sql` | جدول `hero_slides` و RPC ذخیره اتمیک تنظیمات صفحه اول |
| `0015_admin_delete_order.sql` | حذف کامل سفارش توسط ادمین (`admin_delete_order`) |
| `0016_waiter_release_call.sql` | آزادسازی فراخوان پذیرفته‌نشده و حفظ فراخوان‌های accepted |
| `0017_admin_update_order.sql` | ویرایش کامل اقلام/میز/ویتر/پرداخت سفارش (`admin_update_order`) |
| `0018_waiter_daily_calls_history.sql` | پاک‌سازی روزانه فراخوان‌ها و سابقه سفارش‌های ۵ روز اخیر ویتر |
| `0019_waiter_state_active_statuses.sql` | نمایش سفارش‌های `confirmed` و `preparing` در کارتابل ویتر |
| `0020_waiter_active_orders_scope.sql` | محدودکردن سفارش‌های جاری/سابقه پنل ویتر و اصلاح ثبت تحویل |
| `0021_admin_create_order.sql` | ثبت دستی فیش جدید توسط ادمین (`admin_create_order`) |
| `0022_waiter_update_order.sql` | ویرایش اقلام فیش توسط ویتر قبل از بستن فیش (`waiter_update_order`) و افزودن `menuItemId` به `waiter_state` |
| `0023_site_settings_instagram.sql` | افزودن لینک اینستاگرام به تنظیمات صفحه اول منو (`instagram_url`) |
| `0024_fix_site_settings_delete.sql` | اصلاح حذف اسلایدها با شرط `WHERE` برای سازگاری با safeupdate |

---

## ۷. APIهای سرور Node

| مسیر | احراز هویت | توضیح |
|---|---|---|
| `GET /api/healthz` | عمومی | وضعیت سرور، پیکربندی S3 و فعال بودن چاپ |
| `POST /api/uploads` | توکن ادمین (`requireAdmin`) | آپلود تصویر JPG/PNG/WebP (حداکثر ۳MB) به S3 و ثبت در `media_assets` |
| `GET /api/media` | توکن ادمین | فهرست رسانه‌ها، مصرف در محصولات/بنر و خلاصه حجم |
| `POST /api/media/sync` | توکن ادمین | همگام‌سازی اشیای موجود در باکت (`site/`) با جدول `media_assets` |
| `DELETE /api/media/:id` | توکن ادمین | حذف فایل استفاده‌نشده از S3 و دیتابیس |
| `GET /api/push/key` | عمومی | دریافت کلید عمومی VAPID |
| `POST /api/push/subscribe` | عمومی (ثبت اشتراک) | ثبت اشتراک Push برای نقش `waiter` یا `barista` |
| `POST /api/push/unsubscribe` | عمومی | حذف اشتراک Push |
| `POST /api/push/send` | هدر `x-push-secret` | ارسال دستی Push با `PUSH_SEND_SECRET` |
| `GET /api/print/status` | توکن ادمین | وضعیت پیکربندی چاپ و Agentهای متصل |
| `POST /api/print` | توکن ادمین | ارسال فیش رستری به Agent ایستگاه مشخص |
| `WS /api/print/agent` | `Authorization: Bearer <PRINT_AGENT_TOKEN>` | اتصال خروجی Print Agent با پارامتر `station` |

> علاوه بر APIهای بالا، سرور با اتصال مستقیم به دیتابیس روی کانال `vadoodian_push` گوش می‌دهد (`LISTEN`) و رویدادهای فراخوان مهمان، سفارش جدید و آماده‌شدن سفارش را به دستگاه‌های Push ارسال می‌کند.

---

## ۸. ارجاع به اسناد تخصصی

برای مطالعه جزئیات عمیق‌تر نرم‌افزار و دیتابیس، به فایل‌های موجود در پوشه `docs/` مراجعه کنید:

- **[معماری نرم‌افزار و جریان کلاینت (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md):**
  تحلیل ارتباطات فرانت‌اند با Supabase و سرور Node، سیستم روتر، مدیریت استیت، نقش‌ها (مشتری، ویتر، باریستا، ادمین) و تفکیک لایه‌ها.
- **[معماری و اسکیمای پایگاه داده (`docs/database-schema.md`)](./docs/database-schema.md):**
  طراحی کامل جداول، کلیدها، انواع اینام‌ها، تریگرهای اعتبارسنجی وضعیت، سیاست‌های امنیتی RLS و لیست کامل توابع RPC.
- **[راهنمای استقرار در هم‌روش (`docs/DEPLOY-HAMRAVESH.md`)](./docs/DEPLOY-HAMRAVESH.md):**
  دستورالعمل‌های استقرار یک‌کانتینری روی هم‌روش، پیکربندی S3، Web Push، چاپ و چک‌لیست انتشار.
- **[راهنمای چاپ فیش حرارتی (`docs/PRINTING.md`)](./docs/PRINTING.md):**
  معماری Print Agent، تنظیم `PRINT_AGENT_TOKEN` و اتصال پرینتر POS-80 به پنل ادمین.
- **[مهاجرت از Cloudflare (`docs/MIGRATE-FROM-CLOUDFLARE.md`)](./docs/MIGRATE-FROM-CLOUDFLARE.md):**
  راهنمای تغییر NS، CDN داخلی، SSL و چک‌لیست تست پس از قطع Cloudflare.
