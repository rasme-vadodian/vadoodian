# Print Agent — سرویس چاپ فیش حرارتی ودودیان

این سرویس روی کامپیوتری اجرا می‌شود که پرینتر حرارتی (مثل `PrinterPOS-80`) به آن وصل است.
سایت روی هم‌روش به USB این کامپیوتر دسترسی ندارد؛ بنابراین Agent یک اتصال **خروجی** به سایت برقرار می‌کند و دستورهای چاپ را دریافت و به‌صورت خام (ESC/POS) به پرینتر می‌فرستد.

## پیش‌نیازها

1. **درایور پرینتر POS-80** روی ویندوز نصب شود تا پرینتر در `Get-Printer` دیده شود (نام پیش‌فرض در تنظیمات: `POS-80`).
2. **Node.js 20+** روی همان کامپیوتر نصب باشد.

## نصب و اجرا (ویندوز)

```powershell
cd print-agent
npm install
Copy-Item .env.example .env
notepad .env   # PRINT_AGENT_TOKEN و PRINT_PRINTER را تنظیم کنید
npm start
```

خروجی موفق:

```text
[print-agent] در حال اتصال به wss://vadoodian.ir/api/print/agent?station=main
[print-agent] متصل شد (station=main)
```

## تست بدون کاغذ (dry-run)

با `PRINT_DRY_RUN=1` فایل باینری ESC/POS در `print-agent/out/` ذخیره می‌شود:

```powershell
$env:PRINT_DRY_RUN='1'; $env:PRINT_SERVER='http://127.0.0.1:8080'; npm start
```

## اجرای دائمی در ویندوز

می‌توانید Agent را با Task Scheduler (At startup) یا NSSM به‌عنوان سرویس ویندوز اجرا کنید تا بعد از ری‌استارت هم فعال بماند.

## عیب‌یابی

| مشکل | بررسی |
|---|---|
| `چاپگر ایستگاه main متصل نیست` | Agent در حال اجرا باشد و در سایت با همان `PRINT_AGENT_TOKEN` وصل شده باشد. |
| `OpenPrinter failed` | نام پرینتر در `PRINT_PRINTER` باید دقیقاً با خروجی `Get-Printer` یکی باشد. |
| `PRINT_AGENT_TOKEN missing` روی سرور | متغیر محیطی `PRINT_AGENT_TOKEN` روی هم‌روش تنظیم نشده است. |
| فیش چاپ نمی‌شود ولی Agent وصل است | با dry-run بررسی کنید فیش تولید شود؛ سپس درایور/کابل/کاغذ پرینتر را بررسی کنید. |
