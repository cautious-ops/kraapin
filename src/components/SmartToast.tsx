import React from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export interface SmartToastAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}

export interface SmartToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
  badge?: string;
  meta?: string;
  actions?: SmartToastAction[];
  durationMs?: number;
}

interface SmartToastStackProps {
  toasts: SmartToastItem[];
  onDismiss: (id: string) => void;
}

const SingleToast: React.FC<{
  toast: SmartToastItem;
  onDismiss: (id: string) => void;
}> = ({ toast, onDismiss }) => {
  const styleMap = {
    success: {
      container:
        'bg-white dark:bg-slate-900 border-emerald-500/50 dark:border-emerald-500/40 shadow-emerald-950/15',
      iconWrap: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
      badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      Icon: CheckCircle2,
    },
    error: {
      container:
        'bg-white dark:bg-slate-900 border-red-500/50 dark:border-red-500/40 shadow-red-950/15',
      iconWrap: 'bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400',
      badge: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800',
      Icon: AlertCircle,
    },
    warning: {
      container:
        'bg-white dark:bg-slate-900 border-amber-500/50 dark:border-amber-500/40 shadow-amber-950/15',
      iconWrap: 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400',
      badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      Icon: AlertTriangle,
    },
    info: {
      container:
        'bg-white dark:bg-slate-900 border-orange-400/50 dark:border-orange-500/40 shadow-orange-950/15',
      iconWrap: 'bg-orange-100 dark:bg-orange-950/60 text-[#F6821F]',
      badge: 'bg-orange-50 dark:bg-orange-950/60 text-[#F6821F] border-orange-200 dark:border-orange-800',
      Icon: Info,
    },
  }[toast.type];

  const Icon = styleMap.Icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto relative rounded-2xl border shadow-xl p-3.5 transition-all duration-200 ${styleMap.container}`}
    >
      <div className="flex items-start gap-3">
        <div className={`p-2 rounded-xl shrink-0 mt-0.5 ${styleMap.iconWrap}`}>
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug truncate">
              {toast.title}
            </h4>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="min-w-[32px] min-h-[32px] p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Dismiss notification"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {toast.badge && (
            <div className="mt-1">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-mono text-xs font-black tracking-wide ${styleMap.badge}`}
              >
                {toast.badge}
              </span>
            </div>
          )}

          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
            {toast.message}
          </p>

          {toast.meta && (
            <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 break-words">
              {toast.meta}
            </p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {toast.actions?.map((action, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  action.onClick();
                  onDismiss(toast.id);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  action.variant === 'primary'
                    ? 'bg-[#F6821F] hover:bg-[#E86C10] text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {action.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="ml-auto px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SmartToastStack: React.FC<SmartToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] inset-x-3 sm:inset-x-auto sm:bottom-auto sm:top-[calc(4rem+env(safe-area-inset-top))] sm:right-4 sm:w-[390px] z-50 flex flex-col gap-2.5">
      {toasts.map((toast) => (
        <SingleToast key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
};
