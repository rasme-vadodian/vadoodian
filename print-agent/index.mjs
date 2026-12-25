#!/usr/bin/env node
/**
 * Vadoodian Print Agent
 *
 * روی کامپیوتری که پرینتر حرارتی (USB/LPT) به آن وصل است اجرا می‌شود.
 * از طریق WebSocket خروجی به سرور وصل می‌ماند، دستورهای چاپ را دریافت می‌کند،
 * تصویر ۱-بیتی فیش را به ESC/POS تبدیل کرده و با datatype خام (RAW) به صف
 * چاپ ویندوز می‌فرستد.
 *
 * متغیرهای محیطی (یا فایل print-agent/.env):
 *   PRINT_SERVER         آدرس سایت، مثل https://vadoodian.ir یا http://127.0.0.1:8080
 *   PRINT_AGENT_TOKEN    همان مقدار PRINT_AGENT_TOKEN روی سرور
 *   PRINT_STATION        نام ایستگاه چاپ (پیش‌فرض: main)
 *   PRINT_PRINTER        نام پرینتر در ویندوز (پیش‌فرض: POS-80)
 *   PRINT_CUT            نوع برش کاغذ: partial | full | none (پیش‌فرض: partial)
 *   PRINT_DRY_RUN        1 = خروجی را به‌جای چاپگر در پوشه out/ ذخیره کن (برای تست)
 *   PRINT_RECONNECT_MS   فاصله تلاش مجدد اتصال به میلی‌ثانیه (پیش‌فرض: 3000)
 */
import { spawn } from 'node:child_process';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env'), quiet: true });

const config = {
  server: String(process.env.PRINT_SERVER || 'http://127.0.0.1:8080').trim(),
  token: String(process.env.PRINT_AGENT_TOKEN || '').trim(),
  station: String(process.env.PRINT_STATION || 'main').trim().toLowerCase(),
  printer: String(process.env.PRINT_PRINTER || 'POS-80').trim(),
  cut: String(process.env.PRINT_CUT || 'partial').trim().toLowerCase(),
  dryRun: /^(1|true|yes|on)$/i.test(String(process.env.PRINT_DRY_RUN || '').trim()),
  reconnectMs: Math.max(1000, Number(process.env.PRINT_RECONNECT_MS || 3000) || 3000),
};

const OUT_DIR = path.join(__dirname, 'out');

function log(...args) {
  const stamp = new Date().toISOString();
  console.log(`[${stamp}] [print-agent]`, ...args);
}

if (!config.token) {
  console.error(
    '[print-agent] PRINT_AGENT_TOKEN تنظیم نشده است. آن را در print-agent/.env یا محیط اجرا قرار دهید.'
  );
  process.exit(1);
}

if (!/^[a-z0-9_-]{1,32}$/.test(config.station)) {
  console.error('[print-agent] PRINT_STATION نامعتبر است (فقط a-z، 0-9، _ و -).');
  process.exit(1);
}

function buildAgentUrl() {
  const url = new URL(config.server);
  url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
  url.pathname = '/api/print/agent';
  url.search = '';
  url.searchParams.set('station', config.station);
  return url.toString();
}

const AGENT_URL = buildAgentUrl();

/** دستور ESC/POS برای چاپ رستر ۱-بیتی: GS v 0 m xL xH yL yH d1..dk */
function rasterCommand(widthBytes, height) {
  return Buffer.from([
    0x1d,
    0x76,
    0x30,
    0x00,
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    height & 0xff,
    (height >> 8) & 0xff,
  ]);
}

function cutCommand() {
  if (config.cut === 'none') return Buffer.alloc(0);
  if (config.cut === 'full') return Buffer.from([0x1d, 0x56, 0x00]);
  // برش نسبی (partial cut) با تغذیه کاغذ
  return Buffer.from([0x1d, 0x56, 0x42, 0x00]);
}

