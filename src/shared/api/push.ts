/**
 * اشتراک اعلان_push برای پنل‌های ویتر و باریستا.
 *
 * اعلان‌ها برای وقتی کار می‌کنند که صفحه بسته یا قفل باشد؛ در حالت باز بودن
 * صفحه، صداهای سفارشی خود پنل پخش می‌شوند.
 */

export type PushRole = 'waiter' | 'barista';

export type PushState =
  | 'unsupported'
  | 'ios-needs-install'
  | 'blocked'
  | 'enabled'
  | 'disabled';

const SW_PATH = '/sw.js';

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(SW_PATH, {
    scope: '/',
  });
  return registration;
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';

  if (isIos() && !isStandalone()) return 'ios-needs-install';

  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'disabled';

  try {
    const registration =
      (await navigator.serviceWorker.getRegistration('/')) ??
      (await registerServiceWorker());
    const subscription = await registration.pushManager.getSubscription();
    return subscription ? 'enabled' : 'disabled';
  } catch {
    return 'disabled';
  }
}

export async function enablePush(
  staffId: string | undefined,
  role: PushRole
): Promise<void> {
  if (!isPushSupported()) {
    throw new Error('مرورگر شما از اعلان_push پشتیبانی نمی‌کند.');
  }
  if (isIos() && !isStandalone()) {
    throw new Error(
      'در آیفون ابتدا از منوی Safari گزینه Add to Home Screen را بزنید و سپس از آیکون نصب‌شده وارد شوید.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('اجازهٔ نمایش اعلان داده نشد.');
  }

  const keyResponse = await fetch('/api/push/key');
  const keyPayload = (await keyResponse.json().catch(() => null)) as
    | { ok?: boolean; publicKey?: string; message?: string }
    | null;
  if (!keyResponse.ok || !keyPayload?.publicKey) {
    throw new Error(keyPayload?.message || 'کلید اعلان از سرور دریافت نشد.');
  }

  const registration = await registerServiceWorker();
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(
        keyPayload.publicKey
      ) as unknown as BufferSource,
    }));

  const response = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      staffId,
      role,
    }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { message?: string }
      | null;
    throw new Error(payload?.message || 'ثبت اشتراک اعلان ناموفق بود.');
  }
}

export async function disablePush(): Promise<void> {
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;

  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  }).catch(() => undefined);
}
