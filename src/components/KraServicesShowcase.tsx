import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  MessageCircle,
  Search,
  ShieldCheck,
  Clock,
  MapPin,
  Check,
  X,
  Send,
  Phone,
  FileCheck2,
  AlertCircle,
} from 'lucide-react';
import {
  MWASH_KRA_SERVICES,
  WHATSAPP_NUMBER,
  buildWhatsAppOrderUrl,
} from '../utils/kraServiceCatalog';
import { recordKraServiceOrder } from '../services/authAndBilling';
import { KraServiceItem, SavedPinRecord, VerifiedOrderContext } from '../types';

export { MWASH_KRA_SERVICES, WHATSAPP_NUMBER, buildWhatsAppOrderUrl };
export type { KraServiceItem, VerifiedOrderContext };

interface KraServicesShowcaseProps {
  compact?: boolean;
  onViewAll?: () => void;
  initialOrderContext?: VerifiedOrderContext | null;
  savedPins?: SavedPinRecord[];
}

export const KraServicesShowcase: React.FC<KraServicesShowcaseProps> = ({
  compact = false,
  onViewAll,
  initialOrderContext = null,
  savedPins = [],
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [attachedPin, setAttachedPin] = useState<string>(initialOrderContext?.pin || '');
  const [attachedName, setAttachedName] = useState<string>(initialOrderContext?.taxpayerName || '');
  const [customerPhone, setCustomerPhone] = useState<string>(() => {
    try {
      return localStorage.getItem('kra_checker_last_mpesa_phone') || '';
    } catch {
      return '';
    }
  });
  const [orderNote, setOrderNote] = useState<string>('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<{
    orderId: string;
    services: KraServiceItem[];
    totalKes: number;
    phone: string;
    pin?: string;
  } | null>(null);

  const checkoutFormRef = useRef<HTMLDivElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialOrderContext?.pin) {
      setAttachedPin(initialOrderContext.pin);
      setAttachedName(initialOrderContext.taxpayerName || '');
    }
  }, [initialOrderContext?.pin, initialOrderContext?.taxpayerName]);

  const activeOrderContext = useMemo<VerifiedOrderContext | null>(() => {
    const cleanPin = attachedPin.trim().toUpperCase();
    if (!cleanPin && !attachedName.trim()) return null;
    if (cleanPin && initialOrderContext && initialOrderContext.pin.toUpperCase() === cleanPin) {
      return initialOrderContext;
    }
    const matchingSaved = cleanPin
      ? savedPins.find((p) => p.pin.toUpperCase() === cleanPin)
      : undefined;
    if (matchingSaved) {
      return {
        pin: matchingSaved.pin,
        taxpayerName: matchingSaved.name,
        idNumber: matchingSaved.idNumber,
        taxpayerType: matchingSaved.taxpayerType,
        status: matchingSaved.status,
        obligations: matchingSaved.obligations,
      };
    }
    return {
      pin: cleanPin,
      taxpayerName: attachedName.trim() || undefined,
    };
  }, [attachedPin, attachedName, initialOrderContext, savedPins]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(MWASH_KRA_SERVICES.map((svc) => svc.category)))],
    []
  );

  const filteredServices = useMemo(() => {
    const base = MWASH_KRA_SERVICES;
    return base.filter((svc) => {
      if (!compact && selectedCategory !== 'All' && svc.category !== selectedCategory) {
        return false;
      }
      if (!compact && searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        return (
          svc.title.toLowerCase().includes(q) ||
          svc.description.toLowerCase().includes(q) ||
          svc.category.toLowerCase().includes(q) ||
          svc.requirements.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [compact, selectedCategory, searchTerm]);

  const selectedServices = useMemo(
    () => MWASH_KRA_SERVICES.filter((svc) => selectedServiceIds.includes(svc.id)),
    [selectedServiceIds]
  );

  const selectedTotal = useMemo(
    () => selectedServices.reduce((sum, svc) => sum + (svc.priceAmount || 0), 0),
    [selectedServices]
  );

  const toggleServiceSelection = (id: string) => {
    setSubmittedOrder(null);
    setSubmitError(null);
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const submitOnlineOrder = async (servicesToOrder: KraServiceItem[]) => {
    setSubmitError(null);
    setSubmittedOrder(null);

    const list = servicesToOrder.length > 0 ? servicesToOrder : selectedServices;
    if (list.length === 0) {
      setSubmitError('Select at least one KRA service below before placing an online order.');
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setSubmitError('Enter your phone number (e.g. 0712 345 678) so we can contact you and deliver your documents.');
      phoneInputRef.current?.focus();
      checkoutFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordKraServiceOrder({
        services: list.map((svc) => ({
          id: svc.id,
          title: svc.title,
          shortLabel: svc.shortLabel,
          priceAmount: svc.priceAmount,
        })),
        source: 'services_portal',
        orderChannel: 'online',
        customerPhone: cleanPhone,
        customerName: attachedName.trim() || activeOrderContext?.taxpayerName || undefined,
        pin: activeOrderContext?.pin || undefined,
        taxpayerName: activeOrderContext?.taxpayerName || undefined,
        idNumber: activeOrderContext?.idNumber || undefined,
        note: orderNote.trim() || undefined,
      });

      if (!res.ok) {
        setSubmitError(res.message || 'Unable to place online order. Please check your phone number.');
        return;
      }

      const totalKes = list.reduce((sum, s) => sum + (s.priceAmount || 0), 0);
      setSubmittedOrder({
        orderId: res.orderId || `ORD-${Date.now()}`,
        services: list,
        totalKes,
        phone: cleanPhone,
        pin: activeOrderContext?.pin || undefined,
      });
      setSelectedServiceIds([]);
      setOrderNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCardOrderOnline = (service: KraServiceItem) => {
    if (compact && onViewAll) {
      onViewAll();
      return;
    }
    setSubmittedOrder(null);
    setSubmitError(null);
    if (!selectedServiceIds.includes(service.id)) {
      setSelectedServiceIds((prev) => [...prev, service.id]);
    }
    if (customerPhone.replace(/\D/g, '').length >= 9) {
      void submitOnlineOrder([service]);
    } else {
      checkoutFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => phoneInputRef.current?.focus(), 220);
    }
  };

  const handleTrackWhatsApp = (servicesToRecord: KraServiceItem[]) => {
    void recordKraServiceOrder({
      services: servicesToRecord.map((svc) => ({
        id: svc.id,
        title: svc.title,
        shortLabel: svc.shortLabel,
        priceAmount: svc.priceAmount,
      })),
      source: 'services_portal',
      orderChannel: 'whatsapp',
      customerPhone: customerPhone.trim() || undefined,
      pin: activeOrderContext?.pin || undefined,
      taxpayerName: activeOrderContext?.taxpayerName || undefined,
      idNumber: activeOrderContext?.idNumber || undefined,
      note: orderNote.trim() || undefined,
    });
  };

  return (
    <section className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 md:p-6 shadow-sm border border-slate-200 dark:border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>In-App KRA e-Services &amp; Online Ordering</span>
              </div>
              {compact ? (
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                  Order KRA Services Online
                </h2>
              ) : (
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                  All KRA e-Services ({MWASH_KRA_SERVICES.length} Services)
                </h1>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                PIN certificate reprint, iTax email &amp; phone change, nil &amp; P9 returns, and TCC — select services and submit your order directly online.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {compact && onViewAll ? (
              <button
                type="button"
                onClick={onViewAll}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Order Online ({MWASH_KRA_SERVICES.length} Services)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  checkoutFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  phoneInputRef.current?.focus();
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Online Order Form</span>
              </button>
            )}

            <a
              href={buildWhatsAppOrderUrl(selectedServices, activeOrderContext, orderNote)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleTrackWhatsApp(selectedServices)}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs shadow-xs transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 fill-current" />
              <span>WhatsApp Desk</span>
            </a>
          </div>
        </div>

        {/* Operating hours & location strip */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#F6821F]" />
            <span>Mon – Sun: 8:00 AM – 9:30 PM EAT</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#F6821F]" />
            <span>Nairobi, Kenya (Serving Nationwide)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Direct Online Ordering · Support: +254 707 637 143</span>
          </span>
        </div>

        {/* Online Order Form (Full Services Portal) */}
        {!compact && (
          <div
            ref={checkoutFormRef}
            className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label
                  htmlFor="services-customer-phone-input"
                  className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Your Phone Number * (For Updates &amp; Delivery)
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={phoneInputRef}
                    id="services-customer-phone-input"
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 0712 345 678"
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="services-attached-pin-input"
                  className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  KRA PIN (Optional)
                </label>
                <div className="relative">
                  <input
                    id="services-attached-pin-input"
                    type="text"
                    value={attachedPin}
                    onChange={(e) => setAttachedPin(e.target.value.toUpperCase())}
                    placeholder="e.g. A012345678Z"
                    maxLength={11}
                    className="w-full px-3 py-2 pr-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white uppercase focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                  />
                  {attachedPin && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttachedPin('');
                        setAttachedName('');
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Clear attached PIN"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="services-attached-name-input"
                  className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Taxpayer / Your Name
                </label>
                <input
                  id="services-attached-name-input"
                  type="text"
                  value={attachedName}
                  onChange={(e) => setAttachedName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                />
              </div>

              <div>
                <label
                  htmlFor="services-order-note-input"
                  className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Instructions (New Email / Year / ID)
                </label>
                <input
                  id="services-order-note-input"
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="e.g. New email or 2025 Nil Return"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                />
              </div>
            </div>

            {savedPins.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">Saved PINs:</span>
                {savedPins.slice(0, 5).map((item) => (
                  <button
                    key={item.pin}
                    type="button"
                    onClick={() => {
                      setAttachedPin(item.pin);
                      setAttachedName(item.name);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-mono font-bold border transition-colors cursor-pointer ${
                      attachedPin.toUpperCase() === item.pin.toUpperCase()
                        ? 'bg-[#F6821F] border-[#F6821F] text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#F6821F]'
                    }`}
                  >
                    {item.pin}
                  </button>
                ))}
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {submittedOrder && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-emerald-600" />
                    <span>Online Order Submitted! Ref: {submittedOrder.orderId}</span>
                  </div>
                  <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    KES {submittedOrder.totalKes.toLocaleString()}
                  </span>
                </div>
                <p className="text-emerald-800 dark:text-emerald-300">
                  Services: <strong>{submittedOrder.services.map((s) => s.shortLabel).join(', ')}</strong>
                  {submittedOrder.pin ? ` · PIN: ${submittedOrder.pin}` : ''} · Contact:{' '}
                  <strong className="font-mono">{submittedOrder.phone}</strong>. Our KRA desk has received your order and will reach out shortly.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={buildWhatsAppOrderUrl(
                      submittedOrder.services,
                      submittedOrder.pin ? { pin: submittedOrder.pin } : activeOrderContext,
                      `Order Ref: ${submittedOrder.orderId} | Phone: ${submittedOrder.phone}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold"
                  >
                    <MessageCircle className="w-3.5 h-3.5 fill-current" />
                    <span>Send Ref on WhatsApp (Optional)</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setSubmittedOrder(null)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {selectedServices.length > 0 && (
              <div className="p-3 rounded-xl bg-orange-50/85 dark:bg-orange-950/25 border border-[#F6821F]/40 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="text-slate-900 dark:text-slate-100 tabular-nums">
                  <strong>
                    {selectedServices.length} {selectedServices.length === 1 ? 'Service' : 'Services'} Selected
                  </strong>
                  {' · '}
                  Total: <strong className="font-mono text-emerald-700 dark:text-emerald-400">KES {selectedTotal.toLocaleString()}</strong>
                  {activeOrderContext?.pin && (
                    <>
                      {' · '}
                      PIN: <strong className="font-mono">{activeOrderContext.pin}</strong>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedServiceIds([])}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitOnlineOrder(selectedServices)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-extrabold shadow-xs transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Submitting...' : 'Place Online Order'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Filters for Full Showcase */}
        {!compact && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#F6821F] text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search KRA services..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Services Grid */}
      {filteredServices.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
          No matching services found. Clear your search filter to view all KRA services.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {filteredServices.map((service) => {
            const isSelected = !compact && selectedServiceIds.includes(service.id);
            return (
              <article
                key={service.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border shadow-xs transition-all flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'border-[#F6821F] ring-1 ring-[#F6821F]/25'
                    : 'border-slate-200 dark:border-slate-800 hover:border-[#F6821F]/60'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2 text-xs">
                    <span className="font-bold uppercase tracking-wider text-[11px] text-[#F6821F]">
                      {service.category}
                    </span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                      {service.price}
                    </span>
                  </div>

                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {service.title}
                  </h3>

                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                    {service.description}
                  </p>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Turnaround:</strong> {service.turnaround}
                    </div>
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Required:</strong> {service.requirements}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {!compact && (
                    <button
                      type="button"
                      onClick={() => toggleServiceSelection(service.id)}
                      className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#F6821F] border-[#F6821F] text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#F6821F]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{isSelected ? 'Added' : 'Select'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleCardOrderOnline(service)}
                    id={`online-order-${service.id}`}
                    className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>Order Online ({service.price})</span>
                  </button>

                  <a
                    href={buildWhatsAppOrderUrl(service, activeOrderContext, orderNote)}
                    target="_blank"
                    rel="noopener noreferrer"
                    id={`whatsapp-order-${service.id}`}
                    onClick={() => handleTrackWhatsApp([service])}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 text-emerald-700 dark:text-emerald-400 border border-[#25D366]/30 font-bold text-xs transition-colors whitespace-nowrap"
                    title={`Order ${service.title} via WhatsApp`}
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