function buildEscPosPayload(raster) {
  const widthBytes = Number(raster?.widthBytes);
  const height = Number(raster?.height);
  const data = Buffer.from(String(raster?.data || ''), 'base64');

  if (
    !Number.isInteger(widthBytes) ||
    widthBytes < 8 ||
    widthBytes > 128 ||
    !Number.isInteger(height) ||
    height < 1 ||
    height > 4000 ||
    data.length !== widthBytes * height
  ) {
    throw new Error('داده رستر فیش نامعتبر است.');
  }

  return Buffer.concat([
    Buffer.from([0x1b, 0x40]), // ESC @ — مقداردهی اولیه پرینتر
    Buffer.from([0x1b, 0x61, 0x00]), // ESC a 0 — چپ‌چین (تصویر خودش کامل است)
    Buffer.from([0x1b, 0x33, 0x18]), // ESC 3 24 — فاصله خطوط پیش‌فرض
    rasterCommand(widthBytes, height),
    data,
    Buffer.from([0x1b, 0x64, 0x04]), // ESC d 4 — تغذیه ۴ خط
    cutCommand(),
  ]);
}

function runPowerShell(args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, { windowsHide: true });
    let stderr = '';
    let stdout = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      reject(new Error('اجرای دستور چاپ در ویندوز بیش از حد طول کشید.'));
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout.trim());
        return;
      }
      reject(
        new Error(
          stderr.trim() ||
            stdout.trim() ||
            `چاپ خام روی پرینتر "${config.printer}" ناموفق بود (کد ${code}).`
        )
      );
    });
  });
}

async function sendRawToPrinter(payload) {
  const tempFile = path.join(
    tmpdir(),
    `vadoodian-print-${Date.now()}-${Math.random().toString(16).slice(2)}.bin`
  );
  await writeFile(tempFile, payload);
  try {
    const result = await runPowerShell([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(__dirname, 'raw-print.ps1'),
      '-PrinterName',
      config.printer,
      '-FilePath',
      tempFile,
    ]);
    if (result) log(result);
  } finally {
    await unlink(tempFile).catch(() => undefined);
  }
}

async function handlePrintJob(job) {
  const payload = buildEscPosPayload(job?.raster);

  if (config.dryRun) {
    await mkdir(OUT_DIR, { recursive: true });
    const safeId = String(job?.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
    const file = path.join(OUT_DIR, `${safeId}.bin`);
    await writeFile(file, payload);
    log(
      `[dry-run] job=${job?.id} station=${job?.station} bytes=${payload.length} saved=${file}`
    );
    return;
  }

  await sendRawToPrinter(payload);
  log(
    `job=${job?.id} station=${job?.station} printed on "${config.printer}" (${payload.length} bytes)`
  );
}

let socket = null;
let reconnectTimer = null;
let stopped = false;

function scheduleReconnect(reason) {
  if (stopped || reconnectTimer) return;
  log(`اتصال قطع است (${reason}). تلاش مجدد تا ${config.reconnectMs}ms دیگر...`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, config.reconnectMs);
}

function connect() {
  if (stopped) return;
  log(`در حال اتصال به ${AGENT_URL}`);

  socket = new WebSocket(AGENT_URL, {
    headers: { Authorization: `Bearer ${config.token}` },
    handshakeTimeout: 15000,
  });

  socket.on('open', () => {
    log(`متصل شد (station=${config.station}${config.dryRun ? '، حالت dry-run' : ''})`);
  });

  socket.on('message', (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (message?.type === 'ready') {
      log(`سرور آماده است (serverTime=${message.serverTime || '-'})`);
      return;
    }

    if (message?.type !== 'print' || !message.job) return;
    const job = message.job;
    log(`دریافت دستور چاپ job=${job.id} station=${job.station} title=${job.title || '-'}`);

    handlePrintJob(job)
      .then(() => {
        if (socket?.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'ack', id: job.id, ok: true }));
        }
      })
      .catch((error) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        log(`خطای چاپ job=${job.id}: ${errorMessage}`);
        if (socket?.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: 'ack',
              id: job.id,
              ok: false,
              error: errorMessage.slice(0, 280),
            })
          );
        }
      });
  });

  socket.on('error', (error) => {
    log(`خطای اتصال: ${error?.message || error}`);
  });

  socket.on('close', (code, reason) => {
    socket = null;
    scheduleReconnect(`code=${code}${reason?.length ? ` reason=${reason.toString()}` : ''}`);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try {
      socket?.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

connect();
