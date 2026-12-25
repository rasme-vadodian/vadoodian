import 'dotenv/config';
import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { WebSocket, WebSocketServer } from 'ws';
import {
  deleteObject,
  isStorageConfigured,
  listObjects,
  publicUrlForKey,
  putObject,
} from './s3.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
// متغیرهای عمومی فرانت (VITE_SUPABASE_*) در .env.production نگهداری می‌شوند؛
// اگر SUPABASE_URL/ANON_KEY در محیط سرور نبود، از همان‌ها استفاده می‌کنیم.
if (!process.env.SUPABASE_URL && !process.env.SUPABASE_ANON_KEY) {
  dotenv.config({ path: path.join(projectRoot, '.env.production'), quiet: true });
}
const distDir = path.join(projectRoot, 'dist');
const port = Number(process.env.PORT || 8080);
const PRINT_AGENT_TOKEN = String(process.env.PRINT_AGENT_TOKEN || '').trim();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// ---------- سلامت سرویس ----------
app.get('/api/healthz', (_req, res) => {
  res.json({ ok: true, storage: isStorageConfigured(), print: Boolean(PRINT_AGENT_TOKEN) });
});

// ---------- احراز هویت ادمین برای APIهای داخلی ----------
const SUPABASE_AUTH_URL = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ''
).trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

/**
 * توکن Supabase را اعتبارسنجی می‌کند و مطمئن می‌شود کاربر یک ادمین فعال است.
 * خروجی: { ok, status, message } یا { ok: true, staffId, userId }
 */
