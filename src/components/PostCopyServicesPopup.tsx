import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MessageCircle,
  X,
  Send,
  Phone,
  FileCheck2,
  AlertCircle,
} from 'lucide-react';
import {
  MWASH_KRA_SERVICES,
  buildWhatsAppOrderUrl,
} from '../utils/kraServiceCatalog';
import type { KraServiceItem, VerifiedOrderContext } from '../types';
import { recordKraServiceOrder } from '../services/authAndBilling';

const PIN_COPIED_EVENT = 'kra:pin-copied-services-prompt';

export function triggerPinCopiedOrderPopup(context: VerifiedOrderContext): void {
  if (typeof window === 'undefined') return;
  const cleanPin = (context.pin || '').trim().toUpperCase();
  if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) return;
  window.dispatchEvent(
    new CustomEvent<VerifiedOrderContext>(PIN_COPIED_EVENT, {
      detail: {
        ...context,
        pin: cleanPin,
      },
    })
  );
}

interface PostCopyServicesPopupProps {
  onOpenAllServices?: (context: VerifiedOrderContext) => void;
}

export const PostCopyServicesPopup: React.FC<PostCopyServicesPopupProps> = ({
  onOpenAllServices,
}) => {
  const [context, setContext] = useState<VerifiedOrderContext | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showAllOptions, setShowAllOptions] = useState<boolean>(false);
  const [customerPhone, setCustomerPhone] = useState<string>(() => {
    try {
      return localStorage.getItem('kra_checker_last_mpesa_phone') || '';
    } catch {
      return '';
    }
  });
  const [orderNote, setOrderNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    totalKes: number;
    phone: string;
  } | null>(null);

  useEffect(() => {
    const handleEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<VerifiedOrderContext>;
      if (!customEv.detail?.pin) return;
      setContext(customEv.detail);
      setSelectedIds([]);
      setShowAllOptions(false);
      setOrderNote('');
      setErrorMsg(null);
      setConfirmedOrder(null);
    };

    window.addEventListener(PIN_COPIED_EVENT, handleEvent);
    return () => window.removeEventListener(PIN_COPIED_EVENT, handleEvent);
  }, []);

  useEffect(() => {
    if (!context) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContext(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [context]);

  const quickServices = useMemo(
    () => MWASH_KRA_SERVICES.filter((svc) => svc.quickAfterVerify),
    []
  );
  const extraServices = useMemo(
    () => MWASH_KRA_SERVICES.filter((svc) => !svc.quickAfterVerify),
    []
  );
  const visibleServices = showAllOptions
    ? [...quickServices, ...extraServices]
    : quickServices;

  const selectedServices = useMemo(
    () => MWASH_KRA_SERVICES.filter((svc) => selectedIds.includes(svc.id)),
    [selectedIds]
  );

  const totalAmount = useMemo(
    () => selectedServices.reduce((sum, svc) => sum + (svc.priceAmount || 0), 0),
    [selectedServices]
  );

  const whatsappUrl = useMemo(() => {
    if (!context) return '#';
    return buildWhatsAppOrderUrl(selectedServices, context, orderNote);
  }, [selectedServices, context, orderNote]);

  if (!context || typeof document === 'undefined') {
    return null;
  }

  const toggleService = (id: string) => {
    setErrorMsg(null);
    setConfirmedOrder(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleOnlineOrder = async () => {
    setErrorMsg(null);
    if (selectedServices.length === 0) {
      setErrorMsg('Select at least one KRA service above before submitting.');
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Enter your phone number (e.g. 0712 345 678) so we can process your order.');
      return;
    }

    try {
      localStorage.setItem('kra_checker_last_mpesa_phone', cleanPhone);
    } catch {
      // ignore
    }

    setSubmitting(true);
    try {
      const res = await recordKraServiceOrder({
        services: selectedServices.map((svc) => ({
          id: svc.id,
          title: svc.title,
          shortLabel: svc.shortLabel,
          priceAmount: svc.priceAmount,
        })),
        source: 'post_verify',
        orderChannel: 'online',
        customerPhone: cleanPhone,
        pin: context.pin,
        taxpayerName: context.taxpayerName,
        idNumber: context.idNumber,
        note: orderNote.trim() || undefined,
      });

      if (!res.ok) {
        setErrorMsg(res.message || 'Unable to submit online order.');
        return;
      }

      setConfirmedOrder({
        orderId: res.orderId || `ORD-${Date.now()}`,
        totalKes: totalAmount,
        phone: cleanPhone,
      });
      setSelectedIds([]);
      setOrderNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackWhatsApp = () => {
    void recordKraServiceOrder({
      services: selectedServices.map((svc) => ({
        id: svc.id,
        title: svc.title,
        shortLabel: svc.shortLabel,
        priceAmount: svc.priceAmount,
      })),
      source: 'post_verify',
      orderChannel: 'whatsapp',
      customerPhone: customerPhone.trim() || undefined,
      pin: context.pin,
      taxpayerName: context.taxpayerName,
      idNumber: context.idNumber,
      note: orderNote.trim() || undefined,
    });
    setContext(null);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-copy-services-title"
      onClick={() => setContext(null)}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Copied PIN Confirmation Strip */}
        <div className="px-4 sm:px-5 py-3.5 bg-emerald-50 dark:bg-emerald-950/45 border-b border-emerald-200/80 dark:border-emerald-900/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center gap-1.5">
                <span>KRA PIN Copied:</span>
                <span className="font-mono font-black px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-[#F6821F] border border-emerald-200 dark:border-emerald-800">
                  {context.pin}
                </span>
              </div>
              {context.taxpayerName && (
                <div className="text-[11px] font-semibold text-emerald-800/85 dark:text-emerald-300/90 truncate mt-0.5">
                  {context.taxpayerName}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setContext(null)}
            aria-label="Close popup"
            className="min-w-[36px] min-h-[36px] p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white/80 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Order KRA Services Online */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#F6821F]">
                <Briefcase className="w-3.5 h-3.5" />
                <span>Order Services Online</span>
              </div>
              <h3
                id="post-copy-services-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5"
              >
                Need help with {context.pin}?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Select any KRA service below (Email Change, PIN Reprint, Nil Returns, P9, or TCC) and submit your order directly online.
              </p>
            </div>

            {extraServices.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllOptions((prev) => !prev)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <span>{showAllOptions ? 'Fewer' : `All ${MWASH_KRA_SERVICES.length}`}</span>
                {showAllOptions ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {visibleServices.map((svc: KraServiceItem) => {
              const isSelected = selectedIds.includes(svc.id);
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => toggleService(svc.id)}
                  aria-pressed={isSelected}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'border-[#F6821F] bg-orange-50/70 dark:bg-orange-950/30 text-slate-900 dark:text-white ring-2 ring-[#F6821F]/30'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 hover:border-[#F6821F]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#F6821F] border-[#F6821F] text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <span className="text-xs font-bold truncate">{svc.shortLabel}</span>
                  </div>
                  <span className="text-xs font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                    {svc.price}
                  </span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {confirmedOrder && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              <div className="font-extrabold flex items-center gap-1.5">
                <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Online Order Submitted! Ref: {confirmedOrder.orderId}</span>
              </div>
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Total KES {confirmedOrder.totalKes.toLocaleString()} · We will reach out to{' '}
                <strong className="font-mono">{confirmedOrder.phone}</strong> shortly.
              </div>
            </div>
          )}

          {selectedServices.length > 0 && (
            <div className="space-y-2">
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Your Phone Number (e.g. 0712 345 678)"
                  aria-label="Phone number for online KRA service order"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                />
              </div>
              <input
                type="text"
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder={
                  selectedIds.includes('kra-email-change')
                    ? 'Optional: enter new email address, or return year...'
                    : 'Optional note: return year or instructions...'
                }
                aria-label="Additional KRA service order notes"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              />
              <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                Selected:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {selectedServices.length} {selectedServices.length === 1 ? 'service' : 'services'}
                </strong>{' '}
                · Total:{' '}
                <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                  KES {totalAmount.toLocaleString()}
                </strong>
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="px-4 sm:px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleOnlineOrder()}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-extrabold text-xs shadow-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'Submitting...'
                : selectedServices.length > 0
                ? `Place Online Order (${selectedServices.length})`
                : 'Select Service to Order Online'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleTrackWhatsApp}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/35 text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 fill-current" />
              <span>WhatsApp</span>
            </a>

            {onOpenAllServices && (
              <button
                type="button"
                onClick={() => {
                  const ctx = context;
                  setContext(null);
                  onOpenAllServices(ctx);
                }}
                className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
              >
                <span>All Services</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#F6821F]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setContext(null)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-200/75 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
