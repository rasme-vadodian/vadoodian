import * as QRCode from 'qrcode';

const QR_OPTIONS = {
  errorCorrectionLevel: 'H' as const,
  margin: 4,
  color: { dark: '#000000', light: '#FFFFFF' },
};

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function tableQrFilename(tableNumber: number, ext: 'png' | 'svg'): string {
  return `vadoodian-table-${tableNumber}-qr.${ext}`;
}

/** دانلود QR میز به‌صورت تصویر PNG با کیفیت بالا برای چاپ. */
export async function downloadTableQrPng(url: string, tableNumber: number): Promise<void> {
  const dataUrl = await QRCode.toDataURL(url, {
    ...QR_OPTIONS,
    errorCorrectionLevel: 'H',
    margin: 4,
    width: 1200,
    color: { dark: '#000000FF', light: '#FFFFFFFF' },
  });
  triggerDownload(dataUrl, tableQrFilename(tableNumber, 'png'));
}

/** دانلود QR میز به‌صورت وکتور SVG برای طراح گرافیک و ساخت استند. */
export async function downloadTableQrSvg(url: string, tableNumber: number): Promise<void> {
  const svg = await QRCode.toString(url, {
    ...QR_OPTIONS,
    type: 'svg',
  });
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  triggerDownload(objectUrl, tableQrFilename(tableNumber, 'svg'));
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
