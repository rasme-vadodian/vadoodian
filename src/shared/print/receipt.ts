import type { Order } from '../../types';
import { supabase } from '../api/supabase';

/**
 * ساخت و ارسال فیش حرارتی به سرور.
 *
 * فیش به‌صورت یک تصویر ۱-بیتی (رستر) در مرورگر رندر می‌شود تا متن فارسی و
 * راست‌به‌چپ بدون وابستگی به کدپیج ESC/POS درست چاپ شود؛ سپس سرور آن را از
 * طریق WebSocket به Print Agent روی دستگاه متصل به پرینتر می‌فرستد.
 */

export type ReceiptMode = 'kitchen' | 'invoice';

export interface PrintResult {
  jobId: string;
  station: string;
}

/** عرض چاپ پرینتر ۸۰ میلی‌متری (۲۰۳dpi) = ۵۷۶ نقطه */
const PAPER_WIDTH_DOTS = 576;
const RENDER_SCALE = 2;
const PADDING = 20;
const MAX_CANVAS_HEIGHT = 3200;
const FONT_FAMILY = '"Markazi Text", Tahoma, Arial, sans-serif';

function toPersianDigits(value: number | string): string {
  const digits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(value).replace(/\d/g, (ch) => digits[Number(ch)]);
}

function formatPrice(amount: number): string {
  return toPersianDigits(Math.round(amount).toLocaleString('en-US'));
}

