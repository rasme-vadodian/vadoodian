# استقرار روی هم‌روش و معماری سرور Node

> وضعیت: **پیاده‌سازی‌شده و در حال بهره‌برداری** — سرور Node/Express به‌همراه فرانت‌اند روی هم‌روش (سازمان `tahavadoodian`) اجرا می‌شود.
> هدف این سند: توضیح معماری استقرار فعلی، متغیرهای محیطی، سرویس‌های جانبی (S3، Web Push، چاپ حرارتی) و چک‌لیست انتشار.

---

## ۱. خلاصه معماری استقرار

```
کاربر ──HTTPS──► CDN داخلی / DNS (vadoodian.ir)
                    │
                    ▼
              Node/Express (پورت 8080)  ──  اپ `vadoodian` روی هم‌روش
                    ├─ فایل‌های استاتیک dist (SPA fallback)
                    ├─ /api/healthz
                    ├─ POST /api/uploads        ──► آبجکت‌استورج S3 (هم‌روش)
                    ├─ GET/POST/DELETE /api/media/* ──► S3 + Supabase REST / DB
                    ├─ GET /api/push/key، POST /api/push/subscribe|unsubscribe|send
                    ├─ LISTEN vadoodian_push    ──► Web Push به ویتر/باریستا
                    └─ POST /api/print، WS /api/print/agent ──► Print Agent محلی
```

- **فرانت‌اند (React SPA):** در مرحله build ساخته و در `dist/` قرار می‌گیرد؛ مرورگر مستقیماً از طریق `@supabase/supabase-js` به Supabase (Postgres RPC، Auth، Realtime Broadcast) وصل می‌شود.
- **سرور Node (`server/index.mjs`):** فایل‌های استاتیک را سرو می‌کند و APIهای داخلی (آپلود/رسانه، Push، چاپ) را ارائه می‌دهد.
- **احراز هویت APIهای مدیریتی سرور:** توکن Supabase ادمین از هدر `Authorization: Bearer ...` دریافت، با `/auth/v1/user` اعتبارسنجی و سپس نقش ادمین فعال از طریق REST (`staff?...&role=eq.admin&is_active=eq.true`) بررسی می‌شود. در صورت خطای REST، اتصال مستقیم `pg` به‌عنوان fallback استفاده می‌شود.
- **تنظیمات Supabase سرور:** از `SUPABASE_URL`/`SUPABASE_ANON_KEY` یا در نبود آن‌ها از `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` موجود در `.env.production` خوانده می‌شود.

---

## ۲. مشخصات اپ در هم‌روش

| مورد | مقدار |
|---|---|
| حساب سازمانی هم‌روش | `tahavadoodian` |
| نام اپ | `vadoodian` |
| نوع | منبع گیت با `Dockerfile` موجود |
| پورت | `8080` |
| Health Check | `GET /api/healthz` → `{ ok: true, storage: <bool>, print: <bool> }` |
| دامنه | `vadoodian.ir` (و `www`) |
| مبدأ/CDN | Hamravesh cluster ingress: `95.128.194.225`؛ جزئیات DNS/CDN در `docs/MIGRATE-FROM-CLOUDFLARE.md` |

### Dockerfile

- **مرحله build:** `node:22-alpine`، نصب وابستگی‌ها با `npm ci` و اجرای `npm run build` برای تولید `dist/`.
- **مرحله runtime:** `node:22-alpine`، نصب `npm ci --omit=dev`، کپی `dist/`، `server/` و `.env.production` (فقط کلیدهای عمومی `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`) و اجرای `node server/index.mjs`.
- `HEALTHCHECK` هر ۳۰ ثانیه `/api/healthz` را بررسی می‌کند.

---

## ۳. متغیرهای محیطی سرور

### الزامی برای سرور و APIهای داخلی
```env
PORT=8080

# دسترسی دیتابیس (برای Push، LISTEN/NOTIFY و fallback APIها)
SUPABASE_DB_HOST=
SUPABASE_DB_PORT=5432
SUPABASE_DB_NAME=postgres
SUPABASE_DB_USER=
SUPABASE_DB_PASSWORD=

# یا از VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY (مثلاً در .env.production) استفاده می‌شود
SUPABASE_URL=
SUPABASE_ANON_KEY=
```

