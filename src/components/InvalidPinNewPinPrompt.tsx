import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  MessageCircle,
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

interface InvalidPinNewPinPromptProps {
  checkedPin?: string;
  checkedId?: string;
  reason?: string;
  onOpenAllServices?: (context: VerifiedOrderContext) => void;
}

export const InvalidPinNewPinPrompt: React.FC<InvalidPinNewPinPromptProps> = ({
  checkedPin,
  checkedId,
  reason,
  onOpenAllServices,
}) => {
  const promptServices = useMemo<KraServiceItem[]>(() => {
    const retrieval = MWASH_KRA_SERVICES.find((s) => s.id === 'kra-pin-retrieval');
    const emailChange = MWASH_KRA_SERVICES.find((s) => s.id === 'kra-email-change');
    const list = [retrieval, emailChange].filter((s): s is KraServiceItem => Boolean(s));
    return list.length > 0 ? list : MWASH_KRA_SERVICES.slice(0, 2);
  }, []);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    promptServices[0] ? [promptServices[0].id] : []
  );
  const [customerPhone, setCustomerPhone] = useState<string>(() => {
    try {
      return localStorage.getItem('kra_checker_last_mpesa_phone') || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);

  const cleanPin = (checkedPin || '').trim().toUpperCase();
  const cleanId = (checkedId || '').trim();

  const selectedServices = useMemo(
    () => promptServices.filter((svc) => selectedIds.includes(svc.id)),
    [promptServices, selectedIds]
  );

  const totalAmount = useMemo(
    () => selectedServices.reduce((sum, svc) => sum + (svc.priceAmount || 0), 0),
    [selectedServices]
  );

  const orderContext = useMemo<VerifiedOrderContext>(
    () => ({
      pin: cleanPin,
      idNumber: cleanId || undefined,
      status: reason
        ? `Invalid / Not Found (${reason}) — KRA Support Request`
        : 'Invalid / Not Found — KRA Support Request',
    }),
    [cleanPin, cleanId, reason]
  );

  const whatsappUrl = useMemo(
    () => buildWhatsAppOrderUrl(selectedServices, orderContext, note),
    [selectedServices, orderContext, note]
  );

  const toggleService = (id: string) => {
    setErrorMsg(null);
    setConfirmedOrderId(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmitOnlineOrder = async () => {
    setErrorMsg(null);
    setConfirmedOrderId(null);

    if (selectedServices.length === 0) {
      setErrorMsg('Select at least one service above before submitting.');
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Enter your phone number (e.g. 0712 345 678) so we can assist you.');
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
        source: 'invalid_pin_prompt',
        orderChannel: 'online',
        customerPhone: cleanPhone,
        pin: cleanPin || undefined,
        idNumber: cleanId || undefined,
        note: note.trim() || reason || undefined,
      });

      if (!res.ok) {
        setErrorMsg(res.message || 'Unable to submit online order.');
        return;
      }

      setConfirmedOrderId(res.orderId || `ORD-${Date.now()}`);
      setNote('');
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
      source: 'invalid_pin_prompt',
      orderChannel: 'whatsapp',
      customerPhone: customerPhone.trim() || undefined,
      pin: cleanPin || undefined,
      idNumber: cleanId || undefined,
      note: note.trim() || reason || undefined,
    });
  };

  return (
    <div
      id="invalid-pin-new-pin-prompt"
      className="mt-3 rounded-xl p-4 bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/70 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-[#F6821F] text-white shrink-0 mt-0.5">
            <Briefcase className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Need Help Retrieving or Updating Your KRA PIN Details?
            </h4>
            <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
              {cleanPin
                ? `PIN ${cleanPin} returned invalid or inactive. Order a PIN Certificate Reprint or iTax Email/Phone Update online below.`
                : cleanId
                ? `No KRA PIN was returned for ID ${cleanId}. Order a PIN Certificate Reprint or iTax Email/Phone Update online below.`
                : 'Order a KRA PIN Certificate Reprint or iTax Email/Phone Update directly online below.'}
            </p>
          </div>
        </div>

        {selectedServices.length > 0 && (
          <span className="self-start text-xs font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
            KSh {totalAmount.toLocaleString()}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {promptServices.map((svc) => {
          const isSelected = selectedIds.includes(svc.id);
          return (
            <button
              key={svc.id}
              type="button"
              onClick={() => toggleService(svc.id)}
              aria-pressed={isSelected}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                isSelected
                  ? 'border-[#F6821F] bg-white dark:bg-slate-900 text-slate-900 dark:text-white ring-2 ring-[#F6821F]/30'
                  : 'border-amber-200/80 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200 hover:border-[#F6821F]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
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

      {confirmedOrderId && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Service Order Submitted!</strong> Ref:{' '}
            <strong className="font-mono">{confirmedOrderId}</strong>. We will contact{' '}
            <strong className="font-mono">{customerPhone}</strong> shortly.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="relative">
          <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="tel"
            inputMode="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Your Phone Number (e.g. 0712 345 678)"
            aria-label="Phone number for KRA service order"
            className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
          />
        </div>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional: National ID number, email, or instructions..."
          aria-label="Details for KRA service order"
          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={submitting}
          id="order-new-kra-pin-online-btn"
          onClick={() => void handleSubmitOnlineOrder()}
          className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-extrabold text-xs shadow-xs transition-colors whitespace-nowrap cursor-pointer"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span>
            {submitting
              ? 'Submitting...'
              : selectedServices.length > 0
              ? `Order Online (KSh ${totalAmount.toLocaleString()})`
              : 'Select Service to Order Online'}
          </span>
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          id="order-new-kra-pin-whatsapp-btn"
          onClick={handleTrackWhatsApp}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/35 text-emerald-700 dark:text-emerald-400 font-bold text-xs transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4 fill-current shrink-0" />
          <span>WhatsApp</span>
        </a>

        {onOpenAllServices && (
          <button
            type="button"
            onClick={() => onOpenAllServices(orderContext)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-amber-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Briefcase className="w-3.5 h-3.5 text-[#F6821F]" />
            <span>All KRA Services</span>
          </button>
        )}
      </div>
    </div>
  );
};