async function verifyAdminRequest(req) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    return {
      ok: false,
      status: 401,
      message: 'برای این عملیات باید با حساب مدیر وارد شوید.',
    };
  }

  if (!SUPABASE_AUTH_URL || !SUPABASE_ANON_KEY) {
    return {
      ok: false,
      status: 503,
      message:
        'تنظیمات احراز هویت سرور کامل نیست. SUPABASE_URL و SUPABASE_ANON_KEY را روی سرور تنظیم کنید.',
    };
  }

  const token = match[1].trim();
  const authResponse = await fetch(`${SUPABASE_AUTH_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!authResponse.ok) {
    return {
      ok: false,
      status: 401,
      message: 'نشست مدیریت معتبر نیست یا منقضی شده است.',
    };
  }

  const user = await authResponse.json().catch(() => null);
  if (!user?.id) {
    return { ok: false, status: 401, message: 'نشست مدیریت معتبر نیست.' };
  }

  const { rows } = await getPool().query(
    `select id
       from public.staff
      where auth_user_id = $1
        and role = 'admin'
        and is_active = true
      limit 1`,
    [user.id]
  );

  if (!rows.length) {
    return {
      ok: false,
      status: 403,
      message: 'این حساب دسترسی مدیر فعال ندارد.',
    };
  }

  return { ok: true, staffId: rows[0].id, userId: user.id };
}

async function requireAdmin(req, res, next) {
  try {
    const result = await verifyAdminRequest(req);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    req.admin = result;
    next();
  } catch (error) {
    console.error('[admin auth]', error);
    res.status(500).json({
      ok: false,
      message: 'بررسی دسترسی مدیر ناموفق بود.',
    });
  }
}

// ---------- چاپگر حرارتی (Print Agent) ----------
const PRINT_ACK_TIMEOUT_MS = Math.max(
  3000,
  Number(process.env.PRINT_ACK_TIMEOUT_MS || 20000) || 20000
);
/** agentهای متصل به تفکیک ایستگاه (پیش‌فرض: main) */
const printAgents = new Map();
/** درخواست‌های در انتظار پاسخ agent: jobId -> { resolve, timer } */
const pendingPrintJobs = new Map();
let printJobSeq = 0;

function normalizePrintStation(value) {
  const station = String(value || 'main').trim().toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(station) ? station : null;
}

function safeStringEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (!left.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function waitForPrintAck(jobId) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingPrintJobs.delete(jobId);
      resolve({ ok: false, message: 'چاپگر به درخواست چاپ پاسخ نداد (Timeout).' });
    }, PRINT_ACK_TIMEOUT_MS);
    pendingPrintJobs.set(jobId, { timer, resolve });
  });
}

app.use('/api/print', express.json({ limit: '3mb' }));

app.get('/api/print/status', requireAdmin, (_req, res) => {
  const agents = [...printAgents.values()].map((agent) => ({
    station: agent.station,
    name: agent.name,
    connectedAt: agent.connectedAt,
    remote: agent.remote,
  }));
  res.json({
    ok: true,
    tokenConfigured: Boolean(PRINT_AGENT_TOKEN),
    agents,
  });
});

app.post('/api/print', requireAdmin, async (req, res) => {
  if (!PRINT_AGENT_TOKEN) {
    res.status(503).json({
      ok: false,
      message: 'سرویس چاپ روی سرور فعال نیست. متغیر PRINT_AGENT_TOKEN را تنظیم کنید.',
    });
    return;
  }

  const station = normalizePrintStation(req.body?.station);
  if (!station) {
    res.status(400).json({ ok: false, message: 'ایستگاه چاپ نامعتبر است.' });
    return;
  }

  const raster = req.body?.raster;
  const widthBytes = Number(raster?.widthBytes);
  const height = Number(raster?.height);
  const data = typeof raster?.data === 'string' ? raster.data : '';
  if (
    !Number.isInteger(widthBytes) ||
    widthBytes < 8 ||
    widthBytes > 128 ||
    !Number.isInteger(height) ||
    height < 1 ||
    height > 4000
  ) {
    res.status(400).json({ ok: false, message: 'ابعاد تصویر فیش نامعتبر است.' });
    return;
  }

  let bitmap;
  try {
    bitmap = Buffer.from(data, 'base64');
  } catch {
    bitmap = Buffer.alloc(0);
  }
  if (!bitmap.length || bitmap.length !== widthBytes * height) {
    res.status(400).json({ ok: false, message: 'داده تصویر فیش نامعتبر است.' });
    return;
  }

  const agent = printAgents.get(station);
  if (!agent || agent.socket.readyState !== WebSocket.OPEN) {
    res.status(503).json({
      ok: false,
      message: `چاپگر ایستگاه «${station}» متصل نیست. سرویس Print Agent را روی دستگاه متصل به پرینتر اجرا کنید.`,
    });
    return;
  }

  const jobId = `print-${Date.now().toString(36)}-${++printJobSeq}`;
  const title = String(req.body?.title || 'رسید ودودیان').slice(0, 120);
  const ackPromise = waitForPrintAck(jobId);

  try {
    agent.socket.send(
      JSON.stringify({
        type: 'print',
        job: {
          id: jobId,
          title,
          station,
          raster: {
            widthBytes,
            height,
            data: bitmap.toString('base64'),
          },
        },
      }),
      (error) => {
        if (!error) return;
        const pending = pendingPrintJobs.get(jobId);
        if (!pending) return;
        clearTimeout(pending.timer);
        pendingPrintJobs.delete(jobId);
        pending.resolve({ ok: false, message: 'ارسال فیش به چاپگر ناموفق بود.' });
      }
    );
  } catch {
    const pending = pendingPrintJobs.get(jobId);
    if (pending) {
      clearTimeout(pending.timer);
      pendingPrintJobs.delete(jobId);
    }
    res.status(502).json({ ok: false, message: 'ارسال فیش به چاپگر ناموفق بود.' });
    return;
  }

  const result = await ackPromise;
  if (!result.ok) {
    res.status(502).json({
      ok: false,
      message: result.message || 'چاپ فیش با خطا مواجه شد.',
    });
    return;
  }

  res.json({ ok: true, jobId, station });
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
  requireAdmin,
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (req, res) => {
    let uploadedKey = null;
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

      let originalName = '';
      const rawName = req.headers['x-file-name'];
      if (typeof rawName === 'string' && rawName.trim()) {
        try {
          originalName = decodeURIComponent(rawName);
        } catch {
          originalName = rawName;
        }
      }
      originalName = originalName.trim().slice(0, 200);

      const month = new Date().toISOString().slice(0, 7).replace('-', '');
      const key = `site/${month}/${randomBytes(16).toString('hex')}.${detected.ext}`;
      const contentType = detected.contentType;
      const url = await putObject(body, key, contentType);
      uploadedKey = key;

      const digest = createHash('sha256').update(body).digest('hex');
      const { rows } = await getPool().query(
        `insert into public.media_assets
           (object_key, public_url, size_bytes, mime_type, original_name, sha256, uploaded_by)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id, created_at`,
        [
          key,
          url,
          body.length,
          contentType,
          originalName || null,
          digest,
          req.admin?.staffId || null,
        ]
      );

      res.status(201).json({
        ok: true,
        url,
        key,
        asset: {
          id: rows[0].id,
          createdAt: rows[0].created_at,
          sizeBytes: body.length,
        },
      });
    } catch (error) {
      if (uploadedKey) {
        await deleteObject(uploadedKey).catch((cleanupError) =>
          console.warn('[uploads cleanup]', cleanupError?.message || cleanupError)
        );
      }
      console.error('[uploads]', error);
      res.status(500).json({
        ok: false,
        message:
          error instanceof Error ? error.message : 'آپلود تصویر ناموفق بود.',
      });
    }
  }
);

// ---------- کتابخانهٔ رسانه ----------
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapMediaRow(row) {
  return {
    id: row.id,
    key: row.object_key,
    url: row.public_url,
    sizeBytes: Number(row.size_bytes) || 0,
    mimeType: row.mime_type,
    originalName: row.original_name || '',
    createdAt: row.created_at,
    products: Array.isArray(row.products) ? row.products : [],
    usedInHero: Boolean(row.used_in_hero),
  };
}

app.get('/api/media', requireAdmin, async (_req, res) => {
  try {
    const { rows } = await getPool().query(`
      select
        m.id,
        m.object_key,
        m.public_url,
        m.size_bytes,
        m.mime_type,
        m.original_name,
        m.created_at,
        coalesce(
          (select array_agg(mi.name order by mi.name)
             from public.menu_items mi
            where mi.image_url = m.public_url),
          '{}'
        ) as products,
        exists(
          select 1 from public.site_settings ss
           where ss.hero_image_url = m.public_url
        ) or exists(
          select 1 from public.hero_slides hs
           where hs.image_url = m.public_url
        ) as used_in_hero
      from public.media_assets m
      order by m.created_at desc
    `);

    const items = rows.map(mapMediaRow);
    const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
    const unused = items.filter(
      (item) => item.products.length === 0 && !item.usedInHero
    );

    res.json({
      ok: true,
      items,
      summary: {
        count: items.length,
        totalBytes,
        unusedCount: unused.length,
        unusedBytes: unused.reduce((sum, item) => sum + item.sizeBytes, 0),
      },
    });
  } catch (error) {
    console.error('[media list]', error);
    res.status(500).json({
      ok: false,
      message: 'دریافت فهرست رسانه‌ها ناموفق بود.',
    });
  }
});

const MEDIA_EXTENSION_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

app.post('/api/media/sync', requireAdmin, async (_req, res) => {
  try {
    if (!isStorageConfigured()) {
      res.status(503).json({
        ok: false,
        message:
          'آبجکت‌استورج هنوز تنظیم نشده است. کلیدهای S3 را در محیط سرور قرار دهید.',
      });
      return;
    }

    const objects = await listObjects('site/');
    const { rows: existingRows } = await getPool().query(
      'select object_key from public.media_assets'
    );
    const existingKeys = new Set(existingRows.map((row) => row.object_key));

    const pending = [];
    let skipped = 0;

    for (const object of objects) {
      if (!object.key || object.key.endsWith('/')) {
        skipped += 1;
        continue;
      }
      if (existingKeys.has(object.key)) continue;

      const ext = object.key.split('.').pop()?.toLowerCase() || '';
      const mimeType = MEDIA_EXTENSION_MIME[ext];
      if (!mimeType) {
        skipped += 1;
        continue;
      }

      pending.push({
        key: object.key,
        url: publicUrlForKey(object.key),
        size: object.size,
        mime: mimeType,
        createdAt: object.lastModified || new Date().toISOString(),
      });
    }

    let added = 0;
    const CHUNK_SIZE = 50;
    for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
      const chunk = pending.slice(i, i + CHUNK_SIZE);
      const placeholders = [];
      const params = [];
      chunk.forEach((item, index) => {
        const base = index * 5;
        placeholders.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`
        );
        params.push(item.key, item.url, item.size, item.mime, item.createdAt);
      });

      const result = await getPool().query(
        `insert into public.media_assets
           (object_key, public_url, size_bytes, mime_type, created_at)
         values ${placeholders.join(', ')}
         on conflict (object_key) do nothing`,
        params
      );
      added += result.rowCount || 0;
    }

    res.json({
      ok: true,
      scanned: objects.length,
      added,
      skipped,
    });
  } catch (error) {
    console.error('[media sync]', error);
    res.status(500).json({
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : 'همگام‌سازی باکت ناموفق بود.',
    });
  }
});

