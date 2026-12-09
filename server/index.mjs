import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { isStorageConfigured, putObject } from './s3.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const port = Number(process.env.PORT || 8080);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// ---------- سلامت سرویس ----------
app.get('/api/healthz', (_req, res) => {
  res.json({ ok: true, storage: isStorageConfigured() });
});

// ---------- آپلود تصویر ----------
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSignature)) {
    return { ext: 'png', contentType: 'image/png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', contentType: 'image/webp' };
  }
  return null;
}

app.post(
  '/api/uploads',
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (req, res) => {
    try {
      const declaredType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();

      if (!ALLOWED_UPLOAD_TYPES.has(declaredType)) {
        res.status(415).json({
          ok: false,
          message: 'فقط تصویر JPG، PNG یا WebP قابل آپلود است.',
        });
        return;
      }

      const body = Buffer.isBuffer(req.body) ? req.body : null;
      if (!body || body.length === 0) {
        res.status(400).json({ ok: false, message: 'فایلی ارسال نشده است.' });
        return;
      }

      if (body.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({
          ok: false,
          message: 'حجم تصویر باید حداکثر ۳ مگابایت باشد.',
        });
        return;
      }

      const detected = detectImageType(body);
      if (!detected) {
        res.status(415).json({
          ok: false,
          message: 'محتوای فایل تصویر معتبر نیست.',
        });
        return;
      }

      if (!isStorageConfigured()) {
        res.status(503).json({
          ok: false,
          message:
            'آبجکت‌استورج هنوز تنظیم نشده است. کلیدهای S3 را در محیط سرور قرار دهید.',
        });
        return;
      }

      // TODO: احراز هویت ادمین برای آپلود (فعلاً بدون توکن، طبق تصمیم فعلی).
      const month = new Date().toISOString().slice(0, 7).replace('-', '');
      const key = `site/${month}/${randomBytes(16).toString('hex')}.${detected.ext}`;
      const url = await putObject(body, key, detected.contentType.trim());

      res.status(201).json({ ok: true, url, key });
    } catch (error) {
      console.error('[uploads]', error);
      res.status(500).json({
        ok: false,
        message:
          error instanceof Error ? error.message : 'آپلود تصویر ناموفق بود.',
      });
    }
  }
);

// ---------- اعلان_push ----------
let pushModulePromise = null;
async function getWebPush() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    throw new Error('کلیدهای VAPID تنظیم نشده‌اند.');
  }
  if (!pushModulePromise) {
    pushModulePromise = import('web-push').then((module) => {
      const webpush = module.default ?? module;
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || 'mailto:info@vadoodian.ir',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
      );
      return webpush;
    });
  }
  return pushModulePromise;
}

let pool = null;
function getPool() {
  if (!pool) {
    const required = ['SUPABASE_DB_HOST', 'SUPABASE_DB_USER', 'SUPABASE_DB_PASSWORD'];
    const missing = required.filter((key) => !process.env[key]);
    if (missing.length) {
      throw new Error(`متغیرهای دیتابیس ناقص است: ${missing.join(', ')}`);
    }
    pool = new pg.Pool({
      host: process.env.SUPABASE_DB_HOST,
      port: Number(process.env.SUPABASE_DB_PORT || 5432),
      user: process.env.SUPABASE_DB_USER,
      password: process.env.SUPABASE_DB_PASSWORD,
      database: process.env.SUPABASE_DB_NAME || 'postgres',
      ssl: { rejectUnauthorized: false },
      max: 4,
    });
  }
  return pool;
}

app.get('/api/push/key', (_req, res) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY || '';
  if (!publicKey) {
    res.status(503).json({ ok: false, message: 'اعلان_push هنوز فعال نشده است.' });
    return;
  }
  res.json({ ok: true, publicKey });
});

app.use('/api/push', express.json({ limit: '64kb' }));

