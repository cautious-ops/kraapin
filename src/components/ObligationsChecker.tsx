import React, { useState, useEffect, useRef } from 'react';
import {
  FileCheck2,
  Eraser,
  Copy,
  Check,
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  Building2,
  Briefcase,
} from 'lucide-react';
import { PinVerifyResult, ApiSettings, CreditsSummary, SavedPinRecord } from '../types';
import { checkKraObligations, KraAuthRequiredError, KraPaymentRequiredError, KraBlockedError } from '../services/kraApi';
import { BrandWatermark } from './BrandWatermark';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import { PostVerifyKraServices } from './PostVerifyKraServices';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';
import { InvalidPinNewPinPrompt } from './InvalidPinNewPinPrompt';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';

interface ObligationsCheckerProps {
  initialPin?: string;
  apiSettings: ApiSettings;
  onLogActivity: (entry: {
    mode: 'obligations';
    input: string;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
    pin?: string;
    taxpayerName?: string;
    status?: string;
    obligations?: string[];
  }) => void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onSaveToPocket: (entry: Omit<SavedPinRecord, 'savedAt'>) => Promise<void> | void;
  onRequireAuth: () => void;
  onRequirePayment: (credits?: CreditsSummary) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOpenServices?: (context: VerifiedOrderContext) => void;
}

export const ObligationsChecker: React.FC<ObligationsCheckerProps> = ({
  initialPin = '',
  apiSettings,
  onLogActivity,
  onCreditsUpdated,
  onSaveToPocket,
  onRequireAuth,
  onRequirePayment,
  onNotify,
  onOpenServices,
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
      void handleCheckObligations(initialPin);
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

  const handleCheckObligations = async (pinToCheck?: string) => {
    const targetPin = (pinToCheck || pin).trim().toUpperCase();

    if (!targetPin) {
      const msg = 'Enter a KRA PIN (e.g. A012345678Z) to check active tax obligations.';
      setOfferNewPin(false);
      setError(msg);
      onNotify({ type: 'warning', title: 'KRA PIN Required', message: msg });
      return;
    }

    if (!/^[AP]\d{9}[A-Z]$/.test(targetPin)) {
      const msg = 'Invalid KRA PIN format. Example: A012345678Z (Individual) or P051234567M (Company).';
      setOfferNewPin(true);
      setError(msg);
      onNotify({ type: 'warning', title: 'Invalid PIN Format', message: msg });
      return;
    }

    setLoading(true);
    setLoadingStatus(`Connecting to KRA iTax for ${targetPin}...`);
    setError(null);
    setOfferNewPin(false);
    setResult(null);

    try {
      setLoadingStatus(`Fetching active tax obligations (PAYE, VAT, Income Tax) for ${targetPin}...`);
      const data = await checkKraObligations(targetPin, apiSettings);
      setLoadingStatus(`Processing obligations for ${targetPin}...`);
      if (data._credits) {
        onCreditsUpdated(data._credits);
      }

      const isInvalid = Boolean(
        data.ErrorCode || (data.StatusOfPIN && data.StatusOfPIN.toLowerCase().includes('invalid'))
      );

      if (isInvalid) {
        const msg = data.Message || 'KRA PIN is invalid or has no active obligations on iTax.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'obligations',
          input: targetPin,
          success: false,
          resultTitle: 'Obligations Lookup Failed',
          resultDetail: msg,
          pin: targetPin,
          status: data.StatusOfPIN || 'Invalid',
        });
        onNotify({
          type: 'error',
          title: 'Obligations Not Found',
          badge: targetPin,
          message: msg,
        });
      } else {
        const obligations =
          data.Obligations && data.Obligations.length > 0
            ? data.Obligations
            : ['Income Tax - Resident Individual'];

        setResult({ ...data, Obligations: obligations });

        onLogActivity({
          mode: 'obligations',
          input: targetPin,
          success: true,
          resultTitle: `${data.Name} — ${obligations.length} Obligation(s)`,
          resultDetail: obligations.join(', '),
          pin: data.KRAPIN || targetPin,
          taxpayerName: data.Name,
          status: data.StatusOfPIN || 'Active',
          obligations,
        });

        onNotify({
          type: 'success',
          title: `Tax Obligations (${obligations.length})`,
          badge: data.KRAPIN,
          message: `${data.Name} · PIN Status: ${data.StatusOfPIN || 'Active'}`,
          meta: obligations.join(', '),
          actions: [
            {
              label: 'Save to Pocket',
              variant: 'primary',
              onClick: () => {
                void onSaveToPocket({
                  pin: data.KRAPIN,
                  name: data.Name,
                  idNumber: '',
                  taxpayerType: data.KRAPIN.startsWith('P') ? 'COMP' : 'KE',
                  status: data.StatusOfPIN || 'Active',
                  obligations,
                });
              },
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
        const msg = err.message || 'Unable to fetch tax obligations from KRA iTax gateway.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'obligations',
          input: targetPin,
          success: false,
          resultTitle: 'Obligations Error',
          resultDetail: msg,
          pin: targetPin,
        });
        onNotify({ type: 'error', title: 'Obligations Error', message: msg });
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
        statusText={loadingStatus || `Fetching active tax obligations for ${pin.trim().toUpperCase() || ''}...`}
      />
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#F6821F]" />
              <span>Check Taxpayer Obligations</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Inspect active iTax tax obligations (PAYE, VAT, Income Tax, TOT, WHT) for any KRA PIN.
            </p>
          </div>
          <span className="hidden sm:inline-flex text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            e.g. A012345678Z
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCheckObligations();
          }}
          className="space-y-3"
        >
          <div>
            <label
              htmlFor="obligationsPinInput"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Taxpayer KRA PIN
            </label>
            <div className="relative">
              <input
                id="obligationsPinInput"
                type="text"
                value={pin}
                onChange={(e) => setPin(e.target.value.toUpperCase())}
                placeholder="Enter KRA PIN (e.g. A012345678Z or P051234567M)"
                maxLength={11}
                className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-base font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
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
                  aria-label="Clear KRA PIN"
                >
                  <Eraser className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-2.5">
            <button
              type="submit"
              disabled={loading || !pin.trim()}
              id="check-obligations-btn"
              className="flex-1 min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Checking Obligations...</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  <span>Check Tax Obligations</span>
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
              className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
            >
              Clear
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <div>
              <div className="font-bold">Obligations Check Error</div>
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

      {/* Auto-focused Result Panel */}
      {result && (
        <div
          ref={resultsRef}
          className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-md border-2 border-emerald-500/40 relative overflow-hidden"
        >
          <BrandWatermark variant="card" />
          <div className="relative z-10 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>KRA PIN Status: {result.StatusOfPIN || 'Active'}</span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5 break-words">
                  {result.Name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {result.TaxpayerType || 'Resident Taxpayer'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(result.KRAPIN)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span className="font-mono">{result.KRAPIN}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveResultToPocket}
                  disabled={savingPocket}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>{savingPocket ? 'Saving...' : 'Save PIN'}</span>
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
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Order Services</span>
                  </button>
                )}
              </div>
            </div>

            <SharePinButton
              id="share-obligations-pin-card-btn"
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

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">KRA PIN Status</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {result.StatusOfPIN || 'Active'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#F6821F]" />
                  <span>Registered Tax Obligations ({result.Obligations?.length || 0})</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(result.Obligations || []).map((obl, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2"
                  >
                    <span>{obl}</span>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Active
                    </span>
                  </div>
                ))}
              </div>
            </div>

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
    </div>
  );
};
