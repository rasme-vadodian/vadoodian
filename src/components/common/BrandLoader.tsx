import React, { useId } from 'react';

type BrandLoaderProps = {
  /** متن وضعیت؛ سه‌نقطه انتهایی به‌صورت متحرک نمایش داده می‌شود. */
  label: string;
  /** متن کم‌رنگ زیر وضعیت (اختیاری). */
  hint?: string;
};

const ARC_LENGTH = 140;
const ARC_CIRCUMFERENCE = 2 * Math.PI * 88;

/**
 * صفحه بارگذاری برند ودودیان؛
 * لوگوی کافه در مرکز، حلقه طلایی چرخان، موج‌های ملایم و نوار پیشرفت نامعین.
 */
export const BrandLoader: React.FC<BrandLoaderProps> = ({ label, hint }) => {
  const gradientId = `brand-arc-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const cleanLabel = label.replace(/[.…\s]+$/u, '');

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="brand-loader relative min-h-screen w-full overflow-hidden bg-[#FFF8F4] flex flex-col items-center justify-center px-6 text-center"
    >
      {/* هاله‌های پس‌زمینه */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -right-24 h-80 w-80 rounded-full bg-[#002252]/[0.07] blur-3xl" />
        <div className="absolute -bottom-36 -left-28 h-96 w-96 rounded-full bg-[#BD8655]/[0.16] blur-3xl" />
        <div className="brand-loader-pattern absolute inset-0" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-[#BD8655]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-[#BD8655]/40 to-transparent" />
      </div>

      <div className="relative flex flex-col items-center">
        {/* نشان برند */}
        <div className="relative flex h-36 w-36 items-center justify-center">
          {/* هاله گرم پشت نشان */}
          <div className="absolute h-24 w-24 rounded-full bg-[#BD8655]/25 blur-2xl" />

          {/* موج‌های آرام */}
          <span className="brand-loader-ripple absolute inset-3 rounded-full border border-[#BD8655]/50" />
          <span
            className="brand-loader-ripple absolute inset-3 rounded-full border border-[#BD8655]/40"
            style={{ animationDelay: '1.4s' }}
          />

          {/* مدار نقطه‌چین */}
          <svg
            className="brand-loader-orbit absolute inset-0 h-full w-full"
            viewBox="0 0 200 200"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="95"
              fill="none"
              stroke="#BD8655"
              strokeOpacity="0.45"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="2 11"
            />
          </svg>

          {/* کمان پیشرفت طلایی */}
          <svg
            className="brand-loader-arc absolute inset-0 h-full w-full drop-shadow-[0_0_6px_rgba(189,134,85,0.45)]"
            viewBox="0 0 200 200"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`${gradientId}-arc`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#835428" />
                <stop offset="35%" stopColor="#BD8655" />
                <stop offset="70%" stopColor="#F8BA84" />
                <stop offset="100%" stopColor="#BD8655" stopOpacity="0.15" />
              </linearGradient>
            </defs>
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              stroke={`url(#${gradientId}-arc)`}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_CIRCUMFERENCE}`}
            />
          </svg>

          {/* لوگو */}
          <div className="brand-loader-disc relative h-[104px] w-[104px] overflow-hidden rounded-full bg-[#002252] ring-1 ring-[#BD8655]/50 shadow-[0_22px_45px_-20px_rgba(0,34,82,0.65),inset_0_0_0_1px_rgba(255,248,244,0.08)]">
            <img
              src="/brand/vadoodian-logo.png"
              alt="لوگوی کافه و موزه ودودیان"
              className="h-full w-full object-cover"
              draggable={false}
            />
            {/* درخشش عبوری روی لوگو */}
            <span className="brand-loader-shine pointer-events-none absolute -inset-y-6 w-10 bg-white/45 blur-md" />
          </div>
        </div>

        {/* نام برند و وضعیت */}
        <h1 className="mt-8 text-2xl sm:text-[26px] font-bold leading-tight text-[#002252]">
          کافه و موزه ودودیان
        </h1>
        <p className="mt-1.5 flex items-baseline justify-center gap-1 text-sm font-bold text-[#835428]">
          <span>{cleanLabel}</span>
          <span className="brand-loader-dots inline-flex items-end gap-[3px] pb-[3px]" aria-hidden="true">
            <span className="h-1 w-1 rounded-full bg-[#BD8655]" />
            <span className="h-1 w-1 rounded-full bg-[#BD8655]" />
            <span className="h-1 w-1 rounded-full bg-[#BD8655]" />
          </span>
        </p>

        {/* نوار پیشرفت نامعین */}
        <div className="mt-7 h-1.5 w-52 overflow-hidden rounded-full bg-[#EADBCE] shadow-inner">
          <div className="brand-loader-bar h-full w-[45%] rounded-full bg-gradient-to-l from-[#835428] via-[#F8BA84] to-[#BD8655] shadow-[0_0_10px_rgba(189,134,85,0.6)]" />
        </div>

        {hint ? (
          <p className="mt-3 text-xs text-[#6E6B67]">{hint}</p>
        ) : (
          <p className="mt-3.5 text-[10px] font-bold uppercase tracking-[0.32em] text-[#BD8655]">
            Vadudian Cafe &amp; Museum
          </p>
        )}
      </div>
    </div>
  );
};
