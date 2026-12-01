import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Eraser,
  Copy,
  Check,
  UserCheck,
  AlertCircle,
  Building2,
  User,
  Globe,
  ArrowRight,
  BookmarkPlus,
  FileCheck2,
  Briefcase,
} from 'lucide-react';
import { TaxpayerType, IdLookupResult, ApiSettings, CreditsSummary, SavedPinRecord } from '../types';
import { lookupIdToPin, KraAuthRequiredError, KraPaymentRequiredError, KraBlockedError } from '../services/kraApi';
import { BrandWatermark } from './BrandWatermark';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import { PostVerifyKraServices } from './PostVerifyKraServices';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';
import { InvalidPinNewPinPrompt } from './InvalidPinNewPinPrompt';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';

interface IdToPinCheckerProps {
  apiSettings: ApiSettings;
  onLogActivity: (entry: {
    mode: 'id';
    input: string;
    taxpayerType?: TaxpayerType;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
    pin?: string;
    taxpayerName?: string;
    status?: string;
  }) => void;
  onSelectPinForVerify: (pin: string) => void;
  onSelectPinForObligations: (pin: string) => void;
  onSaveToPocket: (entry: Omit<SavedPinRecord, 'savedAt'>) => Promise<void> | void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onRequireAuth: () => void;
  onRequirePayment: (credits?: CreditsSummary) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOpenServices?: (context: VerifiedOrderContext) => void;
}