app.delete('/api/media/:id', requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!UUID_PATTERN.test(id)) {
      res.status(400).json({ ok: false, message: 'شناسهٔ رسانه معتبر نیست.' });
      return;
    }

    const { rows } = await getPool().query(
      `select
         m.id,
         m.object_key,
         m.public_url,
         (select count(*)::int from public.menu_items mi
           where mi.image_url = m.public_url) as product_count,
         exists(
           select 1 from public.site_settings ss
            where ss.hero_image_url = m.public_url
         ) or exists(
           select 1 from public.hero_slides hs
            where hs.image_url = m.public_url
         ) as used_in_hero
       from public.media_assets m
       where m.id = $1`,
      [id]
    );

    if (!rows.length) {
      res.status(404).json({ ok: false, message: 'این فایل در کتابخانه پیدا نشد.' });
      return;
    }

    const row = rows[0];
    if (row.product_count > 0 || row.used_in_hero) {
      const places = [];
      if (row.product_count > 0) {
        places.push(`${toPersianDigits(row.product_count)} محصول`);
      }
      if (row.used_in_hero) places.push('اسلایدر صفحهٔ اول منو');
      res.status(409).json({
        ok: false,
        message: `این تصویر هنوز در ${places.join(' و ')} استفاده می‌شود؛ اول تصویر آن بخش را تغییر دهید.`,
      });
      return;
    }

    await deleteObject(row.object_key);
    await getPool().query('delete from public.media_assets where id = $1', [id]);

    res.json({ ok: true });
  } catch (error) {
    console.error('[media delete]', error);
    res.status(500).json({
      ok: false,
      message: error instanceof Error ? error.message : 'حذف رسانه ناموفق بود.',
    });
  }
});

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
  console.log(`print agent: ${PRINT_AGENT_TOKEN ? 'enabled' : 'disabled (PRINT_AGENT_TOKEN missing)'}`);
  void startPushListener();
});

