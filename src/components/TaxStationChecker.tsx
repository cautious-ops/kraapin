import React, { useState, useRef } from 'react';
import {
  MapPin,
  Eraser,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  BookmarkPlus,
  FileCheck2,
  Terminal,
  ChevronDown,
  ChevronUp,
  Radio,
  KeyRound,
  FlaskConical,
  Building2,
  Briefcase,
} from 'lucide-react';
import {
  ApiSettings,
  CreditsSummary,
  SavedPinRecord,
  TaxStationResult,
  VatExemptionTargetEnv,
} from '../types';
import {
  checkTaxStation,
  KraAuthRequiredError,
  KraPaymentRequiredError,
  KraBlockedError,
} from '../services/kraApi';
import { updateTaxStationLiveStatus } from '../services/authAndBilling';
import { BrandWatermark } from './BrandWatermark';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import { PostVerifyKraServices } from './PostVerifyKraServices';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';
import { InvalidPinNewPinPrompt } from './InvalidPinNewPinPrompt';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';

interface TaxStationCheckerProps {
  apiSettings: ApiSettings;
  isAdmin?: boolean;
  taxStationLive?: boolean;
  onTaxStationLiveChange?: (live: boolean) => void;
  onLogActivity: (entry: {
    mode: 'tax-station';
    input: string;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
    pin?: string;
    taxpayerName?: string;
    status?: string;
  }) => void;
  onSelectPinForVerify?: (pin: string) => void;
  onSelectPinForObligations?: (pin: string) => void;
  onSaveToPocket?: (entry: Omit<SavedPinRecord, 'savedAt'>) => Promise<void> | void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onRequireAuth: () => void;
  onRequirePayment: (credits?: CreditsSummary) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOpenServices?: (context: VerifiedOrderContext) => void;
}

const SAMPLE_PINS: Array<{ pinNo: string; label: string }> = [
  { pinNo: 'A744610021G', label: 'West of Nairobi' },
  { pinNo: 'A521040203F', label: 'Sample 2 (Valid)' },
  { pinNo: 'P318295670X', label: 'Sample 3 (Company)' },
  { pinNo: 'A000000000X', label: 'Invalid (84002)' },
];

const KRA_PIN_REGEX = /^[AP]\d{9}[A-Z]$/;