### آبجکت‌استورج S3-compatible (هم‌روش)
پس از ساخت باکت در کنسول هم‌روش و گرفتن کلید، این متغیرها را روی اپ تنظیم کنید. مقادیر نمونه برای سازمان `tahavadoodian`، استورج «تهران - آسیاتک» و باکت `vadoodian`:

```env
S3_ENDPOINT=https://tahavadoodian-wgveg.hs3.ir
S3_REGION=default
S3_BUCKET=vadoodian
S3_ACCESS_KEY=<access-key>
S3_SECRET_KEY=<secret-key>
S3_PUBLIC_BASE_URL=https://tahavadoodian-wgveg.hs3.ir/vadoodian
S3_FORCE_PATH_STYLE=true
```

> کلید ساخته‌شده برای سرور باید حداقل `Read + Write + List` روی همان باکت داشته باشد.
> باکت باید **دسترسی عمومی خواندن** داشته باشد (یا دامنه اختصاصی به آن وصل شود)، وگرنه آدرس برگشتی تصویر در منوی مشتری باز نمی‌شود. مسیر فایل‌ها تصادفی است: `site/YYYYMM/<32-hex>.(jpg|png|webp)`.

### اعلان_push (PWA)

1. کلیدها را یک‌بار بسازید: `node scripts/generate-vapid.mjs`
2. روی سرور تنظیم کنید:

```env
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:info@vadoodian.ir
PUSH_SEND_SECRET=
```

3. مایگریشن‌های `0008_push_subscriptions.sql` و `0009_push_events.sql` را اجرا کنید.
4. `sw.js` و `manifest.webmanifest` در `public/` هستند و در build داخل `dist` کپی می‌شوند.
5. تریگرهای دیتابیس روی `guest_requests`، `orders` و `delivery_calls` رویداد را با `pg_notify('vadoodian_push', ...)` می‌فرستند و سرور Node با `LISTEN` آن را دریافت و به دستگاه‌های ثبت‌شده Push می‌کند (برای فراخوان و تحویل به نقش `waiter` و برای سفارش جدید به نقش `barista`).

نکته‌ها:
- روی صفحهٔ باز، صدای سفارشی پخش می‌شود؛ Push فقط برای صفحهٔ بسته/قفل است.
- صدای اعلان سیستم (Push) قابل تغییر نیست؛ صدای سفارشی فقط داخل صفحه است.
- در iOS فقط بعد از **Add to Home Screen** و اجرا از آیکون نصب‌شده کار می‌کند.
- دکمهٔ زنگ در هدر ویتر/باریستا: فعال/قطع صدا + تست + فعال‌سازی Push (`PushToggle`).

### Print Agent (چاپگر حرارتی)

```env
PRINT_AGENT_TOKEN=
# PRINT_ACK_TIMEOUT_MS=20000
```

- بدون `PRINT_AGENT_TOKEN`، مسیر `/api/print` پاسخ `503` می‌دهد و اتصال Agentها رد می‌شود.
- سرور با WebSocket خروجی روی `/api/print/agent?station=main` منتظر اتصال Agent روی کامپیوتر متصل به پرینتر می‌ماند.
- راهنمای کامل: `docs/PRINTING.md` و `print-agent/README.md`.

---

## ۴. مایگریشن‌های دیتابیس (۰۰۰۱ تا ۰۰۲۴)

مایگریشن‌ها را به ترتیب با `node scripts/db.mjs run <file>` اجرا کنید:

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

سپس داده‌های اولیه و ادمین:
```bash
npm run seed
npm run admin:create -- admin@example.com "YourSecurePassword123" "مدیر اصلی" ADMIN
# یا برای کاربر موجود:
npm run admin:promote -- admin@example.com "مدیر اصلی" ADMIN
npm run admin:set-password -- admin@example.com "NewPassword123"
```

---

## ۵. چک‌لیست انتشار