function formatOrderTime(order: Order): string {
  const raw = order.createdAt ? new Date(order.createdAt) : null;
  if (raw && !Number.isNaN(raw.getTime())) {
    const date = raw.toLocaleDateString('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const time = raw.toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${date} - ${time}`;
  }
  return [order.date, order.time].filter(Boolean).join(' - ') || '-';
}

function font(size: number, weight = 500): string {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

class ReceiptCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly width = PAPER_WIDTH_DOTS;
  readonly maxHeight = MAX_CANVAS_HEIGHT;
  y = PADDING;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PAPER_WIDTH_DOTS * RENDER_SCALE;
    this.canvas.height = MAX_CANVAS_HEIGHT * RENDER_SCALE;

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('امکان ساخت تصویر فیش در این مرورگر وجود ندارد.');
    }
    this.ctx = ctx;
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.scale(RENDER_SCALE, RENDER_SCALE);
    this.ctx.fillStyle = '#000000';
    this.ctx.textBaseline = 'top';
    this.ctx.direction = 'rtl';
  }

  private ensureSpace(height: number): void {
    if (this.y + height > this.maxHeight - PADDING) {
      throw new Error('محتوای فیش بیش از حد طولانی است.');
    }
  }

  gap(px: number): void {
    this.y += px;
  }

  line(): void {
    this.ensureSpace(20);
    this.y += 8;
    this.ctx.fillRect(PADDING, this.y, this.width - PADDING * 2, 2);
    this.y += 10;
  }

  text(
    value: string,
    options: {
      size?: number;
      weight?: number;
      align?: CanvasTextAlign;
      x?: number;
      gap?: number;
    } = {}
  ): void {
    const {
      size = 24,
      weight = 500,
      align = 'right',
      x = this.width - PADDING,
      gap = 8,
    } = options;
    const lineHeight = Math.round(size * 1.45);
    this.ensureSpace(lineHeight);
    this.ctx.font = font(size, weight);
    this.ctx.textAlign = align;
    this.ctx.fillText(value, x, this.y);
    this.y += lineHeight + gap;
  }

  centered(value: string, size: number, weight = 500, gap = 6): void {
    this.text(value, {
      size,
      weight,
      align: 'center',
      x: this.width / 2,
      gap,
    });
  }

  wrapped(
    value: string,
    options: {
      size?: number;
      weight?: number;
      align?: CanvasTextAlign;
      x?: number;
      gap?: number;
      maxWidth?: number;
    } = {}
  ): void {
    const {
      size = 24,
      weight = 500,
      align = 'right',
      x = this.width - PADDING,
      gap = 8,
      maxWidth = this.width - PADDING * 2,
    } = options;
    const lineHeight = Math.round(size * 1.45);
    this.ctx.font = font(size, weight);
    const lines = wrapLines(this.ctx, value, maxWidth);
    for (const line of lines) {
      this.ensureSpace(lineHeight);
      this.ctx.font = font(size, weight);
      this.ctx.textAlign = align;
      this.ctx.fillText(line, x, this.y);
      this.y += lineHeight;
    }
    this.y += gap;
  }

  itemRow(
    rightText: string,
    leftText: string,
    options: { size?: number; weight?: number; gap?: number } = {}
  ): void {
    const { size = 24, weight = 500, gap = 8 } = options;
    const lineHeight = Math.round(size * 1.45);
    this.ensureSpace(lineHeight);
    this.ctx.font = font(size, weight);
    this.ctx.textAlign = 'right';
    this.ctx.fillText(rightText, this.width - PADDING, this.y);
    this.ctx.textAlign = 'left';
    this.ctx.fillText(leftText, PADDING, this.y);
    this.y += lineHeight + gap;
  }

  /** تبدیل محتوای بوم به رستر ۱-بیتی ESC/POS (سفید=۰، سیاه=۱، بیت پرارزش اول). */
  toRaster(): { widthBytes: number; height: number; data: string } {
    const logicalHeight = Math.min(Math.ceil(this.y + PADDING), this.maxHeight);
    const output = document.createElement('canvas');
    output.width = PAPER_WIDTH_DOTS;
    output.height = logicalHeight;
    const octx = output.getContext('2d');
    if (!octx) {
      throw new Error('امکان آماده‌سازی تصویر فیش وجود ندارد.');
    }
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, output.width, output.height);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(
      this.canvas,
      0,
      0,
      PAPER_WIDTH_DOTS * RENDER_SCALE,
      logicalHeight * RENDER_SCALE,
      0,
      0,
      PAPER_WIDTH_DOTS,
      logicalHeight
    );

    const pixels = octx.getImageData(0, 0, PAPER_WIDTH_DOTS, logicalHeight).data;
    const widthBytes = PAPER_WIDTH_DOTS / 8;
    const bitmap = new Uint8Array(widthBytes * logicalHeight);

    for (let y = 0; y < logicalHeight; y += 1) {
      for (let x = 0; x < PAPER_WIDTH_DOTS; x += 1) {
        const index = (y * PAPER_WIDTH_DOTS + x) * 4;
        if (pixels[index + 3] < 64) continue;
        const luma =
          0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
        if (luma < 165) {
          bitmap[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    return { widthBytes, height: logicalHeight, data: bytesToBase64(bitmap) };
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of String(text).split(/\r?\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function drawReceipt(order: Order, mode: ReceiptMode): ReceiptCanvas {
  const receipt = new ReceiptCanvas();
  const isKitchen = mode === 'kitchen';

  receipt.centered('کافه و موزه ودودیان', 26, 600, 2);
  receipt.centered(isKitchen ? 'فیش آشپزخانه' : 'فاکتور فروش', 36, 700, 8);
  receipt.line();

  if (isKitchen) {
    receipt.centered(`#${toPersianDigits(order.number ?? order.id)}`, 44, 700, 4);
    receipt.centered(`میز ${toPersianDigits(order.tableNumber)}`, 32, 700, 8);
  } else {
    receipt.text(`شماره فیش: ${toPersianDigits(order.number ?? order.id)}`, {
      size: 26,
      weight: 600,
      gap: 2,
    });
    receipt.text(`میز: ${toPersianDigits(order.tableNumber)}`, { size: 24, gap: 2 });
  }
  receipt.text(`ویتر: ${order.waiterName || '-'}`, { size: 24, gap: 2 });
  receipt.text(`زمان: ${formatOrderTime(order)}`, { size: 22, gap: 2 });
  receipt.line();

  for (const item of order.items) {
    const qty = toPersianDigits(item.quantity);
    if (isKitchen) {
      receipt.wrapped(`${qty} × ${item.name}`, { size: 28, weight: 600, gap: 2 });
      if (item.ingredients) {
        receipt.wrapped(`توضیح: ${item.ingredients}`, { size: 20, weight: 400, gap: 4 });
      }
      receipt.gap(6);
    } else {
      receipt.itemRow(`${qty} × ${item.name}`, formatPrice(item.price * item.quantity), {
        size: 24,
        gap: 2,
      });
      if (item.ingredients) {
        receipt.wrapped(item.ingredients, { size: 18, weight: 400, gap: 4 });
      }
    }
  }

  if (order.guestNote?.trim()) {
    receipt.line();
    receipt.wrapped(`یادداشت مهمان: ${order.guestNote.trim()}`, {
      size: 22,
      weight: 600,
      gap: 4,
    });
  }

  if (!isKitchen) {
    receipt.line();
    receipt.itemRow('جمع اقلام', formatPrice(order.subtotal), { size: 24, gap: 2 });
    if (order.tax) {
      receipt.itemRow('مالیات', formatPrice(order.tax), { size: 22, gap: 2 });
    }
    if (order.serviceFee) {
      receipt.itemRow('حق سرویس', formatPrice(order.serviceFee), { size: 22, gap: 2 });
    }
    receipt.gap(4);
    receipt.itemRow('مبلغ قابل پرداخت', `${formatPrice(order.total)} تومان`, {
      size: 30,
      weight: 700,
      gap: 6,
    });
    receipt.text(`وضعیت پرداخت: ${order.isPaid ? 'پرداخت‌شده' : 'پرداخت‌نشده'}`, {
      size: 22,
      gap: 2,
    });
  }

  receipt.line();
  receipt.centered(
    isKitchen ? 'لطفاً سفارش را آماده کنید' : 'از انتخاب شما سپاسگزاریم',
    24,
    500,
    2
  );
  receipt.centered('vadoodian.ir', 20, 500, 2);
  return receipt;
}

async function ensureReceiptFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('700 36px "Markazi Text"'),
      document.fonts.load('600 28px "Markazi Text"'),
      document.fonts.load('500 24px "Markazi Text"'),
      document.fonts.load('400 20px "Markazi Text"'),
    ]);
    await document.fonts.ready;
  } catch {
    // در صورت خطا از فونت جایگزین (Tahoma) استفاده می‌شود.
  }
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('نشست مدیریت یافت نشد. لطفاً دوباره وارد شوید.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

/**
 * فیش سفارش را رندر و به سرور ارسال می‌کند.
 * @param mode «kitchen» برای فیش آشپزخانه و «invoice» برای فاکتور فروش
 */
export async function printReceipt(
  order: Order,
  mode: ReceiptMode = 'kitchen',
  station = 'main'
): Promise<PrintResult> {
  await ensureReceiptFonts();
  const raster = drawReceipt(order, mode).toRaster();

  const response = await fetch('/api/print', {
    method: 'POST',
    headers: await getAdminAuthHeaders(),
    body: JSON.stringify({
      station,
      title: `${mode === 'kitchen' ? 'فیش آشپزخانه' : 'فاکتور فروش'} #${order.number ?? order.id}`,
      raster,
    }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { ok?: boolean; jobId?: string; station?: string; message?: string }
    | null;

  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.message || 'ارسال فیش به چاپگر ناموفق بود.');
  }

  return { jobId: payload.jobId || '', station: payload.station || station };
}
