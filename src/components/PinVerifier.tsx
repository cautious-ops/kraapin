import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Eraser,
  Copy,
  Check,
  AlertCircle,
  FileCheck,
  ShieldCheck,
  BookmarkPlus,
  FileCheck2,
  Briefcase,
} from 'lucide-react';
import { PinVerifyResult, ApiSettings, CreditsSummary, SavedPinRecord } from '../types';
import { verifyKraPin, KraAuthRequiredError, KraPaymentRequiredError, KraBlockedError } from '../services/kraApi';
import { BrandWatermark } from './BrandWatermark';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import { PostVerifyKraServices } from './PostVerifyKraServices';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';
import { InvalidPinNewPinPrompt } from './InvalidPinNewPinPrompt';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';

interface PinVerifierProps {
  initialPin?: string;
  apiSettings: ApiSettings;
  onLogActivity: (entry: {
    mode: 'pin';
    input: string;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
    pin?: string;
    taxpayerName?: string;
    status?: string;
    obligations?: string[];
  }) => void;
  onSelectPinForObligations?: (pin: string) => void;
  onSaveToPocket: (entry: Omit<SavedPinRecord, 'savedAt'>) => Promise<void> | void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onRequireAuth: () => void;
  onRequirePayment: (credits?: CreditsSummary) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOpenServices?: (context: VerifiedOrderContext) => void;
  onSwitchToIdLookup?: () => void;
}