export const IdToPinChecker: React.FC<IdToPinCheckerProps> = ({
  apiSettings,
  onLogActivity,
  onSelectPinForVerify,
  onSelectPinForObligations,
  onSaveToPocket,
  onCreditsUpdated,
  onRequireAuth,
  onRequirePayment,
  onNotify,
  onOpenServices,
}) => {
  const [taxpayerType, setTaxpayerType] = useState<TaxpayerType>('KE');
  const [idNumber, setIdNumber] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingStatus, setLoadingStatus] = useState<string>('');
  const [result, setResult] = useState<IdLookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offerNewPin, setOfferNewPin] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [savingPocket, setSavingPocket] = useState<boolean>(false);

  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result && resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [result]);

  const taxpayerOptions = [
    { code: 'KE' as TaxpayerType, label: 'Kenyan Resident', icon: User, desc: 'National ID Number' },
    { code: 'NKE' as TaxpayerType, label: 'Non-Kenyan Resident', icon: Globe, desc: 'Alien Card / Permit' },
    { code: 'NKENR' as TaxpayerType, label: 'Non-Resident Alien', icon: Globe, desc: 'Passport Number' },
    { code: 'COMP' as TaxpayerType, label: 'Company / Business', icon: Building2, desc: 'Reg / Certificate No.' },
  ];

  const handleCopy = (text: string) => {
    const cleanPin = text.trim().toUpperCase();
    navigator.clipboard.writeText(cleanPin);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    if (/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
      triggerPinCopiedOrderPopup({
        pin: cleanPin,
        taxpayerName: result?.TaxpayerName,
        idNumber: result?.TaxpayerID || idNumber.trim(),
        taxpayerType: result?.TaxpayerType || taxpayerType,
        status: result?.Status || 'Active',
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

  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanId = idNumber.trim();

    if (!cleanId) {
      const msg = 'Please enter a valid National ID or registration number.';
      setOfferNewPin(false);
      setError(msg);
      onNotify({ type: 'warning', title: 'ID Required', message: msg });
      return;
    }

    setLoading(true);
    setLoadingStatus(`Validating ID ${cleanId}...`);
    setError(null);
    setOfferNewPin(false);
    setResult(null);

    try {
      setLoadingStatus(`Querying KRA iTax database for ID ${cleanId}...`);
      const data = await lookupIdToPin(cleanId, taxpayerType, apiSettings);
      setLoadingStatus(
        data.TaxpayerPIN
          ? `Found PIN ${data.TaxpayerPIN} — preparing result...`
          : `Processing lookup response for ID ${cleanId}...`
      );
      if (data._credits) {
        onCreditsUpdated(data._credits);
      }

      if (data.ErrorCode || data.ErrorMessage) {
        const msg = data.ErrorMessage || 'Record not found for this ID in KRA iTax database.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'id',
          input: cleanId,
          taxpayerType,
          success: false,
          resultTitle: 'ID to PIN Lookup Failed',
          resultDetail: msg,
          status: 'Not Found',
        });
        onNotify({
          type: 'error',
          title: 'ID Lookup Failed',
          badge: `ID: ${cleanId}`,
          message: msg,
        });
      } else if (data.TaxpayerPIN) {
        const pinStatus = data.Status || 'Active';
        setResult(data);
        onLogActivity({
          mode: 'id',
          input: cleanId,
          taxpayerType,
          success: true,
          resultTitle: `PIN: ${data.TaxpayerPIN}`,
          resultDetail: `${data.TaxpayerName || 'Verified Taxpayer'} · Status: ${pinStatus}`,
          pin: data.TaxpayerPIN,
          taxpayerName: data.TaxpayerName,
          status: pinStatus,
        });
        onNotify({
          type: 'success',
          title: 'KRA PIN Found',
          badge: data.TaxpayerPIN,
          message: `${data.TaxpayerName || 'Verified Taxpayer'} (ID ${data.TaxpayerID})`,
          meta: `PIN Status: ${pinStatus}`,
          actions: [
            {
              label: 'Copy PIN',
              variant: 'primary',
              onClick: () => handleCopy(data.TaxpayerPIN),
            },
            {
              label: 'Obligations',
              variant: 'secondary',
              onClick: () => onSelectPinForObligations(data.TaxpayerPIN),
            },
          ],
        });
      } else {
        const msg = 'Unexpected response from KRA iTax gateway.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'id',
          input: cleanId,
          taxpayerType,
          success: false,
          resultTitle: 'Invalid Response',
          resultDetail: 'No PIN returned',
        });
        onNotify({ type: 'error', title: 'Lookup Failed', message: msg });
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
        const msg = err.message || 'Failed to communicate with KRA gateway.';
        setOfferNewPin(true);
        setError(msg);
        onLogActivity({
          mode: 'id',
          input: cleanId,
          taxpayerType,
          success: false,
          resultTitle: 'Lookup Error',
          resultDetail: msg,
        });
        onNotify({ type: 'error', title: 'Lookup Error', message: msg });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setIdNumber('');
    setResult(null);
    setError(null);
    setOfferNewPin(false);
  };

  const handleSaveResultToPocket = async () => {
    if (!result) return;
    setSavingPocket(true);
    try {
      await onSaveToPocket({
        pin: result.TaxpayerPIN,
        name: result.TaxpayerName || 'Verified Taxpayer',
        idNumber: result.TaxpayerID || idNumber.trim(),
        taxpayerType: result.TaxpayerType || taxpayerType,
        status: result.Status || 'Active',
      });
    } finally {
      setSavingPocket(false);
    }
  };

  return (
    <div className="space-y-4">
      <KraBrandLoader
        open={loading}
        statusText={loadingStatus || `Querying KRA iTax database for ID ${idNumber.trim() || ''}...`}
      />
      {/* Lookup Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-[#F6821F]" />
              <span>KRA PIN Checker &mdash; Retrieve PIN by National ID</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Instantly check KRA PIN using your National ID, Alien ID, Passport, or Business Reg No. via the Kenya Revenue Authority iTax gateway.
            </p>
          </div>
          {apiSettings.mode === 'sandbox' && (
            <span className="hidden sm:inline-flex text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 px-2.5 py-1 rounded-lg border border-amber-200/50 dark:border-amber-800/50">
              Sandbox Test Mode
            </span>
          )}
        </div>

        {/* Taxpayer Type Selector */}
        <div className="mb-4">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
            Taxpayer Category
          </label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {taxpayerOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = taxpayerType === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  id={`taxpayer-type-btn-${opt.code}`}
                  onClick={() => setTaxpayerType(opt.code)}
                  className={`p-2.5 sm:p-3 rounded-xl border text-left transition-colors flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? 'border-[#F6821F] bg-orange-50/70 dark:bg-orange-950/30 text-[#F6821F] ring-1 ring-[#F6821F]/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <Icon className={`w-4 h-4 ${isSelected ? 'text-[#F6821F]' : 'text-slate-400'}`} />
                    <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                      {opt.code}
                    </span>
                  </div>
                  <div>
                    <div className={`text-xs font-bold ${isSelected ? 'text-slate-900 dark:text-white' : ''}`}>
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleLookup} className="space-y-3">
          <div>
            <label htmlFor="idNumberInput" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {taxpayerType === 'COMP' ? 'Registration / Certificate Number' : 'Kenyan ID / Document Number'}
            </label>
            <div className="relative">
              <input
                id="idNumberInput"
                type="text"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder={taxpayerType === 'COMP' ? 'e.g. CPR/2021/12345' : 'e.g. 28941052'}
                className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#F6821F] focus:border-transparent"
                autoComplete="off"
              />
              {idNumber && (
                <button
                  type="button"
                  onClick={handleClear}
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
              disabled={loading || !idNumber.trim()}
              id="lookup-pin-btn"
              className="flex-1 min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Querying KRA iTax...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Retrieve KRA PIN</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="min-h-[46px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </form>

        {/* Error Alert */}
        {error && (
          <div className="mt-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <div>
              <div className="font-bold">Lookup Error</div>
              <div>{error}</div>
            </div>
          </div>
        )}

        {error && offerNewPin && (
          <InvalidPinNewPinPrompt
            checkedId={idNumber.trim()}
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
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
              <div>
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-4 h-4" />
                  <span>Verified KRA iTax Record</span>
                </div>
                <h3 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 break-words">
                  {result.TaxpayerName}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>Category: <strong className="text-slate-700 dark:text-slate-300">{result.TaxpayerType}</strong></span>
                  <span>&middot;</span>
                  <span>ID / No: <strong className="text-slate-700 dark:text-slate-300">{result.TaxpayerID}</strong></span>
                </div>
              </div>
            </div>

            {/* Prominent Monospace PIN Card */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-amber-50/90 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-[11px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                  Assigned KRA PIN
                </div>
                <div className="text-2xl sm:text-3xl font-mono font-black text-[#F6821F] tracking-wider mt-0.5">
                  {result.TaxpayerPIN}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(result.TaxpayerPIN)}
                  id="copy-retrieved-pin-btn"
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied!' : 'Copy PIN'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveResultToPocket}
                  disabled={savingPocket}
                  className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4 text-[#F6821F]" />
                  <span>{savingPocket ? 'Saving...' : 'Save to Pocket'}</span>
                </button>

                {onOpenServices && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenServices({
                        pin: result.TaxpayerPIN,
                        taxpayerName: result.TaxpayerName,
                        idNumber: result.TaxpayerID || idNumber.trim(),
                        taxpayerType: result.TaxpayerType || taxpayerType,
                        status: result.Status || 'Active',
                      })
                    }
                    className="w-full sm:w-auto min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Briefcase className="w-4 h-4" />
                    <span>Order Services</span>
                  </button>
                )}
              </div>
            </div>

            <SharePinButton
              id="share-retrieved-pin-card-btn"
              variant="prominent"
              layout="banner"
              data={{
                pin: result.TaxpayerPIN,
                taxpayerName: result.TaxpayerName,
                idNumber: result.TaxpayerID || idNumber.trim(),
                taxpayerType: result.TaxpayerType || taxpayerType,
                status: result.Status || 'Active',
              }}
              onNotify={onNotify}
            />

            {/* Details Grid */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                <span className="text-slate-500 dark:text-slate-400 block font-medium">KRA PIN Status</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {result.Status || 'Active'}
                </span>
              </div>
            </div>

            {/* Next Actions */}
            <div className="flex flex-wrap gap-2 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">

              <button
                type="button"
                onClick={() => onSelectPinForObligations(result.TaxpayerPIN)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Check Tax Obligations</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPinForVerify(result.TaxpayerPIN)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <span>Full PIN Verification</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#F6821F]" />
              </button>
            </div>

            <PostVerifyKraServices
              context={{
                pin: result.TaxpayerPIN,
                taxpayerName: result.TaxpayerName,
                idNumber: result.TaxpayerID || idNumber.trim(),
                taxpayerType: result.TaxpayerType || taxpayerType,
                status: result.Status || 'Active',
              }}
              onOpenAllServices={onOpenServices}
            />
          </div>
        </div>
      )}
    </div>
  );
};
