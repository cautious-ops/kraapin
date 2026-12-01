import React from 'react';

const LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg';

interface BrandWatermarkProps {
  variant?: 'card' | 'page';
}

export const BrandWatermark: React.FC<BrandWatermarkProps> = ({ variant = 'card' }) => {
  if (variant === 'page') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden"
      >
        <img
          src={LOGO_URL}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = '/mwash-logo.png';
          }}
          alt=""
          className="w-64 h-64 sm:w-80 sm:h-80 object-contain rounded-3xl opacity-[0.045] dark:opacity-[0.05] mix-blend-multiply dark:mix-blend-normal"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
    >
      <div className="flex flex-col items-center justify-center rotate-[-12deg] opacity-[0.07] dark:opacity-[0.08]">
        <img
          src={LOGO_URL}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = '/mwash-logo.png';
          }}
          alt=""
          className="w-40 h-40 sm:w-48 sm:h-48 object-contain rounded-2xl mix-blend-multiply dark:mix-blend-normal"
        />
        <span className="mt-1 text-[10px] font-black uppercase tracking-[0.25em] text-slate-900 dark:text-white">
          MWASH CYBER VERIFIED
        </span>
      </div>
    </div>
  );
};