- [ ] تنظیم `SUPABASE_DB_*` و `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` روی اپ (یا `.env.production` در ایمیج)
- [ ] ساخت باکت در حساب `tahavadoodian` و ثبت `S3_*`
- [ ] تنظیم `VAPID_*` و `PUSH_SEND_SECRET`
- [ ] تنظیم `PRINT_AGENT_TOKEN` و اجرای Print Agent روی کامپیوتر صندوق
- [ ] اجرای مایگریشن‌های ۰۰۰۱ تا ۰۰۲۴
- [ ] تست ورود ادمین (ایمیل/رمز) و ورود کد کاربری ویتر/باریستا
- [ ] تست آپلود تصویر از پنل ادمین و دیدن تصویر در منوی مشتری
- [ ] تست کتابخانه رسانه (همگام‌سازی باکت، جلوگیری از حذف تصویر در حال استفاده)
- [ ] تست زنگ فراخوان، صف باریستا و تحویل به ویتر
- [ ] تست Push با قفل‌کردن گوشی/بستن تب
- [ ] تست چاپ فیش آشپزخانه و فاکتور حرارتی
- [ ] بررسی `/api/healthz` (باید `ok`, `storage`, `print` وضعیت درست را برگردانند)
- [ ] لود شدن `/admin`, `/admin/site`, `/admin/media`, `/waiter`, `/t/:token` و `/menu`
- [ ] تست SPA fallback و کش (`/assets/*` بلند، `index.html` و `sw.js` بدون کش)
- [ ] تست WebSocket چاپ از پشت CDN/پروکسی (مسیر `/api/print/agent` باید Upgrade را عبور دهد)

---

## ۶. بکاپ و نگهداشت

- اسکریپت `npm run backup` خروجی کامل SQL و JSON از schema `public` در پوشه `backups/` می‌سازد.
- فعال‌کردن **PITR** روی Postgres مدیریت‌شده (در صورت انتقال نهایی به هم‌روش).
- یک `pg_dump` روزانه با cron/اپ زمان‌بندی‌شده و آپلود به **Object Storage** (S3-compatible) برای نسخه خارج از سرور.
- نگهداری ۷ نسخه روزانه + ۴ نسخه هفتگی.

---

## ۷. وضعیت فعلی و مسیر استقلال از Supabase

### وضعیت فعلی
- فرانت‌اند مستقیماً از `@supabase/supabase-js` برای Postgres RPC، Supabase Auth (ادمین) و Realtime Broadcast استفاده می‌کند.
- سرور Node برای احراز هویت ادمین و برخی APIها از Supabase Auth/REST استفاده می‌کند و در fallback به اتصال مستقیم `pg` (پارامترهای `SUPABASE_DB_*`) وصل می‌شود.
- آپلود تصویر، کتابخانه رسانه، Push و چاپ روی سرور Node پیاده‌سازی شده و فعال است.
- ورود پرسنل (ویتر/باریستا) بدون Supabase Auth و با کد کاربری انجام می‌شود.

### اگر در آینده نیاز به مهاجرت کامل داده از Supabase باشد
1. از دیتابیس فعلی بکاپ بگیرید؛ توجه کنید `pg_dump` از Transaction Pooler پشتیبانی نمی‌کند (از Session Pooler یا اتصال مستقیم استفاده کنید).
2. روی مقصد، افزونه `pgcrypto` را نصب و schema و داده را بازگردانی کنید.
3. وابستگی به `auth` (ستون `staff.auth_user_id` و FK به `auth.users`، `is_admin()` و پالیسی‌های `*_admin_all`) را حذف و احراز هویت ادمین را در سرور Node (مثلاً JWT + bcrypt) پیاده‌سازی کنید.
4. فرانت‌اند را از `@supabase/supabase-js` جدا کنید و Realtime Broadcast را با SSE مبتنی بر `LISTEN/NOTIFY` جایگزین کنید.
5. مایگریشن‌های سازگار در پوشه جدا (مثلاً `supabase/migrations/hamravesh/`) نگه داشته شوند تا نسخه فعلی دست‌نخورده بماند.

---

## ۸. ریسک‌ها و نکات

| ریسک | راه‌حل |
|---|---|
| خواب‌رفتن پروژهٔ رایگان Supabase | مهاجرت در بازهٔ آرام؛ بکاپ تازه |
| ناسازگاری `pg_dump` با Transaction Pooler | استفاده از Session Pooler |
| خطای FK به `auth.users` هنگام ریستور | پل موقت `auth` + شناسهٔ ادمین |
| از کار افتادن هش bcrypt رمز ادمین | تست ورود بعد از ریستور؛ در غیر این صورت `admin:set-password` |
| نشت یا خطای کلید S3 | چرخش کلید، دسترسی حداقلی Read/Write/List، `.env` خارج از گیت |
| قطع WebSocket چاپ توسط CDN | Bypass و پشتیبانی Upgrade برای `/api/*` |
| از دست رفتن Push بعد از ری‌استارت سرور | اتصال `LISTEN` با reconnect خودکار هر ۵ ثانیه برقرار می‌شود |