// ---------- WebSocket Print Agent ----------
const printWss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    socket.destroy();
    return;
  }
  if (url.pathname !== '/api/print/agent') {
    socket.destroy();
    return;
  }

  const authMatch = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  const token = authMatch?.[1]?.trim() || url.searchParams.get('token') || '';
  if (!PRINT_AGENT_TOKEN || !safeStringEqual(token, PRINT_AGENT_TOKEN)) {
    socket.write(
      'HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
    );
    socket.destroy();
    return;
  }

  const station = normalizePrintStation(url.searchParams.get('station'));
  if (!station) {
    socket.write(
      'HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
    );
    socket.destroy();
    return;
  }

  printWss.handleUpgrade(req, socket, head, (ws) => {
    printWss.emit('connection', ws, req, station);
  });
});

printWss.on('connection', (ws, req, station) => {
  const previous = printAgents.get(station);
  if (previous && previous.socket !== ws) {
    try {
      previous.socket.close(4001, 'replaced');
    } catch {
      // ignore
    }
  }

  const agent = {
    station,
    socket: ws,
    name: String(req.headers['user-agent'] || 'print-agent').slice(0, 120),
    remote: req.socket.remoteAddress || '',
    connectedAt: new Date().toISOString(),
  };
  printAgents.set(station, agent);
  ws.isAlive = true;
  console.log(`[print] agent connected: station=${station} remote=${agent.remote}`);

  ws.send(
    JSON.stringify({ type: 'ready', station, serverTime: new Date().toISOString() })
  );

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (message?.type !== 'ack' || !message.id) return;
    const pending = pendingPrintJobs.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingPrintJobs.delete(message.id);
    pending.resolve({
      ok: message.ok === true,
      message: message.error ? String(message.error).slice(0, 300) : '',
    });
  });

  ws.on('close', () => {
    if (printAgents.get(station)?.socket === ws) {
      printAgents.delete(station);
      console.log(`[print] agent disconnected: station=${station}`);
    }
  });

  ws.on('error', (error) => {
    console.warn(`[print] agent error (${station}):`, error?.message || error);
  });
});

const printHeartbeat = setInterval(() => {
  for (const agent of printAgents.values()) {
    if (agent.socket.isAlive === false) {
      agent.socket.terminate();
      continue;
    }
    agent.socket.isAlive = false;
    try {
      agent.socket.ping();
    } catch {
      // ignore
    }
  }
}, 30000);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shuttingDown = true;
    if (listenerRetry) clearTimeout(listenerRetry);
    clearInterval(printHeartbeat);
    for (const agent of printAgents.values()) {
      try {
        agent.socket.terminate();
      } catch {
        // ignore
      }
    }
    printAgents.clear();
    server.close(() => {
      void listenerClient?.end().catch(() => undefined);
      void pool?.end();
      process.exit(0);
    });
  });
}
