# چاپ فیش حرارتی (Print Agent)

> وضعیت: پیاده‌سازی‌شده — دکمه‌های چاپ پنل ادمین واقعاً به پرینتر حرارتی وصل هستند.

## معماری

```
پنل ادمین (مرورگر)
   │  POST /api/print  (توکن Supabase ادمین)
   ▼
سرور Express (هم‌روش / محلی)
   │  WebSocket: /api/print/agent  (اتصال خروجی از سمت Agent)
   ▼
Print Agent (کامپیوتر متصل به پرینتر)
   │  ESC/POS خام (RAW) از طریق winspool
   ▼
PrinterPOS-80  (USB001)
```

- **رندر فیش در مرورگر:** فیش روی Canvas با فونت فارسی `Markazi Text` و چیدمان راست‌به‌چپ کشیده می‌شود، به تصویر ۱-بیتی ۵۷۶ نقطه‌ای (عرض ۸۰mm) تبدیل و به‌صورت Base64 به سرور ارسال می‌شود. به این ترتیب به کدپیج فارسی ESC/POS وابستگی نداریم.
- **Agent:** فقط یک اتصال WebSocket خروجی به `wss://<دامنه>/api/print/agent` نگه می‌دارد؛ نیازی به Port Forwarding یا IP ثابت نیست.
- **صف و پاسخ:** سرور پس از ارسال job منتظر ack از Agent می‌ماند (پیش‌فرض ۲۰ ثانیه) و نتیجه واقعی چاپ را به پنل برمی‌گرداند.
- **امنیت:** endpoint چاپ فقط با توکن ادمین فعال کار می‌کند؛ اتصال Agent با `PRINT_AGENT_TOKEN` (هدر `Authorization: Bearer ...`) احراز می‌شود.

## متغیرهای محیطی سرور

| متغیر | توضیح |
|---|---|
| `PRINT_AGENT_TOKEN` | کلید مشترک سرور و Agent (اجباری برای فعال شدن چاپ). یک رشته تصادفی طولانی بگذارید. |
| `PRINT_ACK_TIMEOUT_MS` | حداکثر انتظار برای پاسخ Agent (پیش‌فرض ۲۰۰۰۰) |

> بدون `PRINT_AGENT_TOKEN`، مسیر `/api/print` پاسخ `503` می‌دهد و Agentها رد می‌شوند. پاسخ `/api/healthz` نیز مقدار `print` را `true/false` برمی‌گرداند.

### متغیرهای محیطی Print Agent

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `PRINT_SERVER` | `http://127.0.0.1:8080` | آدرس سرور؛ Agent خودش آن را به `ws://` یا `wss://` تبدیل می‌کند. |
| `PRINT_AGENT_TOKEN` | — (اجباری) | همان مقدار `PRINT_AGENT_TOKEN` سرور. |
| `PRINT_STATION` | `main` | نام ایستگاه چاپ (حروف کوچک انگلیسی، عدد، `_` و `-`). |
| `PRINT_PRINTER` | `POS-80` | نام دقیق پرینتر در ویندوز. |
| `PRINT_CUT` | `partial` | نوع برش کاغذ: `partial`، `full` یا `none`. |
| `PRINT_DRY_RUN` | خاموش | با `1` خروجی به‌جای چاپگر در `print-agent/out/` ذخیره می‌شود. |
| `PRINT_RECONNECT_MS` | `3000` | فاصلهٔ تلاش مجدد اتصال WebSocket (میلی‌ثانیه). |

## امکانات پنل ادمین

| محل | دکمه | خروجی |
|---|---|---|
| `OrdersList` | آیکون چاپ کنار هر سفارش | فیش آشپزخانه (`mode=kitchen`) |
| `OrdersList` | «چاپ رسمی فاکتور» در مودال فاکتور | فاکتور فروش با قیمت‌ها و جمع کل (`mode=invoice`) |
| `OrderDetailView` | «چاپ فیش حرارتی» | فیش آشپزخانه |

## API

- `POST /api/print` (نیازمند توکن ادمین)
  ```json
  {
    "station": "main",
    "title": "فیش آشپزخانه #123",
    "raster": { "widthBytes": 72, "height": 900, "data": "<base64 1-bit bitmap>" }
  }
  ```
  پاسخ موفق: `{ "ok": true, "jobId": "...", "station": "main" }`
- `GET /api/print/status` (نیازمند توکن ادمین) — خروجی شامل `tokenConfigured` و لیست `agents` متصل (`station`، `name`، `connectedAt`، `remote`).
- `WS /api/print/agent?station=main` — هدر `Authorization: Bearer <PRINT_AGENT_TOKEN>`.

## راه‌اندازی کامل

### ۱. نصب درایور پرینتر روی ویندوز
دستگاه `PrinterPOS-80` (USB `VID_1FC9&PID_2016`، پورت `USB001`) در حال حاضر فقط با درایور جنریک شناخته شده و صف چاپ ندارد. درایور سازنده POS-80 (یا گزینه Windows Update) را نصب کنید و مطمئن شوید:

```powershell
Get-Printer | Where-Object Name -match 'POS|80'
```

نام واقعی پرینتر را در `PRINT_PRINTER` بگذارید (اگر `POS-80` نیست).

### ۲. تنظیم متغیر روی سرور (هم‌روش)
در پنل اپ `vadoodian` (namespace `tahavadoodian`) متغیر `PRINT_AGENT_TOKEN` را با یک مقدار تصادفی تنظیم و اپ را ری‌استارت/دیپلوی کنید. می‌توانید همان مقدار را با دستور زیر بسازید:

```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
```

### ۳. اجرای Agent روی کامپیوتر صندوق
طبق `print-agent/README.md`:

```powershell
cd print-agent
npm install
Copy-Item .env.example .env
# PRINT_AGENT_TOKEN، PRINT_SERVER=https://vadoodian.ir و PRINT_PRINTER را تنظیم کنید
npm start
```

### ۴. بررسی نهایی
از پنل ادمین یک فیش چاپ کنید؛ اگر Agent وصل نباشد پیام «چاپگر ایستگاه main متصل نیست» نمایش داده می‌شود.

## نکات عملیاتی

- **CDN:** مسیر `/api/print/agent` زیر `/api/*` است که در PageRules فعلی از کش/CDN عبور نمی‌کند؛ در صورت استفاده از CDN، علاوه بر Bypass برای `/api/*` باید پشتیبانی WebSocket Upgrade هم برای این مسیر فعال باشد (در اتصال مستقیم به Hamravesh نیازی به تنظیم اضافه نیست).
- **چند ایستگاه:** می‌توان چند Agent با `PRINT_STATION` متفاوت (مثلاً `kitchen` و `cashier`) اجرا کرد؛ فعلاً پنل ادمین همه را به `station=main` می‌فرستد. برای مسیردهی جداگانه، مقدار `station` در `src/shared/print/receipt.ts` یا فراخوانی‌ها را تغییر دهید.
- **کاغذ:** عرض رستر ۵۷۶ نقطه معادل پرینتر ۸۰mm در ۲۰۳dpi است؛ برای پرینتر ۵۸mm باید `PAPER_WIDTH_DOTS` را روی ۳۸۴ تنظیم و فونت‌ها را متناسب کوچک کرد.
- **داوری/تست:** با `PRINT_DRY_RUN=1` می‌توان بدون کاغذ خروجی ESC/POS را در `print-agent/out/` گرفت.