app.post('/api/push/subscribe', async (req, res) => {
  try {
    const { subscription, staffId, role } = req.body || {};
    if (!subscription?.endpoint) {
      res.status(400).json({ ok: false, message: 'اشتراک اعلان معتبر نیست.' });
      return;
    }
    const safeRole = role === 'barista' ? 'barista' : 'waiter';

    await getPool().query(
      `insert into public.push_subscriptions (endpoint, subscription, staff_id, role, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (endpoint) do update
         set subscription = excluded.subscription,
             staff_id = excluded.staff_id,
             role = excluded.role,
             updated_at = now()`,
      [
        subscription.endpoint,
        JSON.stringify(subscription),
        staffId || null,
        safeRole,
      ]
    );

    res.json({ ok: true });
  } catch (error) {
    console.error('[push subscribe]', error);
    res.status(500).json({
      ok: false,
      message: error instanceof Error ? error.message : 'ثبت اشتراک ناموفق بود.',
    });
  }
});

app.post('/api/push/unsubscribe', async (req, res) => {
  try {
    const endpoint = req.body?.endpoint;
    if (!endpoint) {
      res.status(400).json({ ok: false, message: 'شناسهٔ اشتراک لازم است.' });
      return;
    }
    await getPool().query(
      'delete from public.push_subscriptions where endpoint = $1',
      [endpoint]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('[push unsubscribe]', error);
    res.status(500).json({ ok: false, message: 'حذف اشتراک ناموفق بود.' });
  }
});

async function sendPushTo({ role, staffId, title, body, tag, url }) {
  const webpush = await getWebPush();
  const conditions = [];
  const values = [];

  if (role) {
    values.push(role);
    conditions.push(`role = $${values.length}`);
  }
  if (staffId) {
    values.push(staffId);
    conditions.push(`staff_id = $${values.length}`);
  }

  const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
  const { rows } = await getPool().query(
    `select endpoint, subscription from public.push_subscriptions ${where}`,
    values
  );

  const payload = JSON.stringify({
    title: title || 'کافه و موزه ودودیان',
    body: body || '',
    tag: tag || undefined,
    url: url || '/waiter',
  });

  let sent = 0;
  const stale = [];

  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, payload, {
          TTL: 60 * 60,
        });
        sent += 1;
      } catch (error) {
        const statusCode = error?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          stale.push(row.endpoint);
        } else {
          console.warn('[push send]', statusCode || error?.message);
        }
      }
    })
  );

  if (stale.length) {
    await getPool().query(
      'delete from public.push_subscriptions where endpoint = any($1::text[])',
      [stale]
    );
  }

  return { total: rows.length, sent, removed: stale.length };
}

app.post('/api/push/send', async (req, res) => {
  try {
    const secret = process.env.PUSH_SEND_SECRET || '';
    const provided =
      req.headers['x-push-secret'] || req.query.secret || '';
    if (!secret || provided !== secret) {
      res.status(401).json({ ok: false, message: 'دسترسی غیرمجاز.' });
      return;
    }

    const result = await sendPushTo(req.body || {});
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('[push send]', error);
    res.status(500).json({
      ok: false,
      message: error instanceof Error ? error.message : 'ارسال اعلان ناموفق بود.',
    });
  }
});

// ---------- شنیدن رویدادهای دیتابیس (pg_notify) ----------
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const toPersianDigits = (value) =>
  String(value ?? '').replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)]);

async function handlePushEvent(event) {
  if (!event || typeof event !== 'object') return;

  const tableLabel = event.tableNumber
    ? `میز ${toPersianDigits(event.tableNumber)}`
    : 'یک میز';

  if (event.kind === 'call') {
    const reason =
      event.requestType === 'bill_request'
        ? 'درخواست صورتحساب دارد'
        : event.requestType === 'service_refill'
        ? 'درخواست سرویس دارد'
        : 'مهماندار را فرا خوانده است';
    await sendPushTo({
      role: 'waiter',
      title: 'فراخوان مهماندار',
      body: `${tableLabel} ${reason}.`,
      tag: `call-${event.tableNumber || 'table'}`,
      url: '/waiter',
    });
    return;
  }

  if (event.kind === 'new_order') {
    const items = event.items ? `${toPersianDigits(event.items)} قلم` : 'سفارش جدید';
    await sendPushTo({
      role: 'barista',
      title: 'سفارش جدید در صف باریستا',
      body: `${tableLabel} — ${items}`,
      tag: `order-${event.tableNumber || 'table'}`,
      url: '/waiter',
    });
    return;
  }

  if (event.kind === 'delivery') {
    await sendPushTo({
      role: 'waiter',
      staffId: event.waiterId || undefined,
      title: 'سفارش آمادهٔ تحویل',
      body: `${tableLabel} آماده است؛ برای تحویل مراجعه کنید.`,
      tag: `delivery-${event.tableNumber || 'table'}`,
      url: '/waiter',
    });
  }
}

