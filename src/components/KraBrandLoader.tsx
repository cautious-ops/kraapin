import React from 'react';
import { Check, Square } from 'lucide-react';

const LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg';

interface KraBrandLoaderProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  statusText?: string;
  progressPercent?: number;
  onCancel?: () => void;
  cancelLabel?: string;
}

export const KraBrandLoader: React.FC<KraBrandLoaderProps> = ({
  open,
  title = 'KRA PIN CHECKER',
  subtitle = 'By Mwash Cyber',
  statusText = 'Verifying with KRA iTax gateway...',
  progressPercent,
  onCancel,
  cancelLabel = 'Stop',
}) => {
  if (!open) return null;

  const hasDeterminateProgress =
    typeof progressPercent === 'number' && Number.isFinite(progressPercent);
  const clampedPercent = hasDeterminateProgress
    ? Math.max(4, Math.min(100, Math.round(progressPercent!)))
    : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={statusText}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-slate-50/92 dark:bg-[#090d16]/92 backdrop-blur-md animate-in fade-in duration-150"
    >
      {/* Creative Orbital Icon + Laser Scan Stage */}
      <div className="relative w-[152px] h-[152px] flex items-center justify-center">
        <div className="absolute -inset-3.5 rounded-full kra-loader-glow opacity-70 pointer-events-none" />
        <div className="absolute inset-0 rounded-full kra-loader-ring-outer pointer-events-none" />
        <div className="absolute inset-2.5 rounded-full kra-loader-ring-inner pointer-events-none" />

        <div className="relative w-[104px] h-[104px] rounded-[26px] bg-white p-1.5 overflow-hidden shadow-2xl ring-1 ring-slate-200/70">
          <img
            src={LOGO_URL}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/kra-icon-192-v2.png';
            }}
            alt="KRA PIN Checker"
            className="w-full h-full object-contain rounded-[20px] block"
          />
          <div className="absolute inset-x-0 h-[30%] kra-loader-scanbeam pointer-events-none" />
        </div>

        <div
          aria-hidden="true"
          className="absolute right-3.5 bottom-3.5 w-[30px] h-[30px] rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 text-white flex items-center justify-center shadow-lg border-[2.5px] border-white dark:border-[#090d16]"
        >
          <Check className="w-4 h-4 stroke-[3]" />
        </div>
      </div>

      {/* Brand Wordmark */}
      <div className="mt-5 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white text-center">
        {title}
      </div>
      <div className="mt-1 text-[11px] font-extrabold tracking-[0.22em] uppercase text-[#F6821F] text-center">
        {subtitle}
      </div>

      {/* Gradient Progress Rail */}
      <div className="mt-5 w-56 h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
        {hasDeterminateProgress ? (
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#F6821F] via-emerald-500 to-[#0BA4DB] transition-all duration-300"
            style={{ width: `${clampedPercent}%` }}
          />
        ) : (
          <div className="h-full w-full rounded-full bg-gradient-to-r from-[#F6821F] via-emerald-500 to-[#0BA4DB] kra-loader-indeterminate" />
        )}
      </div>

      {/* Live Check Status */}
      <div className="mt-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 text-center max-w-xs">
        {statusText}
      </div>

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span>{cancelLabel}</span>
        </button>
      )}
    </div>
  );
};