export const PinVerifier: React.FC<PinVerifierProps> = ({
  initialPin = '',
  apiSettings,
  onLogActivity,
  onSelectPinForObligations,
  onSaveToPocket,
  onCreditsUpdated,
  onRequireAuth,
  onRequirePayment,
  onNotify,
  onOpenServices,
  onSwitchToIdLookup,
}) => {
  const [pin, setPin] = useState<string>(initialPin);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingStatus, setLoadingStatus] = useState<string>('');
  const [result, setResult] = useState<PinVerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offerNewPin, setOfferNewPin] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [savingPocket, setSavingPocket] = useState<boolean>(false);

  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialPin && initialPin !== pin) {
      setPin(initialPin);
      void handleVerifyPin(initialPin);
    }
  }, [initialPin]);

  useEffect(() => {
    if (result && resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result]);

  const handleCopy = (text: string) => {
    const cleanPin = text.trim().toUpperCase();
    navigator.clipboard.writeText(cleanPin);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    if (/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
      triggerPinCopiedOrderPopup({
        pin: cleanPin,
        taxpayerName: result?.Name,
        taxpayerType: result?.TaxpayerType,
        status: result?.StatusOfPIN || 'Active',
        obligations: result?.Obligations,
      });
    } else {
      onNotify({
        type: 'info',
        title: 'KRA PIN Copied',
        badge: cleanPin,
        message: 'Copied to clipboard.',
      });
    }
  };

  const handleVerifyPin = async (pinToVerify?: string) => {
    const targetPin = (pinToVerify || pin).trim().toUpperCase();

    if (!targetPin) {
      const msg = 'Please enter a KRA PIN (e.g. A012345678Z).';
      setOfferNewPin(false);
      setError(msg);
      onNotify({ type: 'warning', title: 'KRA PIN Required', message: msg });
      return;
    }

    if (!/^[AP]\d{9}[A-Z]$/.test(targetPin)) {
      const msg =
        'Invalid KRA PIN format. PIN must start with A (Individual) or P (Company), followed by 9 digits and 1 letter (e.g., A012345678Z).';
      setOfferNewPin(true);
      setError(msg);
      onNotify({ type: 'warning', title: 'Invalid PIN Format', message: msg });
      return;
    }

    setLoading(true);
    setLoadingStatus(`Validating KRA PIN format (${targetPin})...`);
    setError(null);
    setOfferNewPin(false);
    setResult(null);

    try {
      setLoadingStatus(`Verifying ${targetPin} status & taxpayer details on KRA iTax...`);
      const data = await verifyKraPin(targetPin, apiSettings);
      setLoadingStatus(`Processing verification record for ${targetPin}...`);
      if (data._credits) {
        onCreditsUpdated(data._credits);
      }

      if (data.ErrorCode || (data.StatusOfPIN && data.StatusOfPIN.toLowerCase().includes('invalid'))) {
        const msg = data.Message || 'KRA PIN verification failed or PIN is not active.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'pin',
          input: targetPin,
          success: false,
          resultTitle: 'PIN Verification Failed',
          resultDetail: msg,
          pin: targetPin,
          status: data.StatusOfPIN || 'Invalid',
        });
        onNotify({
          type: 'error',
          title: 'PIN Not Active / Invalid',
          badge: targetPin,
          message: msg,
        });
      } else {
        const pinStatus = data.StatusOfPIN || 'Active';
        const obligations =
          data.Obligations && data.Obligations.length > 0
            ? data.Obligations
            : ['Income Tax - Resident Individual'];

        setResult({ ...data, StatusOfPIN: pinStatus, Obligations: obligations });

        onLogActivity({
          mode: 'pin',
          input: targetPin,
          success: true,
          resultTitle: `${data.Name} (${pinStatus})`,
          resultDetail: `Obligations: ${obligations.join(', ')}`,
          pin: data.KRAPIN || targetPin,
          taxpayerName: data.Name,
          status: pinStatus,
          obligations,
        });

        onNotify({
          type: 'success',
          title: `PIN Verified (${pinStatus})`,
          badge: data.KRAPIN,
          message: `${data.Name} — ${data.TaxpayerType || 'Taxpayer'}`,
          meta: `Obligations: ${obligations.join(', ')}`,
          actions: [
            {
              label: 'Copy PIN',
              variant: 'primary',
              onClick: () => handleCopy(data.KRAPIN),
            },
          ],
        });
      }
    } catch (err: any) {
      if (err instanceof KraBlockedError || err?.code === 'USER_BLOCKED' || err?.status === 403) {
        setOfferNewPin(false);
        setError(err.message);
        onNotify({ type: 'error', title: 'Account Suspended', message: err.message });
      } else if (err instanceof KraAuthRequiredError) {
        setOfferNewPin(false);
        setError(err.message);
        onNotify({ type: 'warning', title: 'Login or Pay From KSh 20', message: err.message });
        onRequireAuth();
      } else if (err instanceof KraPaymentRequiredError) {
        setOfferNewPin(false);
        setError(err.message);
        onNotify({ type: 'warning', title: 'Checks Used Up', message: err.message });
        onRequirePayment(err.credits);
      } else {
        const msg = err.message || 'Unable to connect to KRA verification gateway.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'pin',
          input: targetPin,
          success: false,
          resultTitle: 'Verification Error',
          resultDetail: msg,
          pin: targetPin,
        });
        onNotify({ type: 'error', title: 'Verification Error', message: msg });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveResultToPocket = async () => {
    if (!result) return;
    setSavingPocket(true);
    try {
      await onSaveToPocket({
        pin: result.KRAPIN,
        name: result.Name,
        idNumber: '',
        taxpayerType: result.KRAPIN.startsWith('P') ? 'COMP' : 'KE',
        status: result.StatusOfPIN || 'Active',
        obligations: result.Obligations,
      });
    } finally {
      setSavingPocket(false);
    }
  };

  return (
    <div className="space-y-4">
      <KraBrandLoader
        open={loading}
        statusText={loadingStatus || `Verifying ${pin.trim().toUpperCase() || ''} on KRA iTax...`}
      />
      {/* Verify Input Box */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#F6821F]" />
              <span>KRA PIN Checker – Verify KRA PIN Online</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Instant iTax KRA PIN verification with no math CAPTCHA — confirm active status, taxpayer name, and registered obligations.
            </p>
          </div>
          <span className="hidden sm:inline-flex text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            Format: A012345678Z / P051234567M
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleVerifyPin();
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="kraPinVerifyInput" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              KRA PIN (11 Characters)
            </label>
            <div className="relative">
              <input
                id="kraPinVerifyInput"
                type="text"
                value={pin}
                onChange={(e) => setPin(e.target.value.toUpperCase())}
                placeholder="e.g. A012345678Z or P051234567M"
                maxLength={11}
                className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-base font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#F6821F] focus:border-transparent"
                autoComplete="off"
              />
              {pin && (
                <button
                  type="button"
                  onClick={() => {
                    setPin('');
                    setResult(null);
                    setError(null);
                    setOfferNewPin(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  title="Clear input"
                >
                  <Eraser className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              disabled={loading || !pin.trim()}
              id="verify-pin-btn"
              className="flex-1 min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Verifying PIN Records...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify KRA PIN</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setPin('');
                setResult(null);
                setError(null);
                setOfferNewPin(false);
              }}
              className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <div>
              <div className="font-bold">Verification Error</div>
              <div>{error}</div>
            </div>
          </div>
        )}

        {error && offerNewPin && (
          <InvalidPinNewPinPrompt
            checkedPin={pin}
            reason={error}
            onOpenAllServices={onOpenServices}
          />
        )}
      </div>

      {/* Auto-focused Result Card */}
      {result && (
        <div
          ref={resultsRef}
          className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-md border-2 border-emerald-500/40 relative overflow-hidden"
        >
          <BrandWatermark variant="card" />
          <div className="relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-4 h-4" />
                  <span>KRA PIN Status: {result.StatusOfPIN || 'Active'}</span>
                </div>
                <h3 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 break-words">
                  {result.Name}
                </h3>
              </div>

              <div className="sm:text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Taxpayer Entity</div>
                <div className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                  {result.TaxpayerType || 'Resident'}
                </div>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Validated KRA PIN
                </div>
                <div className="text-2xl font-mono font-black text-[#F6821F] tracking-wider mt-0.5">
                  {result.KRAPIN}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(result.KRAPIN)}
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy PIN'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveResultToPocket}
                  disabled={savingPocket}
                  className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-[#F6821F]" />
                  <span>{savingPocket ? 'Saving...' : 'Save to Pocket'}</span>
                </button>

                {onOpenServices && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenServices({
                        pin: result.KRAPIN,
                        taxpayerName: result.Name,
                        taxpayerType: result.TaxpayerType,
                        status: result.StatusOfPIN || 'Active',
                        obligations: result.Obligations,
                      })
                    }
                    className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Order Services</span>
                  </button>
                )}
              </div>
            </div>

            <SharePinButton
              id="share-verified-pin-card-btn"
              variant="prominent"
              layout="banner"
              data={{
                pin: result.KRAPIN,
                taxpayerName: result.Name,
                taxpayerType: result.TaxpayerType,
                status: result.StatusOfPIN || 'Active',
                obligations: result.Obligations,
              }}
              onNotify={onNotify}
            />

            {/* Status Card */}
            <div className="mb-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">
                  KRA PIN Status
                </span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {result.StatusOfPIN || 'Active'}
                </span>
              </div>
            </div>

            {/* Obligations List */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-[#F6821F]" />
                <span>Registered Tax Obligations</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(result.Obligations && result.Obligations.length > 0
                  ? result.Obligations
                  : ['Income Tax - Resident Individual']
                ).map((obl, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-xs font-semibold text-emerald-900 dark:text-emerald-200"
                  >
                    {obl}
                  </div>
                ))}
              </div>
            </div>

            {onSelectPinForObligations && (
              <div className="flex flex-wrap gap-2 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onSelectPinForObligations(result.KRAPIN)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[#F6821F]" />
                  <span>View Obligations Tab</span>
                </button>
              </div>
            )}

            <PostVerifyKraServices
              context={{
                pin: result.KRAPIN,
                taxpayerName: result.Name,
                taxpayerType: result.TaxpayerType,
                status: result.StatusOfPIN || 'Active',
                obligations: result.Obligations,
              }}
              onOpenAllServices={onOpenServices}
            />
          </div>
        </div>
      )}

      {/* Rich On-Page SEO Guide, Format Reference & FAQs for Verify KRA PIN */}
      <section
        aria-label="KRA PIN Verification Guide and Frequently Asked Questions"
        className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-6"
      >
        {/* Header + Cross-link */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Verify Any Kenyan KRA PIN Online (No iTax Security Stamp Captcha)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed max-w-3xl">
              Check if an individual or company KRA PIN is genuine, registered, and currently <strong>Active</strong> before processing payroll, supplier invoices, Withholding Tax (WHT), or VAT claims in Kenya.
            </p>
          </div>
          {onSwitchToIdLookup && (
            <button
              type="button"
              onClick={onSwitchToIdLookup}
              className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Have Only an ID? Check ID &rarr; PIN
            </button>
          )}
        </div>

        {/* 3-Step HowTo Guide */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            How to Verify a KRA PIN Online in 3 Steps
          </h3>
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <li className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6821F]">
                Step 1 &bull; Enter 11-Character PIN
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Type or paste the KRA PIN
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Enter an individual PIN starting with <code className="font-mono font-bold">A</code> (e.g. <code className="font-mono">A012345678Z</code>) or a business/company PIN starting with <code className="font-mono font-bold">P</code> (e.g. <code className="font-mono">P051234567M</code>).
              </p>
            </li>
            <li className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6821F]">
                Step 2 &bull; Live Gateway Query
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Click Verify KRA PIN — No Captcha
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Our KRA PIN Checker queries KRA taxpayer records directly without requiring an iTax login password or arithmetic security stamp captcha.
              </p>
            </li>
            <li className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6821F]">
                Step 3 &bull; Confirm Status &amp; Obligations
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Review Taxpayer Name &amp; Tax Types
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Instantly confirm PIN status (Active/Inactive), registered taxpayer name, entity type, and tax obligations (Income Tax, PAYE, VAT, or TOT), then copy or save to PIN Pocket.
              </p>
            </li>
          </ol>
        </div>

        {/* KRA PIN Structure Reference (A vs P) */}
        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Understanding Kenyan KRA PIN Format (<code className="font-mono text-[#F6821F]">A</code> vs <code className="font-mono text-[#F6821F]">P</code>)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-orange-50/50 dark:bg-slate-800/60 border border-orange-200/70 dark:border-slate-700 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-slate-900 dark:text-white">Individual KRA PIN (Starts with A)</strong>
                <span className="font-mono font-bold text-[#F6821F]">A012345678Z</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Issued to Kenyan citizens (National ID), resident foreigners (Alien ID), and non-residents. Always 11 characters: letter <strong>A</strong> + 9 digits + 1 trailing letter.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-slate-800/60 border border-emerald-200/70 dark:border-slate-700 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-slate-900 dark:text-white">Company / Non-Individual PIN (Starts with P)</strong>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">P051234567M</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Issued to limited companies, partnerships, societies, NGOs, trusts, and government entities. Always 11 characters: letter <strong>P</strong> + 9 digits + 1 trailing letter.
              </p>
            </div>
          </div>
        </div>

        {/* High-Intent Verify KRA PIN FAQs (1:1 synced with FAQPage JSON-LD) */}
        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Frequently Asked Questions &mdash; Verify KRA PIN Online
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                How do I check if a KRA PIN is genuine and active?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Enter the 11-character KRA PIN into the Verify KRA PIN tool above and click Verify KRA PIN. You immediately see whether the PIN is Active in KRA records along with the registered taxpayer name and tax obligations.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                Do I need an iTax password or math captcha to verify a KRA PIN?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                No. Unlike the manual iTax portal PIN Checker that requires solving a security stamp calculation on every lookup, KRA PIN Checker verifies KRA PINs automatically without an iTax password or captcha.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                What is the difference between KRA PINs starting with A and P?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                A KRA PIN starting with A belongs to an individual taxpayer (Kenyan resident or non-resident), while a KRA PIN starting with P belongs to a non-individual entity such as a limited company, partnership, school, SACCO, or NGO.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                What details does the KRA PIN Verification tool show?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Each verified result returns the validated 11-character KRA PIN, official registered taxpayer or company name, PIN status (Active or Inactive), taxpayer entity type, and registered iTax tax obligations such as Income Tax, PAYE, VAT, or TOT.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                Why should businesses verify supplier and employee KRA PINs?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Kenyan employers, withholding agents, and eTIMS-compliant businesses must confirm that employee and supplier KRA PINs are active and match the payee name before running PAYE payroll, deducting Withholding Tax (WHT), or claiming input VAT.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-white mb-1">
                What if a KRA PIN fails validation or needs a certificate reprint?
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Double-check that all 11 characters are accurate (prefix letter, 9 digits, trailing letter). If you forgot the PIN, use the ID to PIN tab with a National ID, or order a KRA PIN Certificate Reprint (KSh 100) or iTax Email/Phone Update (KSh 150) online.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