let listenerClient = null;
let listenerRetry = null;
let shuttingDown = false;

async function startPushListener() {
  if (shuttingDown) return;
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    console.log('push listener skipped: VAPID keys missing');
    return;
  }
  if (!process.env.SUPABASE_DB_HOST) {
    console.log('push listener skipped: database env missing');
    return;
  }

  const client = new pg.Client({
    host: process.env.SUPABASE_DB_HOST,
    port: Number(process.env.SUPABASE_DB_PORT || 5432),
    user: process.env.SUPABASE_DB_USER,
    password: process.env.SUPABASE_DB_PASSWORD,
    database: process.env.SUPABASE_DB_NAME || 'postgres',
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
  });

  client.on('notification', (message) => {
    if (!message.payload) return;
    try {
      const event = JSON.parse(message.payload);
      void handlePushEvent(event).catch((error) =>
        console.warn('[push event]', error?.message || error)
      );
    } catch (error) {
      console.warn('[push event payload]', error);
    }
  });

  client.on('error', (error) => {
    console.warn('[push listener]', error?.message || error);
    if (listenerClient === client) listenerClient = null;
    void client.end().catch(() => undefined);
    scheduleListenerReconnect();
  });

  try {
    await client.connect();
    await client.query('LISTEN vadoodian_push');
    listenerClient = client;
    console.log('push listener connected');
  } catch (error) {
    console.warn('[push listener connect]', error?.message || error);
    void client.end().catch(() => undefined);
    scheduleListenerReconnect();
  }
}

function scheduleListenerReconnect() {
  if (shuttingDown || listenerRetry) return;
  listenerRetry = setTimeout(() => {
    listenerRetry = null;
    void startPushListener();
  }, 5000);
}

// ---------- سرو فایل‌های استاتیک ----------
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    immutable: true,
    maxAge: '30d',
    fallthrough: true,
  })
);

app.get('/sw.js', async (_req, res, next) => {
  try {
    const content = await readFile(path.join(distDir, 'sw.js'));
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(content);
  } catch {
    next();
  }
});

app.get('/manifest.webmanifest', async (_req, res, next) => {
  try {
    const content = await readFile(path.join(distDir, 'manifest.webmanifest'));
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(content);
  } catch {
    next();
  }
});

app.use(
  express.static(distDir, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

// SPA fallback برای مسیرهایی مثل /admin و /t/:token
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    next();
    return;
  }
  res.sendFile(path.join(distDir, 'index.html'), (error) => {
    if (error) next(error);
  });
});

// خطاهای بدنهٔ درخواست (مثلاً فایل بزرگ‌تر از حد مجاز)
app.use((error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error?.type === 'entity.too.large') {
    res.status(413).json({
      ok: false,
      message: 'حجم تصویر باید حداکثر ۳ مگابایت باشد.',
    });
    return;
  }
  console.error('[request]', error);
  res.status(400).json({ ok: false, message: 'درخواست نامعتبر است.' });
});

app.use((req, res) => {
  res.status(404).json({ ok: false, message: 'مسیر یافت نشد.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`vadoodian server listening on :${port}`);
  console.log(`storage configured: ${isStorageConfigured() ? 'yes' : 'no'}`);
  void startPushListener();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shuttingDown = true;
    if (listenerRetry) clearTimeout(listenerRetry);
    server.close(() => {
      void listenerClient?.end().catch(() => undefined);
      void pool?.end();
      process.exit(0);
    });
  });
}