export const TaxStationChecker: React.FC<TaxStationCheckerProps> = ({
  apiSettings,
  isAdmin = false,
  taxStationLive = false,
  onTaxStationLiveChange,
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
  const [kraPin, setKraPin] = useState<string>('');
  const [targetEnv, setTargetEnv] = useState<VatExemptionTargetEnv>(
    isAdmin ? 'sandbox' : apiSettings.mode === 'sandbox' ? 'simulator' : 'production'
  );
  const [showCustomCreds, setShowCustomCreds] = useState<boolean>(false);
  const [customKey, setCustomKey] = useState<string>('');
  const [customSecret, setCustomSecret] = useState<string>('');
  const [showRawJson, setShowRawJson] = useState<boolean>(true);
  const [togglingLive, setTogglingLive] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [offerNewPin, setOfferNewPin] = useState<boolean>(false);
  const [result, setResult] = useState<TaxStationResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const runCheck = async (
    rawPin: string,
    overrideEnv?: VatExemptionTargetEnv
  ) => {
    const cleanPin = rawPin.trim().toUpperCase();
    if (!cleanPin) {
      setOfferNewPin(false);
      setError('Please enter an 11-character KRA PIN number.');
      return;
    }
    if (!KRA_PIN_REGEX.test(cleanPin)) {
      setOfferNewPin(true);
      setError('Enter a valid 11-character KRA PIN (e.g. A744610021G or P318295670X).');
      return;
    }

    const activeEnv = isAdmin ? overrideEnv || targetEnv : undefined;
    setKraPin(cleanPin);
    setLoading(true);
    setError(null);
    setOfferNewPin(false);
    setResult(null);

    try {
      const data = await checkTaxStation(cleanPin, {
        settings: apiSettings,
        targetEnv: activeEnv,
        consumerKey: isAdmin && showCustomCreds ? customKey : undefined,
        consumerSecret: isAdmin && showCustomCreds ? customSecret : undefined,
      });

      if (data._credits) {
        onCreditsUpdated(data._credits);
      }

      setResult(data);

      const isValid = Boolean(
        data.isValid ??
          (data.ResponseCode === '84000' || data.Status?.toUpperCase() === 'OK')
      );
      const stationData = data.STATIONDATA;
      const stationName = stationData?.stationName || '';
      const resolvedPin = stationData?.kraPin || data.kraPin || cleanPin;

      onLogActivity({
        mode: 'tax-station',
        input: cleanPin,
        success: isValid,
        resultTitle: isValid
          ? `${stationName || 'Tax Station Found'} (${data.ResponseCode})`
          : `Inactive / Wrong PIN (${data.ResponseCode})`,
        resultDetail: isValid
          ? `KRA Tax Service Office: ${stationName || 'Verified'}`
          : data.Message,
        pin: resolvedPin,
        taxpayerName: stationName ? `Tax Station: ${stationName}` : undefined,
        status: data.Status,
      });

      onNotify({
        type: isValid ? 'success' : 'error',
        title: isValid ? 'KRA Tax Station Found' : 'Inactive / Wrong PIN',
        badge: `${data.ResponseCode} · ${data.Status}`,
        message: isValid
          ? `${resolvedPin} → ${stationName || data.Message}`
          : data.Message,
      });
    } catch (err: any) {
      if (err instanceof KraBlockedError || err?.code === 'USER_BLOCKED' || err?.status === 403) {
        setOfferNewPin(false);
        setError(err.message);
        onNotify({
          type: 'error',
          title: 'Account Suspended',
          message: err.message,
        });
        return;
      }

      if (err instanceof KraAuthRequiredError || err?.code === 'AUTH_REQUIRED') {
        setOfferNewPin(false);
        onRequireAuth();
        onNotify({
          type: 'warning',
          title: 'Sign In Required',
          message: 'Log in or purchase checks from KSh 20 via M-Pesa to look up KRA Tax Stations (KSh 50+ unlocks +10 free checks for new accounts).',
        });
        return;
      }

      if (err instanceof KraPaymentRequiredError || err?.code === 'PAYMENT_REQUIRED') {
        setOfferNewPin(false);
        onRequirePayment(err.credits);
        onNotify({
          type: 'warning',
          title: 'Credits Used Up',
          message: 'Purchase additional checks from KSh 20 via Paystack to continue.',
        });
        return;
      }

      const message = err?.message || 'Error fetching KRA Tax Station.';
      setOfferNewPin(true);
      setError(message);
      onLogActivity({
        mode: 'tax-station',
        input: cleanPin,
        success: false,
        resultTitle: 'Tax Station Check Error',
        resultDetail: message,
        pin: cleanPin,
      });
      onNotify({
        type: 'error',
        title: 'Tax Station Lookup Failed',
        message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runCheck(kraPin);
  };

  const handleClear = () => {
    setKraPin('');
    setResult(null);
    setError(null);
    setOfferNewPin(false);
    inputRef.current?.focus();
  };

  const handleCopy = (value: string, key: string) => {
    const cleanVal = value.trim();
    navigator.clipboard.writeText(cleanVal);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
    if (key === 'pin' && /^[AP]\d{9}[A-Z]$/i.test(cleanVal)) {
      const cleanPin = cleanVal.toUpperCase();
      triggerPinCopiedOrderPopup({
        pin: cleanPin,
        taxpayerType: cleanPin.startsWith('P') ? 'COMP' : 'KE',
        status: stationData?.stationName
          ? `Tax Station: ${stationData.stationName}`
          : 'Tax Station Verified',
      });
    }
  };

  const handleToggleLiveStatus = async () => {
    if (!isAdmin) return;
    setTogglingLive(true);
    try {
      const next = !taxStationLive;
      const res = await updateTaxStationLiveStatus(next);
      onTaxStationLiveChange?.(Boolean(res.features.taxStationLive));
      onNotify({
        type: res.features.taxStationLive ? 'success' : 'info',
        title: res.features.taxStationLive
          ? 'Tax Station Checker Published Live'
          : 'Reverted to Admin Testing Mode',
        message: res.features.taxStationLive
          ? 'All signed-in and Paystack users can now access the Tax Station tab.'
          : 'Tax Station Checker is now hidden from regular users for Admin-only testing.',
      });
    } catch (err: any) {
      onNotify({
        type: 'error',
        title: 'Status Update Failed',
        message: err?.message || 'Could not update Tax Station go-live status.',
      });
    } finally {
      setTogglingLive(false);
    }
  };

  const isResultValid = Boolean(
    result &&
      (result.isValid ??
        (result.ResponseCode === '84000' || result.Status?.toUpperCase() === 'OK'))
  );
  const stationData = result?.STATIONDATA;
  const activePin = (stationData?.kraPin || result?.kraPin || kraPin).trim().toUpperCase();
  const pinLooksValid = KRA_PIN_REGEX.test(activePin);

  return (
    <div className="space-y-5">
      {/* Admin Pre-Live Gate & Environment Controls */}
      {isAdmin && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                <FlaskConical className="w-3.5 h-3.5" />
                <span>
                  {taxStationLive
                    ? 'Live for All Users (Admin Controls)'
                    : 'Pre-Live Admin Test Mode (Hidden From Public Users)'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                Know KRA Tax Service Office API Staging &amp; Go-Live Switch
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Test against KRA Sandbox (<code>sbx.kra.go.ke/dtd/checker/v1/station</code>) or Production (<code>api.kra.go.ke</code>) before publishing live to customers.
              </p>
            </div>

            <button
              type="button"
              id="tax-station-go-live-btn"
              onClick={() => void handleToggleLiveStatus()}
              disabled={togglingLive}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                taxStationLive
                  ? 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white border border-slate-700'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>
                {togglingLive
                  ? 'Updating...'
                  : taxStationLive
                  ? 'Switch Back to Admin-Only Test'
                  : 'Approve & Go Live for All Users'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {/* Target Endpoint Selector */}
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Target KRA Endpoint
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(
                  [
                    { id: 'sandbox', label: 'KRA Sandbox' },
                    { id: 'production', label: 'KRA Production' },
                    { id: 'simulator', label: 'Simulator' },
                  ] as { id: VatExemptionTargetEnv; label: string }[]
                ).map((envOpt) => (
                  <button
                    key={envOpt.id}
                    type="button"
                    onClick={() => setTargetEnv(envOpt.id)}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      targetEnv === envOpt.id
                        ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {envOpt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* One-Click KRA Sample Data Buttons */}
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                One-Click KRA Sample Test PINs
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PINS.map((sample) => (
                  <button
                    key={sample.pinNo}
                    type="button"
                    disabled={loading}
                    onClick={() => void runCheck(sample.pinNo)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#F6821F]/10 hover:border-[#F6821F] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span className="font-mono">{sample.pinNo}</span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 ml-1.5">
                      {sample.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Optional Temporary Consumer Key / Secret Override */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCustomCreds((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#F6821F] cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>
                {showCustomCreds
                  ? 'Hide Custom KRA Station / Sandbox App Keys'
                  : 'Test With Custom Sandbox / Station App Consumer Key & Secret'}
              </span>
              {showCustomCreds ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showCustomCreds && (
              <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Leave blank to use server environment keys (<code>KRA_TAX_STATION_SANDBOX_CONSUMER_KEY</code> / <code>KRA_TAX_STATION_PROD_CONSUMER_KEY</code>). Temporary test keys entered here are used only for the single test request and never saved.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                    placeholder="KRA Consumer Key (optional)"
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                  />
                  <input
                    type="password"
                    value={customSecret}
                    onChange={(e) => setCustomSecret(e.target.value)}
                    placeholder="KRA Consumer Secret (optional)"
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Know KRA Tax Service Office Form Card */}
      <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800">
        <BrandWatermark className="w-56 h-56 -bottom-10 -right-10 opacity-[0.04]" />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#F6821F] shrink-0" />
                <span>Know KRA Tax Service Office (Station Finder)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Fetch the official KRA Tax Station assigned to any individual or company KRA PIN.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="tax-station-pin-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                KRA PIN Number (kraPin)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  ref={inputRef}
                  id="tax-station-pin-input"
                  type="text"
                  value={kraPin}
                  onChange={(e) => setKraPin(e.target.value.toUpperCase())}
                  placeholder="e.g. A744610021G or P318295670X"
                  maxLength={11}
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-sm font-bold tracking-wide text-slate-900 dark:text-white placeholder-slate-400 uppercase focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    id="tax-station-submit-btn"
                    disabled={loading}
                    className="flex-1 sm:flex-initial min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-extrabold text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>{loading ? 'Checking...' : 'Find Tax Station'}</span>
                  </button>

                  {(kraPin || result || error) && (
                    <button
                      type="button"
                      onClick={handleClear}
                      disabled={loading}
                      className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      aria-label="Clear Tax Station PIN input"
                    >
                      <Eraser className="w-4 h-4" />
                      <span className="hidden sm:inline">Clear</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>

          {loading && (
            <div className="pt-2">
              <KraBrandLoader message="Fetching KRA Tax Service Office..." />
            </div>
          )}

          {error && !loading && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Could not fetch Tax Station</div>
                <p className="leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {error && !loading && offerNewPin && (
            <InvalidPinNewPinPrompt
              checkedPin={kraPin}
              reason={error}
              onOpenAllServices={onOpenServices}
            />
          )}
        </div>
      </div>

      {/* Verification Output Card */}
      {result && !loading && (
        <div
          className={`bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-sm border space-y-5 ${
            isResultValid
              ? 'border-emerald-200 dark:border-emerald-900/70'
              : 'border-red-200 dark:border-red-900/70'
          }`}
        >
          {/* Status Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  isResultValid
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                    : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                }`}
              >
                {isResultValid ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <XCircle className="w-6 h-6" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {result.Message}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums ${
                      isResultValid
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                    }`}
                  >
                    Code {result.ResponseCode} · {result.Status}
                  </span>
                  {result.isSimulated && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                      Simulator
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  KRA PIN Checked:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {activePin}
                  </strong>
                </p>
              </div>
            </div>
          </div>

          {/* Station Result Details */}
          {stationData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      KRA Tax Service Office (stationName)
                    </span>
                    <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#0BA4DB] shrink-0" />
                      <span>{stationData.stationName || '—'}</span>
                    </div>
                  </div>
                  {stationData.stationName && (
                    <button
                      type="button"
                      onClick={() => handleCopy(stationData.stationName, 'station')}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#F6821F] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'station' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Station</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Taxpayer KRA PIN
                    </span>
                    <div className="text-base sm:text-lg font-mono font-black text-[#F6821F] mt-0.5 tabular-nums">
                      {stationData.kraPin || activePin || '—'}
                    </div>
                  </div>
                  {(stationData.kraPin || activePin) && (
                    <button
                      type="button"
                      onClick={() => handleCopy(stationData.kraPin || activePin, 'pin')}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#F6821F] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'pin' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy PIN</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {isResultValid && pinLooksValid && (
                <SharePinButton
                  id="share-tax-station-pin-card-btn"
                  variant="prominent"
                  layout="banner"
                  data={{
                    pin: activePin,
                    taxStation: stationData.stationName,
                    taxpayerType: activePin.startsWith('P') ? 'COMP' : 'KE',
                    status: stationData.stationName
                      ? `Station: ${stationData.stationName}`
                      : 'Active',
                  }}
                  onNotify={onNotify}
                />
              )}

              {pinLooksValid && (
                <div className="flex flex-wrap items-center gap-2">
                  {onSelectPinForVerify && (
                    <button
                      type="button"
                      onClick={() => onSelectPinForVerify(activePin)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Verify PIN Status</span>
                    </button>
                  )}

                  {onSelectPinForObligations && (
                    <button
                      type="button"
                      onClick={() => onSelectPinForObligations(activePin)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <FileCheck2 className="w-3.5 h-3.5 text-[#0BA4DB]" />
                      <span>Check Tax Obligations</span>
                    </button>
                  )}

                  {onSaveToPocket && (
                    <button
                      type="button"
                      onClick={() =>
                        void onSaveToPocket({
                          pin: activePin,
                          name: stationData.stationName
                            ? `Tax Station: ${stationData.stationName}`
                            : 'KRA Taxpayer',
                          idNumber: stationData.stationName || activePin,
                          taxpayerType: activePin.startsWith('P') ? 'COMP' : 'KE',
                          status: stationData.stationName
                            ? `Station: ${stationData.stationName}`
                            : 'Station Verified',
                        })
                      }
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5 text-[#F6821F]" />
                      <span>Save PIN to Pocket</span>
                    </button>
                  )}

                  {onOpenServices && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenServices({
                          pin: activePin,
                          taxpayerType: activePin.startsWith('P') ? 'COMP' : 'KE',
                          status: stationData.stationName
                            ? `Tax Station: ${stationData.stationName}`
                            : 'Tax Station Verified',
                        })
                      }
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>Order Services</span>
                    </button>
                  )}
                </div>
              )}

              {isResultValid && pinLooksValid && (
                <PostVerifyKraServices
                  context={{
                    pin: activePin,
                    status: stationData.stationName
                      ? `Tax Station: ${stationData.stationName}`
                      : 'Tax Station Verified',
                  }}
                  onOpenAllServices={onOpenServices}
                />
              )}
            </div>
          )}

          {!isResultValid && (
            <InvalidPinNewPinPrompt
              checkedPin={activePin || kraPin}
              reason={result.Message}
              onOpenAllServices={onOpenServices}
            />
          )}

          {/* Admin Pre-Live API Diagnostics & Raw JSON Inspector */}
          {isAdmin && result._diagnostics && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#F6821F] cursor-pointer"
                >
                  <Terminal className="w-4 h-4 text-[#F6821F]" />
                  <span>
                    Admin API Diagnostics ({result._diagnostics.targetEnv.toUpperCase()} · HTTP{' '}
                    {result._diagnostics.httpStatus} · {result._diagnostics.latencyMs}ms)
                  </span>
                  {showRawJson ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleCopy(JSON.stringify(result._diagnostics?.rawResponse, null, 2), 'raw-json')
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {copiedKey === 'raw-json' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied JSON</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
              </div>

              {showRawJson && (
                <div className="space-y-2 text-[11px]">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400 font-mono">
                    <span>Endpoint: {result._diagnostics.endpointUrl}</span>
                    <span>Auth Source: {result._diagnostics.credentialSource}</span>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-80 border border-slate-800">
                    {JSON.stringify(result._diagnostics.rawResponse, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
