import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MessageCircle,
  RotateCcw,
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

interface PostVerifyKraServicesProps {
  context: VerifiedOrderContext;
  onOpenAllServices?: (context: VerifiedOrderContext) => void;
}

export const PostVerifyKraServices: React.FC<PostVerifyKraServicesProps> = ({
  context,
  onOpenAllServices,
}) => {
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

  const toggleService = (id: string) => {
    setErrorMsg(null);
    setConfirmedOrder(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const whatsappUrl = useMemo(
    () => buildWhatsAppOrderUrl(selectedServices, context, orderNote),
    [selectedServices, context, orderNote]
  );

  const handleSubmitOnlineOrder = async () => {
    setErrorMsg(null);
    setConfirmedOrder(null);

    if (selectedServices.length === 0) {
      setErrorMsg('Select at least one KRA service above before submitting.');
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Enter your phone number (e.g. 0712 345 678) to submit your online order.');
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
  };

  const notePlaceholder = selectedIds.includes('kra-email-change')
    ? 'Optional note: enter new email address, or return year...'
    : 'Optional note: return year or special instructions...';

  return (
    <div
      id="post-verify-kra-services"
      className="mt-5 rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-orange-50/95 via-amber-50/50 to-emerald-50/75 dark:from-slate-800/90 dark:via-slate-800/75 dark:to-emerald-950/30 border border-[#F6821F]/45 dark:border-[#F6821F]/40 shadow-sm space-y-3.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-[#F6821F] text-white shrink-0 shadow-xs mt-0.5">
            <Briefcase className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C75E0B] dark:text-orange-400">
              Next Step · Direct Online KRA e-Services
            </div>
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Order KRA Services Online for {context.pin}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              Need an Email Change, Certificate Reprint, Nil Returns, P9 Returns, or TCC? Select services below and place your order directly online.
            </p>
          </div>
        </div>

        {extraServices.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAllOptions((prev) => !prev)}
            className="self-start sm:self-auto min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{showAllOptions ? 'Fewer Options' : `All ${MWASH_KRA_SERVICES.length} Services`}</span>
            {showAllOptions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Service Toggle Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {visibleServices.map((svc: KraServiceItem) => {
          const isSelected = selectedIds.includes(svc.id);
          return (
            <button
              key={svc.id}
              type="button"
              id={`post-verify-service-${svc.id}`}
              onClick={() => toggleService(svc.id)}
              aria-pressed={isSelected}
              className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                isSelected
                  ? 'border-[#F6821F] bg-white dark:bg-slate-900 text-slate-900 dark:text-white ring-2 ring-[#F6821F]/30 shadow-xs'
                  : 'border-slate-200/90 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 hover:border-[#F6821F] hover:bg-white dark:hover:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-[#F6821F] border-[#F6821F] text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800'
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
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Online Order Confirmed!</strong> Ref: <strong className="font-mono">{confirmedOrder.orderId}</strong> ({confirmedOrder.phone})
            </span>
          </div>
          <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
            KES {confirmedOrder.totalKes.toLocaleString()}
          </span>
        </div>
      )}

      {/* Phone + Order Note + Submit Online Order */}
      <div className="space-y-2.5 pt-1">
        {selectedServices.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                inputMode="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Your Phone Number (e.g. 0712 345 678)"
                aria-label="Phone number for online KRA service order"
                className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              />
            </div>
            <input
              type="text"
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder={notePlaceholder}
              aria-label="Additional KRA service order notes"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
            {selectedServices.length > 0 ? (
              <span>
                Selected:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {selectedServices.length} {selectedServices.length === 1 ? 'service' : 'services'}
                </strong>{' '}
                · Total:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400 font-mono">
                  KES {totalAmount.toLocaleString()}
                </strong>
              </span>
            ) : (
              <span>
                PIN <strong className="font-mono text-slate-900 dark:text-white">{context.pin}</strong> ready for online ordering
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {selectedServices.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setOrderNote('');
                  setErrorMsg(null);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}

            {onOpenAllServices && (
              <button
                type="button"
                onClick={() => onOpenAllServices(context)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>All KRA Services</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#F6821F]" />
              </button>
            )}

            <button
              type="button"
              disabled={submitting}
              id="post-verify-online-order-btn"
              onClick={() => void handleSubmitOnlineOrder()}
              className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-extrabold text-xs shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>
                {submitting
                  ? 'Submitting...'
                  : selectedServices.length > 0
                  ? `Order Online (${selectedServices.length} · KES ${totalAmount.toLocaleString()})`
                  : 'Select Service to Order Online'}
              </span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              id="post-verify-whatsapp-order-btn"
              onClick={handleTrackWhatsApp}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 text-emerald-700 dark:text-emerald-400 border border-[#25D366]/35 font-bold text-xs transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 fill-current shrink-0" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
