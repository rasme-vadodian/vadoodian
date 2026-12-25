import React from 'react';
import { Instagram } from 'lucide-react';
import { toExternalHref } from '../../shared/url';

interface WaiterSummonedModalProps {
  open: boolean;
  hasActiveCall: boolean;
  instagramUrl: string;
  onClose: () => void;
}

/** پنجرهٔ تأیید فراخوانی مهماندار همراه با لینک اینستاگرام تعریف‌شده در ادمین. */
export const WaiterSummonedModal: React.FC<WaiterSummonedModalProps> = ({
  open,
  hasActiveCall,
  instagramUrl,
  onClose,
}) => {
  if (!open) return null;

  const instagramHref = toExternalHref(instagramUrl);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FFF8F4] w-full max-w-xs rounded-3xl p-6 border-2 border-[#BD8655] shadow-2xl flex flex-col items-center text-center gap-3 animate-in zoom-in-95 duration-200"
      >
        <div className="w-16 h-16 rounded-full bg-[#002252] text-[#FFDCC1] flex items-center justify-center shadow-inner">
          <span className="material-symbols-outlined text-3xl">room_service</span>
        </div>
        <h3 className="text-2xl font-bold text-[#002252]">مهماندار فراخوانده شد</h3>
        <p className="text-base text-[#6E6B67] leading-relaxed">
          {hasActiveCall
            ? 'درخواست شما ثبت شده و در صف مهمانداران قرار دارد. به‌محض پذیرش، مهماندار بر سر میز حاضر می‌شود.'
            : 'پیام شما ثبت شد. مهماندار عمارت ودودیان تا لحظاتی دیگر جهت ثبت سفارش بر سر میز شما حاضر خواهد شد.'}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full mt-2 py-3 rounded-xl bg-[#BD8655] text-white font-bold text-lg active:scale-95 transition-all shadow-md cursor-pointer"
        >
          سپاسگزارم
        </button>

        {instagramHref && (
          <>
            <div className="w-full flex items-center gap-2 pt-1" aria-hidden="true">
              <span className="h-px flex-1 bg-[#EADBCE]" />
              <span className="text-[11px] font-bold text-[#835428]">
                ما را دنبال کنید
              </span>
              <span className="h-px flex-1 bg-[#EADBCE]" />
            </div>
            <a
              href={instagramHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="صفحهٔ اینستاگرام کافه و موزه ودودیان"
              className="w-full py-2.5 px-4 rounded-xl bg-white border border-[#BD8655]/40 text-[#002252] font-bold text-sm flex items-center justify-center gap-2 hover:border-[#002252] hover:bg-[#FAF2EC] active:scale-95 transition-all shadow-xs"
            >
              <span className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#FED373] via-[#F15245] to-[#D92E7F] text-white flex items-center justify-center shadow-xs shrink-0">
                <Instagram className="w-4 h-4" />
              </span>
              <span>اینستاگرام ودودیان</span>
            </a>
          </>
        )}
      </div>
    </div>
  );
};
