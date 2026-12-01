import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Receipt,
  Sparkles,
  Smartphone,
  Mail,
  Layers,
  Phone,
  ChevronDown,
  ChevronUp,
  LogIn,
} from 'lucide-react';
import {
  AuthUser,
  BulkPricingTier,
  CreditsSummary,
  PaymentTransaction,
  PublicAuthConfig,
  SingleCheckPack,
} from '../types';
import {
  DEFAULT_SINGLE_CHECK_PACKS,
  DEFAULT_BULK_TIERS,
  initiateDirectMpesaStkPush,
  initializePaystackPayment,
  verifyPaystackPayment,
  fetchPaymentHistory,
  setStoredSessionToken,
} from '../services/authAndBilling';

interface PaystackModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser | null;
  credits: CreditsSummary | null;
  config: PublicAuthConfig | null;
  initialBulkTierId?: BulkPricingTier['id'] | null;
  initialSingleChecks?: number | null;
  onCreditsUpdated: (credits: CreditsSummary, transactions?: PaymentTransaction[]) => void;
  onSessionCreated: (user: AuthUser, credits: CreditsSummary) => void;
  onOpenAuth?: () => void;
}

const DEFAULT_SKIP_LOGIN_EMAIL = 'guest@krachecker.mwashcyber.co.ke';
const LAST_MPESA_PHONE_KEY = 'kra_checker_last_mpesa_phone';

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const PaystackModal: React.FC<PaystackModalProps> = ({
  isOpen,
  onClose,
  user,
  credits,
  config,
  initialBulkTierId = null,
  initialSingleChecks = null,
  onCreditsUpdated,
  onSessionCreated,
  onOpenAuth,
}) => {
  const singlePacks: SingleCheckPack[] = config?.pricing?.singlePacks?.length
    ? config.pricing.singlePacks
    : DEFAULT_SINGLE_CHECK_PACKS;
  const bulkTiers = config?.pricing?.bulkTiers?.length ? config.pricing.bulkTiers : DEFAULT_BULK_TIERS;

  const minChecks = config?.pricing?.minChecks ?? 2;
  const minAmountKes = config?.pricing?.minAmountKes ?? 20;
  const bonusMinKes =
    credits?.firstPurchaseBonusMinKes ?? config?.pricing?.firstPurchaseBonusMinKes ?? 50;

  const [packCategory, setPackCategory] = useState<'single' | 'bulk'>(
    initialBulkTierId ? 'bulk' : 'single'
  );
  const [selectedPackId, setSelectedPackId] = useState<SingleCheckPack['id']>(
    singlePacks.find((p) => p.checks === initialSingleChecks)?.id || singlePacks[0].id
  );
  const [selectedBulkTierId, setSelectedBulkTierId] = useState<BulkPricingTier['id']>(
    initialBulkTierId || bulkTiers[0].id
  );
  const [mpesaPhone, setMpesaPhone] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_MPESA_PHONE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showCardFallback, setShowCardFallback] = useState(false);
  const [guestEmail, setGuestEmail] = useState<string>(DEFAULT_SKIP_LOGIN_EMAIL);
  const [activeTab, setActiveTab] = useState<'buy' | 'history'>('buy');
  const [checkoutStep, setCheckoutStep] = useState<'select' | 'phone'>(() =>
    initialBulkTierId || initialSingleChecks ? 'phone' : 'select'
  );
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stkPending, setStkPending] = useState<{
    reference: string;
    phone: string;
    amountKes: number;
    checksCount: number;
    displayText: string;
    pollCount: number;
  } | null>(null);

  const [pendingCardTx, setPendingCardTx] = useState<{
    reference: string;
    authorization_url: string;
    amountKes: number;
    checksCount: number;
  } | null>(null);

  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const pollingRef = useRef<number | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const mpesaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialBulkTierId) {
      setPackCategory('bulk');
      setSelectedBulkTierId(initialBulkTierId);
      setActiveTab('buy');
      setCheckoutStep('phone');
    } else if (initialSingleChecks) {
      const matchedPack = singlePacks.find((p) => p.checks === initialSingleChecks);
      if (matchedPack) {
        setPackCategory('single');
        setSelectedPackId(matchedPack.id);
        setActiveTab('buy');
        setCheckoutStep('phone');
      } else {
        setCheckoutStep('select');
      }
    } else if (!stkPending && !pendingCardTx) {
      setCheckoutStep('select');
    }
  }, [isOpen, initialBulkTierId, initialSingleChecks, singlePacks]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'buy' || checkoutStep !== 'phone' || stkPending || pendingCardTx) {
      return;
    }
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
    const timer = window.setTimeout(() => {
      mpesaInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, activeTab, checkoutStep, stkPending, pendingCardTx]);

  useEffect(() => {
    if (!isOpen || !user) return;
    fetchPaymentHistory()
      .then((data) => {
        setTransactions(data.transactions || []);
        if (data.credits) onCreditsUpdated(data.credits, data.transactions);
      })
      .catch(() => {});
  }, [isOpen, user?.sub]);

  const handlePaymentConfirmed = useCallback(
    (res: {
      _sessionToken?: string;
      guestToken?: string;
      user?: AuthUser | null;
      credits?: CreditsSummary | null;
      checksAdded?: number;
      bonusFreeChecksAwarded?: number;
    }, fallbackChecksCount: number) => {
      if (res._sessionToken || res.guestToken) {
        setStoredSessionToken(res._sessionToken || res.guestToken || null);
      }
      if (res.user && res.credits) {
        onSessionCreated(res.user, res.credits);
      } else if (res.credits) {
        onCreditsUpdated(res.credits);
      }
      const paidAdded = res.checksAdded || fallbackChecksCount;
      const bonusAwarded = Number(res.bonusFreeChecksAwarded || 0);
      setSuccessNotice(
        bonusAwarded > 0
          ? `M-Pesa payment confirmed! +${paidAdded} paid check(s) + ${bonusAwarded} FREE bonus checks unlocked on your account.`
          : `M-Pesa payment confirmed! +${paidAdded} check(s) added to your account.`
      );
      setStkPending(null);
      setPendingCardTx(null);
      setCheckoutStep('select');
      fetchPaymentHistory()
        .then((d) => {
          setTransactions(d.transactions || []);
          if (d.credits) onCreditsUpdated(d.credits, d.transactions);
        })
        .catch(() => {});
    },
    [onCreditsUpdated, onSessionCreated]
  );

  // Automatic polling while M-Pesa STK prompt is active
  useEffect(() => {
    if (!isOpen || !stkPending) {
      if (pollingRef.current) {
        window.clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const checkStkStatus = async () => {
      if (cancelled) return;
      try {
        const res = await verifyPaystackPayment(stkPending.reference, { allowPending: true });
        if (cancelled) return;
        if (res.ok) {
          handlePaymentConfirmed(res, stkPending.checksCount);
          return;
        }
        setStkPending((prev) =>
          prev
            ? {
                ...prev,
                pollCount: prev.pollCount + 1,
                displayText: res.message || prev.displayText,
              }
            : null
        );
      } catch (err: any) {
        if (cancelled) return;
        const statusStr = String(err?.status || '').toLowerCase();
        if (statusStr === 'failed' || statusStr === 'abandoned' || statusStr === 'reversed') {
          setError(err.message || 'M-Pesa STK payment was cancelled or failed. You can try again.');
          setStkPending(null);
        }
      }
    };

    const timer = window.setInterval(() => {
      void checkStkStatus();
    }, 3500);
    pollingRef.current = timer;

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      pollingRef.current = null;
    };
  }, [isOpen, stkPending?.reference, handlePaymentConfirmed]);

  if (!isOpen) return null;

  const activeSinglePack = singlePacks.find((p) => p.id === selectedPackId) || singlePacks[0];
  const activeBulkTier = bulkTiers.find((t) => t.id === selectedBulkTierId) || bulkTiers[0];
  const totalKes =
    packCategory === 'bulk' ? activeBulkTier.amountKes : activeSinglePack.amountKes;
  const totalChecksCount =
    packCategory === 'bulk' ? activeBulkTier.checksGranted : activeSinglePack.checks;
  const totalChecksLabel =
    packCategory === 'bulk'
      ? `${activeBulkTier.label} (${activeBulkTier.checksGranted} Checks)`
      : `${activeSinglePack.checks} Checks`;
  const selectedPackageSublabel =
    packCategory === 'bulk' ? activeBulkTier.label : activeSinglePack.label;
  const selectedPerCheckKes = (totalKes / Math.max(1, totalChecksCount))
    .toFixed(2)
    .replace(/\.00$/, '');
  const bonusPending = Boolean(credits?.firstPurchaseFreeBonusPending);
  const isGuestEligible = Boolean(credits?.guestEligibleForFirstPurchaseBonus);
  const showFirstPurchasePromo =
    !user || bonusPending || (Boolean(user?.isGuest) && !isGuestEligible);
  const selectedQualifiesForBonus =
    totalKes >= bonusMinKes && (!user || bonusPending || (Boolean(user?.isGuest) && !isGuestEligible));

  const handleSelectSinglePack = (packId: SingleCheckPack['id']) => {
    setPackCategory('single');
    setSelectedPackId(packId);
    setError(null);
    setSuccessNotice(null);
    setShowCardFallback(false);
    setCheckoutStep('phone');
  };

  const handleSelectBulkTier = (tierId: BulkPricingTier['id']) => {
    setPackCategory('bulk');
    setSelectedBulkTierId(tierId);
    setError(null);
    setSuccessNotice(null);
    setShowCardFallback(false);
    setCheckoutStep('phone');
  };

  const handleCancelCheckoutForm = () => {
    setStkPending(null);
    setPendingCardTx(null);
    setShowCardFallback(false);
    setError(null);
    setCheckoutStep('select');
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
  };

  const handleSendStkPush = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    const cleanPhone = mpesaPhone.trim();
    if (!cleanPhone) {
      setError('Enter your M-Pesa phone number (e.g. 0712 345 678 or 0112 345 678).');
      mpesaInputRef.current?.focus();
      return;
    }

    try {
      localStorage.setItem(LAST_MPESA_PHONE_KEY, cleanPhone);
    } catch {
      // Ignore storage error
    }

    setLoading(true);
    try {
      const data = await initiateDirectMpesaStkPush({
        phoneNumber: cleanPhone,
        checksCount: totalChecksCount,
        bulkTierId: packCategory === 'bulk' ? activeBulkTier.id : undefined,
        packId: packCategory === 'single' ? activeSinglePack.id : undefined,
      });

      if (data.paid) {
        handlePaymentConfirmed(data, data.checksCount);
      } else {
        setStkPending({
          reference: data.reference,
          phone: data.phone,
          amountKes: data.amountKes,
          checksCount: data.checksCount,
          displayText: data.displayText,
          pollCount: 0,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Unable to send M-Pesa STK prompt. Please check your number.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartCardFallback = async () => {
    setError(null);
    setSuccessNotice(null);

    let effectiveEmail: string | undefined;
    if (!user) {
      const cleanEmail = guestEmail.trim() || DEFAULT_SKIP_LOGIN_EMAIL;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address for the Paystack card receipt.');
        return;
      }
      effectiveEmail = cleanEmail;
    }

    setLoading(true);
    try {
      const data = await initializePaystackPayment(
        totalChecksCount,
        effectiveEmail,
        packCategory === 'bulk' ? activeBulkTier.id : undefined,
        packCategory === 'single' ? activeSinglePack.id : undefined
      );

      if (!isRunningInIframe()) {
        window.location.assign(data.authorization_url);
        return;
      }

      setPendingCardTx({
        reference: data.reference,
        authorization_url: data.authorization_url,
        amountKes: data.amountKes,
        checksCount: data.checksCount,
      });
      setLoading(false);
    } catch (err: any) {
      setError(err.message || 'Failed to initialize card checkout.');
      setLoading(false);
    }
  };

  const handleManualVerify = async (reference: string, expectedChecks: number) => {
    setVerifying(true);
    setError(null);

    try {
      const res = await verifyPaystackPayment(reference, { allowPending: true });
      if (res.ok) {
        handlePaymentConfirmed(res, expectedChecks);
      } else if (res.pending) {
        setError(
          res.message ||
            'M-Pesa prompt is still awaiting PIN entry on your phone. Approve the prompt and wait a moment.'
        );
      }
    } catch (err: any) {
      setError(err.message || 'Payment not confirmed yet. Complete the M-Pesa prompt and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const isLocked = Boolean(stkPending || pendingCardTx);
  const showPhoneFormStep = checkoutStep === 'phone' || Boolean(stkPending) || Boolean(pendingCardTx);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#16A34A] via-[#0F9D58] to-[#0BA4DB] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/15 border border-white/20">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold leading-tight">
                {user ? 'Direct M-Pesa STK Top-Up' : 'Instant M-Pesa Check Pass'}
              </h3>
              <p className="text-xs text-white/90">
                {showPhoneFormStep
                  ? 'Enter your M-Pesa phone number to receive an instant STK prompt'
                  : 'Tap a package below to enter your M-Pesa phone number'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/20 hover:bg-black/30 text-white transition-colors cursor-pointer"
            aria-label="Close payment modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-5 pt-2 gap-3 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('buy')}
            className={`px-3 py-2 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'buy'
                ? 'border-[#16A34A] text-[#16A34A] dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Buy Checks &amp; Bulk Packs
          </button>
          {user && (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-2 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'history'
                  ? 'border-[#16A34A] text-[#16A34A] dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Receipts ({transactions.length})</span>
            </button>
          )}
        </div>

        <div ref={modalBodyRef} className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Current Balance Strip */}
          {user && credits && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.isGuest ? 'Guest Pass' : 'Account'}:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {user.isGuest ? user.name || 'Paid Guest Pass' : user.email}
                  </strong>
                </div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {credits.totalRemaining} Check{credits.totalRemaining === 1 ? '' : 's'} Remaining
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-500 dark:text-slate-400 font-mono shrink-0">
                {!user.isGuest && (
                  <div>
                    {bonusPending
                      ? `+10 Free @ KSh ${bonusMinKes}+`
                      : `Free: ${credits.freeChecksRemaining}/${credits.freeAllowance}`}
                  </div>
                )}
                <div>Paid: {credits.paidChecksRemaining}</div>
              </div>
            </div>
          )}

          {user?.isGuest && onOpenAuth && !successNotice && (
            <div className="p-3.5 rounded-xl bg-orange-50/90 dark:bg-orange-950/35 border border-orange-200 dark:border-orange-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white text-xs">
                  {isGuestEligible
                    ? 'Add Your Guest Checks to +10 Free Checks'
                    : 'Save Your Guest Checks & Unlock +10 Free'}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {isGuestEligible ? (
                    <>
                      Log in as a customer to keep your{' '}
                      <strong>{credits?.paidChecksRemaining ?? 0} paid check(s)</strong> and unlock{' '}
                      <strong>+10 free checks</strong> ({(credits?.paidChecksRemaining ?? 0) + 10} total).
                    </>
                  ) : (
                    <>
                      Keep your <strong>{credits?.paidChecksRemaining ?? 0} paid check(s)</strong> on a customer account. New accounts unlock <strong>+10 free checks</strong> on their first purchase from KSh {bonusMinKes}.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                id="paystack-guest-upgrade-btn"
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm shrink-0 cursor-pointer transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  {(credits?.paidChecksRemaining ?? 0) > 0 && isGuestEligible
                    ? `Combine ${credits?.paidChecksRemaining} + 10 Free · Login`
                    : (credits?.paidChecksRemaining ?? 0) > 0
                    ? `Save ${credits?.paidChecksRemaining} Check(s) · Login`
                    : 'Login / Account'}
                </span>
              </button>
            </div>
          )}

          {successNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-500 mt-0.5" />
              <div className="space-y-2 flex-1">
                <div className="font-bold">{successNotice}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Return to KRA PIN Checker &rarr;
                  </button>
                  {user?.isGuest && onOpenAuth && (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      id="paystack-postpay-guest-upgrade-btn"
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>
                        {isGuestEligible
                          ? `Add ${credits?.paidChecksRemaining ?? 0} to +10 Free · Login (${(credits?.paidChecksRemaining ?? 0) + 10} Total)`
                          : `Save ${credits?.paidChecksRemaining ?? 0} Check(s) · Login`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <div>{error}</div>
            </div>
          )}

          {activeTab === 'buy' ? (
            <>
              {config && !config.paystackConfigured && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs space-y-1">
                  <div className="font-bold text-amber-900 dark:text-amber-200">
                    Paystack Secret Key Required
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Configure <code className="font-mono font-bold">PAYSTACK_SECRET_KEY</code> on the server to process live KES M-Pesa STK Push payments.
                  </p>
                </div>
              )}

              {!showPhoneFormStep ? (
                <>
                  {showFirstPurchasePromo && (
                    <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                      <Sparkles className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                      <div>
                        <strong>New Accounts Bonus:</strong> Your first purchase from{' '}
                        <strong>KSh {bonusMinKes}</strong> automatically unlocks{' '}
                        <strong>+10 Free Checks</strong> (e.g. KSh 50 gives 6 paid + 10 free = 16 checks).
                      </div>
                    </div>
                  )}

                  {/* Step 1: Select Package */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => setPackCategory('single')}
                      className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        packCategory === 'single'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Check Packs (2–250)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => setPackCategory('bulk')}
                      className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        packCategory === 'bulk'
                          ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Bulk Pricing (Up to 1,000)</span>
                    </button>
                  </div>

                  {packCategory === 'single' ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {singlePacks.map((opt) => {
                          const isSelected = selectedPackId === opt.id;
                          const perCheck = (opt.amountKes / opt.checks).toFixed(2).replace(/\.00$/, '');
                          const qualifiesBonus = showFirstPurchasePromo && opt.amountKes >= bonusMinKes;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isLocked}
                              onClick={() => handleSelectSinglePack(opt.id)}
                              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer relative ${
                                isSelected
                                  ? 'border-[#16A34A] bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-[#16A34A]/25'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-[#16A34A]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                                  {opt.checks} Checks
                                </span>
                                {opt.badge && (
                                  <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                                KSh {opt.amountKes.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                {opt.label} &middot; KSh {perCheck}/chk
                              </div>
                              {qualifiesBonus && (
                                <div className="text-[10px] font-bold text-[#F6821F] mt-1">
                                  +10 Free Bonus (1st buy)
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => {
                          setPackCategory('bulk');
                          setSelectedBulkTierId(bulkTiers[0].id);
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200/80 dark:border-orange-900/50 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#F6821F] flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <span>Processing 50–1,000 IDs in one CSV batch? Switch to Bulk Pricing</span>
                        <span className="font-bold text-[#F6821F]">From KSh 250 &rarr;</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {bulkTiers.map((tier) => {
                        const isSelected = selectedBulkTierId === tier.id;
                        const perCheck = (tier.amountKes / tier.checksGranted)
                          .toFixed(2)
                          .replace(/\.00$/, '');
                        const qualifiesBonus = showFirstPurchasePromo && tier.amountKes >= bonusMinKes;
                        return (
                          <button
                            key={tier.id}
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleSelectBulkTier(tier.id)}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-[#F6821F] bg-orange-50/70 dark:bg-orange-950/30 ring-1 ring-[#F6821F]/25'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-[#F6821F]'
                            }`}
                          >
                            <div className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                              {tier.checksGranted.toLocaleString()} Checks
                            </div>
                            <div className="text-base font-black text-[#F6821F] tabular-nums">
                              KSh {tier.amountKes.toLocaleString()}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {tier.label} &middot; KSh {perCheck}/check
                            </div>
                            {qualifiesBonus && (
                              <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                                +10 Free Bonus (1st buy)
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-center text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    Select any package above to enter your M-Pesa number &middot; Minimum: KSh {minAmountKes} ({minChecks} checks).
                  </div>
                </>
              ) : stkPending ? (
                /* Active M-Pesa STK Push Waiting Card */
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2 text-sm">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>M-Pesa STK Prompt Sent</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {stkPending.reference}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90 leading-relaxed">
                    {stkPending.displayText}
                  </p>
                  <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/70 dark:border-emerald-900/60 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">
                      Phone: <strong className="font-mono text-slate-900 dark:text-white">{stkPending.phone}</strong>
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      KSh {stkPending.amountKes.toLocaleString()} ({stkPending.checksCount} checks)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleManualVerify(stkPending.reference, stkPending.checksCount)}
                      disabled={verifying}
                      className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                      <span>{verifying ? 'Checking M-Pesa...' : 'Confirm M-Pesa Payment'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStkPending(null);
                        setError(null);
                      }}
                      className="min-h-[44px] py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                    >
                      Change Phone
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelCheckoutForm}
                      className="min-h-[44px] py-2.5 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 text-center">
                    Auto-checking every few seconds — credits unlock immediately once you enter your M-Pesa PIN.
                  </div>
                </div>
              ) : pendingCardTx ? (
                <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#0BA4DB]" />
                      <span>Card / Bank Checkout Ready</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {pendingCardTx.reference}
                    </span>
                  </div>
                  <p className="text-[11px] text-sky-800 dark:text-sky-300">
                    Complete payment of <strong>KSh {pendingCardTx.amountKes.toLocaleString()}</strong> for{' '}
                    <strong>{pendingCardTx.checksCount} check(s)</strong>, then tap Verify Payment.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={pendingCardTx.authorization_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Paystack</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleManualVerify(pendingCardTx.reference, pendingCardTx.checksCount)}
                      disabled={verifying}
                      className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                      <span>{verifying ? 'Verifying...' : 'Verify Payment'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelCheckoutForm}
                      className="min-h-[44px] py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Step 2: M-Pesa Phone Number Form (Appears Immediately at Top) */
                <div className="space-y-3.5">
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Selected Package
                      </div>
                      <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {totalChecksCount.toLocaleString()} Checks &middot; KSh {totalKes.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {selectedPackageSublabel} &middot; KSh {selectedPerCheckKes}/check
                        {selectedQualifiesForBonus
                          ? user?.isGuest
                            ? ' · Unlocks +10 Free when you log in'
                            : ' · Includes +10 Free Bonus (new accounts)'
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelCheckoutForm}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Change Package
                    </button>
                  </div>

                  <form onSubmit={handleSendStkPush} className="space-y-3">
                    <div>
                      <label
                        htmlFor="mpesa-stk-phone-input"
                        className="block font-bold text-slate-800 dark:text-slate-200 mb-1.5"
                      >
                        Enter M-Pesa Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          ref={mpesaInputRef}
                          id="mpesa-stk-phone-input"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          value={mpesaPhone}
                          onChange={(e) => setMpesaPhone(e.target.value)}
                          placeholder="e.g. 0712 345 678 or 0112 345 678"
                          className="w-full pl-9 pr-3 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-base sm:text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="submit"
                        disabled={loading}
                        id="paystack-pay-btn"
                        className="flex-1 min-h-[48px] py-3.5 px-5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                      >
                        {loading ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Sending M-Pesa STK Prompt...</span>
                          </>
                        ) : (
                          <>
                            <Smartphone className="w-4 h-4" />
                            <span>Pay KSh {totalKes.toLocaleString()} via M-Pesa</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleCancelCheckoutForm}
                        id="paystack-cancel-package-btn"
                        className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                    </div>

                    {/* Optional secondary Card / Bank Checkout toggle */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCardFallback((prev) => !prev)}
                        className="w-full py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span>Prefer Visa / Mastercard / Bank Checkout?</span>
                        {showCardFallback ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {showCardFallback && (
                        <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                          {!user && (
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                Email for Card Receipt
                              </label>
                              <div className="relative">
                                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="email"
                                  value={guestEmail}
                                  onChange={(e) => setGuestEmail(e.target.value)}
                                  placeholder="guest@krachecker.mwashcyber.co.ke"
                                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-base sm:text-xs"
                                />
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleStartCardFallback()}
                            disabled={loading}
                            className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Pay KSh {totalKes.toLocaleString()} with Card / Paystack</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </form>

                  <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Direct M-Pesa STK Push ({totalChecksLabel}) powered by Paystack.
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {transactions.length === 0 ? (
                <div className="p-6 text-center text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                  No payment transactions yet.
                </div>
              ) : (
                transactions.map((tx) => (
                  <div
                    key={tx.reference}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {tx.purchaseType === 'site_license'
                          ? `Clone License (${tx.targetDomain || 'Site'})`
                          : tx.purchaseType === 'api_key'
                          ? `Annual API Key (${tx.apiKeyLabel || '1 Year'})`
                          : tx.purchaseType === 'bulk_tier'
                          ? `Bulk Pack (${tx.checksCount} Checks)`
                          : `+${tx.checksCount} Check(s)`}{' '}
                        — KSh {tx.amountKes.toLocaleString()}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {tx.reference} {tx.channel ? `· ${tx.channel}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold uppercase ${
                        tx.status === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : tx.status === 'failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
