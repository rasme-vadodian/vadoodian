# مهاجرت از Cloudflare و قطع کامل دسترسی آن

> وضعیت: **در حال اجرا** — تغییر NS در رجیسترار ثبت شد و در صف رجیستری است.
> هدف: دامنهٔ `vadoodian.ir` دیگر از Cloudflare عبور نکند و روی CDN داخلی Iran Server (F95/GreenPlus) با مبدأ Hamravesh سرو شود.
> تاریخ بررسی/اجرا: ۲۰۲۶-۱۲-۱۴ — آخرین بازبینی مستندات: ۲۰۲۶-۱۲-۲۶

---

## ۰. خلاصهٔ اجرا (چه چیزی انجام شد)

| مورد | مقدار نهایی |
|---|---|
| رجیسترار | Iran Server (دامنه فعال؛ ایمیل مالک `tvadoodian@gmail.com`) |
| سرویس CDN | `شبکه توزیع محتوا پایه` — ID `443919` — ۷۰GB/ماه |
| پنل CDN | `iranserver.f95.com` (پنل قدیمی GreenPlus) |
| NS جدید | `ns1.f95.com`، `ns2.f95.com` |
| NS قدیم (Rollback) | `marlowe.ns.cloudflare.com`، `robert.ns.cloudflare.com` |
| مبدأ (Origin) | Hamravesh cluster ingress: `95.128.194.225` (CNAME: `vadoodian.darkube.ir` → `c11.hamravesh.onhamravesh.ir`) |
| اپ Hamravesh | `vadoodian` (namespace `tahavadoodian`، پورت `8080`، readiness `/api/healthz`) |
| `external_hosts` اپ | `vadoodian.ir` |
| رکوردهای DNS در F95 | `A @ 95.128.194.225` و `A www 95.128.194.225`، پروکسی روشن (TTL auto) |
| HTTPS | نوع `ssl` (صدور گواهی در انتظار اتصال NS)، upstream = `http`، ریدایرکت HTTP→HTTPS روشن |
| PageRules | `www.* → 301 https://vadoodian.ir/$1`، bypass کش برای `/api/*`، `/sw.js`، `/` |
| Caching | فعلاً غیرفعال/قفل تا اتصال NS؛ بعد از اتصال باید «تبعیت از Cache-Control مبدأ» روشن شود |

> مبدأ هم روی HTTP و هم HTTPS تست شد: `GET http(s)://95.128.194.225/api/healthz` با `Host: vadoodian.ir` → ۲۰۰. گواهی Let's Encrypt مبدأ برای `vadoodian.ir` معتبر است (تا ۲۰۲۷-۰۳-۰۵).

---

## ۱. وضعیت فعلی (اندازه‌گیری‌شده)

| مورد | مقدار |
|---|---|
| Nameserver فعلی | `marlowe.ns.cloudflare.com`، `robert.ns.cloudflare.com` |
| A رکورد apex | `104.21.90.220`، `172.67.205.141` (IP پروکسی Cloudflare) |
| AAAA رکورد apex | `2606:4700:3030::6815:5adc`، `2606:4700:3031::ac43:cd8d` |
| www | همان IPهای Cloudflare |
| MX | ندارد |
| TXT / SPF / DKIM / DMARC | ندارد |
| DS / DNSSEC | ندارد |
| CAA | ندارد |
| HSTS | ندارد |
| هدر پاسخ | `Server: cloudflare`، `CF-RAY: ...-FRA`، `cf-cache-status: DYNAMIC` |
| سلامت API | `GET /api/healthz` → `{"ok":true,"storage":true}` |
| حساب Cloudflare قابل ورود | `Maryameivazy031@gmail.com` — **۰ Zone** |
| Registrar | **Iran Server** — دامنه `vadoodian.ir` فعال؛ شناسه دامنه `772552` |
| CDN داخلی | Iran Server CDN (F95) — سرویس `443919` فعال |

### نتیجه‌گیری

- دامنه روی Cloudflare است، اما **Zone آن در حساب دیگری** (نه حساب GitHub فعلی) قرار دارد.
- برای قطع Cloudflare **نیازی به آن حساب نیست**؛ تغییر Nameserver در پنل Registrar کافی است.
- چون MX/TXT/DS نداریم، مهاجرت ایمیل و DNSSEC نداریم.
- چون HSTS نداریم، پنجرهٔ کوتاه صدور SSL باعث قفل‌شدن مرورگر کاربران نمی‌شود.
- مسیرهای مدیریتی سرور (`POST /api/uploads`، `/api/media*`، `/api/print*`، `/api/push/send`) اکنون با توکن ادمین محافظت می‌شوند؛ `/api/push/key`، `POST /api/push/subscribe` و `POST /api/push/unsubscribe` عمومی هستند و `/api/healthz` فقط وضعیت سلامت را برمی‌گرداند.

---

## ۲. پیش‌نیازها

1. **دسترسی به پنل Registrar دامنهٔ `.ir`** (مهم‌ترین مورد)
   - همان جایی که دامنه خریداری/تمدید شده است.
   - بدون این دسترسی، تغییر NS و در نتیجه قطع کامل Cloudflare ممکن نیست.
