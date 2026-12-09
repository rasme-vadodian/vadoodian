/**
 * زنگ‌های هشدار ویتر و باریستا.
 *
 * صداها با Web Audio ساخته می‌شوند تا نیازی به فایل صوتی و درخواست شبکه نباشد.
 * مرورگرها پخش صدا را قبل از اولین تعامل کاربر مسدود می‌کنند؛ بنابراین
 * unlockAlerts باید بعد از اولین لمس/کلیک صفحه صدا زده شود.
 */

export type AlertKind = 'call' | 'order_ready' | 'new_order';

const MUTE_KEY = 'vadoodian.alerts.muted';

interface Tone {
  freq: number;
  offset: number;
  duration: number;
  type: OscillatorType;
  volume: number;
}

const SEQUENCES: Record<AlertKind, Tone[]> = {
  // فراخوان مشتری: تند و واضح
  call: [
    { freq: 880, offset: 0, duration: 0.16, type: 'triangle', volume: 0.18 },
    { freq: 1174, offset: 0.2, duration: 0.22, type: 'triangle', volume: 0.18 },
  ],
  // سفارش آماده: نرم‌تر و متمایز
  order_ready: [
    { freq: 659, offset: 0, duration: 0.22, type: 'sine', volume: 0.16 },
    { freq: 784, offset: 0.24, duration: 0.32, type: 'sine', volume: 0.16 },
  ],
  // سفارش جدید باریستا: زنگ کوتاه و پرانرژی
  new_order: [
    { freq: 1046, offset: 0, duration: 0.12, type: 'square', volume: 0.1 },
    { freq: 1318, offset: 0.14, duration: 0.12, type: 'square', volume: 0.1 },
    { freq: 1568, offset: 0.28, duration: 0.18, type: 'square', volume: 0.1 },
  ],
};

const REPEAT_DELAY: Record<AlertKind, number> = {
  call: 0.85,
  order_ready: 0.95,
  new_order: 0.8,
};

const VIBRATION: Record<AlertKind, number[]> = {
  call: [180, 100, 180, 100, 350],
  order_ready: [140, 80, 140],
  new_order: [100, 60, 100, 60, 180],
};

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** باید بعد از اولین تعامل کاربر صدا زده شود. */
export function unlockAlerts(): void {
  const context = getAudioContext();
  if (!context) return;
  if (context.state === 'suspended') {
    void context.resume();
  }

  try {
    const osc = context.createOscillator();
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain).connect(context.destination);
    osc.start();
    osc.stop(context.currentTime + 0.02);
  } catch {
    // برخی مرورگرها اجازهٔ ساخت نود قبل از تعامل نمی‌دهند.
  }
}

export function isAlertsMuted(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(MUTE_KEY) === '1';
}

export function setAlertsMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
}

function scheduleTone(
  context: AudioContext,
  tone: Tone,
  baseTime: number
): void {
  const start = baseTime + tone.offset;
  const osc = context.createOscillator();
  const gain = context.createGain();

  osc.type = tone.type;
  osc.frequency.setValueAtTime(tone.freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);

  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + tone.duration + 0.03);
}

/** پخش دو بارهٔ زنگ؛ force برای دکمهٔ تست است. */
export function playAlert(kind: AlertKind, force = false): void {
  if (!force && isAlertsMuted()) return;

  const context = getAudioContext();
  if (!context) return;
  if (context.state === 'suspended') {
    void context.resume();
  }

  const sequence = SEQUENCES[kind];
  const now = context.currentTime;
  const delay = REPEAT_DELAY[kind];

  for (let repeat = 0; repeat < 2; repeat += 1) {
    const base = now + repeat * delay;
    sequence.forEach((tone) => scheduleTone(context, tone, base));
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(VIBRATION[kind]);
    } catch {
      // لرزش اختیاری است.
    }
  }
}

/** تست صدا مستقل از وضعیت قطع/وصل. */
export function testAlert(kind: AlertKind = 'call'): void {
  unlockAlerts();
  playAlert(kind, true);
}
