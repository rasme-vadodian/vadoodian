import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  disablePush,
  enablePush,
  getPushState,
  type PushRole,
  type PushState,
} from '../../shared/api/push';

interface PushToggleProps {
  staffId?: string;
  role: PushRole;
  className?: string;
}

/**
 * دکمهٔ فعال/غیرفعال کردن اعلان_push.
 * برخلاف زنگ داخل صفحه، این اعلان وقتی صفحه بسته یا گوشی قفل است هم می‌رسد.
 */
export const PushToggle: React.FC<PushToggleProps> = ({
  staffId,
  role,
  className,
}) => {
  const { showToast } = useApp();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getPushState().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleClick = async () => {
    if (busy) return;

    if (state === 'ios-needs-install') {
      showToast(
        'افزودن به صفحهٔ اصلی',
        'در آیفون از Safari گزینهٔ Share و سپس Add to Home Screen را بزنید؛ اعلان‌ها فقط از آیکون نصب‌شده کار می‌کنند.'
      );
      return;
    }

    if (state === 'blocked') {
      showToast(
        'اجازهٔ اعلان بسته است',
        'از تنظیمات مرورگر برای این سایت اجازهٔ Notification را فعال کنید.'
      );
      return;
    }

    setBusy(true);
    try {
      if (state === 'enabled') {
        await disablePush();
        setState('disabled');
        showToast('اعلان خاموش شد', 'اعلان_push دیگر روی این دستگاه ارسال نمی‌شود.');
      } else {
        await enablePush(staffId, role);
        setState('enabled');
        showToast(
          'اعلان فعال شد',
          'وقتی صفحه بسته باشد، اعلان سفارش‌ها را دریافت می‌کنید.'
        );
      }
    } catch (error) {
      showToast(
        'خطا در تنظیم اعلان',
        error instanceof Error ? error.message : 'تنظیم اعلان ناموفق بود.'
      );
      setState(await getPushState());
    } finally {
      setBusy(false);
    }
  };

  const isEnabled = state === 'enabled';
  const title = isEnabled ? 'اعلان_push روشن است' : 'فعال‌سازی اعلان_push';

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={busy || state === null}
      title={title}
      aria-label={title}
      className={
        className ||
        'w-8 h-8 rounded-full border flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-50'
      }
    >
      <span className="material-symbols-outlined text-lg">
        {busy
          ? 'sync'
          : isEnabled
          ? 'notifications_active'
          : state === 'blocked'
          ? 'notifications_off'
          : state === 'ios-needs-install'
          ? 'add_to_home_screen'
          : 'notifications'}
      </span>
    </button>
  );
};