2. **دسترسی به پنل Hamravesh** (سازمان `tahavadoodian`)
   - برای دیدن آدرس/پورت اپ و افزودن دامنهٔ اختصاصی.
3. **دسترسی به پنل Iran Server** (اگر مسیر CDN/WAF انتخاب شود)
   - برای ساخت سرویس، گرفتن Target و گواهی SSL.
4. **تأیید مالکیت دامنه/ایمیل ثبت‌شده** برای بازیابی در صورت نیاز.

> رمز و کد دومرحله‌ای را در چت نفرست. ورود را در همان تب مرورگر انجام بده.

---

## ۳. انتخاب مسیر

### مسیر A — مستقیم به Hamravesh (ساده‌ترین)

```text
کاربر → DNS جدید → Hamravesh (Node/Express) → Postgres/S3
```

- مزیت: کمترین قطعه، قطع سریع Cloudflare، SSL خودکار Hamravesh.
- عیب: WAF/کش لبهٔ اختصاصی نداری (Hamravesh لایهٔ خودش را دارد).

### مسیر B — Iran Server CDN/WAF

```text
کاربر → Iran Server CDN/WAF → Hamravesh (Node/Express)
```

- مزیت: کش، WAF، ایران‌اکسس، پنهان‌کردن مبدأ.
- عیب: پیکربندی بیشتر؛ برای WAF/ایران‌اکسس حداقل پلن «پیشرفته».

### مسیر C — فقط قطع Cloudflare

- DNS جدید (Registrar یا Iran Server) بدون CDN؛ رکوردها مستقیم به Hamravesh.
- مناسب زمانی که هدف فقط حذف Cloudflare است.

**پیشنهاد:** اول مسیر A یا C را انجام بده تا Cloudflare قطع شود؛ بعداً در صورت نیاز مسیر B را جلوی همان مبدأ اضافه کن.

---

## ۴. مراحل اجرا

### ۴.۱ آماده‌سازی (بدون تغییر)

- [ ] ورود به Registrar و اطمینان از امکان ویرایش Nameserver
- [ ] ورود به Hamravesh و برداشتن آدرس عمومی اپ (Host/Port)
- [ ] ثبت NSهای فعلی برای Rollback:
  - `marlowe.ns.cloudflare.com`
  - `robert.ns.cloudflare.com`
- [ ] پایین‌آوردن TTL رکوردهای A/AAAA (اگر در دسترس بود) به ۳۰۰ ثانیه
- [ ] اطلاع‌دادن به کاربران دربارهٔ پنجرهٔ کوتاه تغییر DNS (اختیاری)

### ۴.۲ ساخت Zone جدید

- [ ] در Registrar (یا Iran Server) یک Zone برای `vadoodian.ir` بساز
- [ ] NSهای جدید را یادداشت کن
- [ ] اگر Registrar امکان تست Zone قبل از تغییر NS را می‌دهد، استفاده کن

### ۴.۳ پیش‌ساخت رکوردها

بسته به مسیر:

**مسیر A/C (Hamravesh):**

- [ ] `A` یا `ALIAS` برای `@` → IP/Target اپ Hamravesh
- [ ] `CNAME` برای `www` → `@` یا Target Hamravesh
- [ ] اگر Hamravesh فقط CNAME می‌دهد و DNS جدید CNAME در apex را پشتیبانی نمی‌کند، از ALIAS/ANAME یا A رکوردهای Hamravesh استفاده کن

**مسیر B (Iran Server CDN) — انجام‌شده:**

- [x] `@` و `www` → Origin = `95.128.194.225` (A، پروکسی روشن)
- [x] Origin در CDN = mبدأ Hamravesh (همان IP ingress)
- [x] Host header به‌صورت خودکار `vadoodian.ir` حفظ می‌شود (تأییدشده روی مبدأ؛ `www` با PageRule به apex ریدایرکت می‌شود)
- [x] HTTPS: نوع `ssl` روی لبه؛ انتشار گواهی پس از اتصال NS
- [x] upstream = `http` (مبدأ روی ۸۰ جواب می‌دهد) و ریدایرکت HTTP→HTTPS
- [x] PageRules: ریدایرکت `www` و bypass کش برای `/api/*`، `/sw.js`، `/`
- [ ] (در صورت استفاده از CDN روی مسیر چاپ) فعال بودن WebSocket Upgrade برای `/api/print/agent`

> MX/TXT/DS لازم نیست؛ در DNS فعلی وجود ندارند. اگر بعداً ایمیل راه انداختی، جداگانه اضافه کن.

### ۴.۴ تغییر Nameserver (لحظهٔ قطع Cloudflare)

- [ ] NSهای Registrar را از دو NS کلادفلر به NSهای جدید تغییر بده
- [ ] تأیید تغییر در پنل Registrar
- [ ] منتظر انتشار بمان (معمولاً چند دقیقه تا چند ساعت؛ حداکثر ۲۴–۴۸ ساعت)

> از این لحظه، Zone کلادفلر دیگر معتبر نیست و حساب ناشناس Cloudflare نمی‌تواند دامنه را کنترل کند.

### ۴.۵ صدور SSL و تست

- [ ] گواهی `vadoodian.ir` و `www` صادر شد
- [ ] ریدایرکت HTTP → HTTPS
- [ ] `www` → apex یا برعکس، طبق تصمیم
- [ ] تست‌ها (بخش ۶)

### ۴.۶ پاک‌سازی

- [ ] اگر به حساب Cloudflare دسترسی پیدا کردی، Zone را حذف کن (اختیاری؛ پس از تغییر NS بی‌اثر است)
- [ ] توکن/کلید Cloudflare در مخزن یا CI را بچرخان (در پروژه فعلی چیزی پیدا نشد)
- [ ] دسترسی توسعه‌دهندهٔ قبلی به Registrar را بررسی/حذف کن
- [ ] ۲FA و قفل انتقال دامنه را فعال کن

---

## ۵. Rollback

اگر بعد از تغییر NS مشکل جدی پیش آمد:

1. در Registrar، NSها را به مقادیر قبلی برگردان:
   - `marlowe.ns.cloudflare.com`
   - `robert.ns.cloudflare.com`
2. منتظر انتشار بمان.
3. تا زمانی که Zone در حساب ناشناس حذف نشده باشد، سایت از مسیر قبلی برمی‌گردد.

> قبل از تغییر، از NSهای فعلی و رکوردهای عمومی اسکرین‌شات/خروجی بگیر.

---

## ۶. چک‌لیست تست بعد از مهاجرت

- [ ] `Resolve-DnsName vadoodian.ir -Type NS` → NSهای جدید
- [ ] `curl -I https://vadoodian.ir` → بدون `Server: cloudflare` و بدون `CF-RAY`
- [ ] `curl https://vadoodian.ir/api/healthz` → `{"ok":true,...}`
- [ ] باز شدن `/`، `/menu`، `/admin`، `/waiter`، `/barista`، `/t/:token`
- [ ] ورود مدیر با ایمیل و رمز (Supabase Auth) و ورود پرسنل (ویتر/باریستا) فقط با کد کاربری
- [ ] Realtime فراخوان/سفارش (کانال‌های `vadoodian:board` و `vadoodian:orders`)
- [ ] `GET /api/push/key` و ثبت Push
- [ ] آپلود تصویر در پنل ادمین (`POST /api/uploads` با توکن ادمین، در صورت فعال بودن S3) و کتابخانهٔ رسانه
- [ ] لود تصاویر از `hs3.ir`
- [ ] چاپ آزمایشی از پنل ادمین و بررسی `GET /api/print/status` (در صورت فعال بودن Print Agent)
- [ ] گواهی SSL و زنجیرهٔ کامل
- [ ] هدرهای کش: `/assets/*` بلند، `index.html`/`sw.js` بدون کش
- [ ] تست از داخل و خارج ایران

---

## ۷. سخت‌سازی بعد از قطع Cloudflare

- [x] افزودن احراز هویت ادمین به `POST /api/uploads` و مسیرهای `/api/media*`، `/api/print*` و `/api/push/send` (پیاده‌سازی‌شده با `requireAdmin`)
- [ ] Rate limit روی مسیرهای حساس (`/api/uploads`، `/api/push/send`، `/api/push/subscribe`، `/api/print`)
- [ ] تنظیم WAF/ایران‌اکسس در صورت استفاده از Iran Server
- [ ] بررسی `trust proxy` و هدر IP واقعی کلاینت
- [ ] پایش uptime و هشدار

---

## ۸. چیزی که این مهاجرت حل نمی‌کند

فرانت‌اند هنوز مستقیماً به Supabase خارج وصل می‌شود:

```env
VITE_SUPABASE_URL=https://<project>.supabase.co
```

و Realtime از `src/shared/api/realtime.ts` / `src/shared/realtime/board.ts` با `supabase.channel(...)` انجام می‌شود. بنابراین:

- قطع اینترنت بین‌الملل همچنان لاگین/داده/Realtime/Push را تحت تأثیر قرار می‌دهد.
- برای استقلال کامل، طبق `docs/DEPLOY-HAMRAVESH.md` باید Supabase به Postgres هم‌روش منتقل و `@supabase/supabase-js` از فرانت حذف شود.

---

## ۹. دستورهای بررسی سریع

```powershell
# NS فعلی
Resolve-DnsName vadoodian.ir -Type NS

# رکوردهای عمومی
Resolve-DnsName vadoodian.ir -Type A
Resolve-DnsName vadoodian.ir -Type AAAA
Resolve-DnsName vadoodian.ir -Type MX
Resolve-DnsName vadoodian.ir -Type TXT
Resolve-DnsName vadoodian.ir -Type DS

# هدرها
curl.exe -sS -I https://vadoodian.ir/
curl.exe -sS https://vadoodian.ir/api/healthz

# تست DNS جدید قبل از تغییر NS (نمونه)
Resolve-DnsName vadoodian.ir -Server <NEW_NS_HOST>
```
