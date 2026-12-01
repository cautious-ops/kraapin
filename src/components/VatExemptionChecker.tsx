import React, { useState, useRef } from 'react';
import {
  FileBadge2,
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
  Briefcase,
} from 'lucide-react';
import {
  ApiSettings,
  CreditsSummary,
  SavedPinRecord,
  VatExemptionResult,
  VatExemptionTargetEnv,
} from '../types';
import {
  checkVatExemption,
  KraAuthRequiredError,
  KraPaymentRequiredError,
  KraBlockedError,
} from '../services/kraApi';
import { updateVatExemptionLiveStatus } from '../services/authAndBilling';
import { BrandWatermark } from './BrandWatermark';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import { PostVerifyKraServices } from './PostVerifyKraServices';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';

interface VatExemptionCheckerProps {
  apiSettings: ApiSettings;
  isAdmin?: boolean;
  vatExemptionLive?: boolean;
  onVatExemptionLiveChange?: (live: boolean) => void;
  onLogActivity: (entry: {
    mode: 'vat-exemption';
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

const SAMPLE_CERTS: Array<{ certNo: string; label: string }> = [
  { certNo: '7434R22801A3K46', label: 'Sample 1 (Valid)' },
  { certNo: 'AR8437352682K04', label: 'Sample 2 (Valid)' },
  { certNo: 'INVALID999', label: 'Invalid (83002)' },
];

export const VatExemptionChecker: React.FC<VatExemptionCheckerProps> = ({
  apiSettings,
  isAdmin = false,
  vatExemptionLive = false,
  onVatExemptionLiveChange,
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
  const [certNo, setCertNo] = useState<string>('');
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
  const [result, setResult] = useState<VatExemptionResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const runCheck = async (
    rawCert: string,
    overrideEnv?: VatExemptionTargetEnv
  ) => {
    const cleanCert = rawCert.trim().toUpperCase();
    if (!cleanCert) {
      setError('Please enter a VAT Exemption Certificate number.');
      return;
    }

    const activeEnv = isAdmin ? overrideEnv || targetEnv : undefined;
    setCertNo(cleanCert);
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = await checkVatExemption(cleanCert, {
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
          (data.response_code === '83000' || data.response_status?.toUpperCase() === 'OK')
      );
      const details = data.vatExemptionCertificateDetails;
      const count = details?.vatExemptionCheckerDtls?.length || 0;

      onLogActivity({
        mode: 'vat-exemption',
        input: cleanCert,
        success: isValid,
        resultTitle: isValid
          ? `${details?.taxPayerName || 'Valid VAT Exemption'} (${data.response_code})`
          : `Invalid Certificate (${data.response_code})`,
        resultDetail: isValid
          ? `${details?.pinNo ? `PIN: ${details.pinNo} · ` : ''}${count} exemption record(s)`
          : data.response_message,
        pin: details?.pinNo || undefined,
        taxpayerName: details?.taxPayerName || undefined,
        status: data.response_status,
      });

      onNotify({
        type: isValid ? 'success' : 'error',
        title: isValid ? 'Valid VAT Exemption Certificate' : 'Invalid VAT Exemption Certificate',
        badge: `${data.response_code} · ${data.response_status}`,
        message: isValid
          ? `${details?.taxPayerName || cleanCert} (${details?.pinNo || 'Verified'})`
          : data.response_message,
      });
    } catch (err: any) {
      if (err instanceof KraBlockedError || err?.code === 'USER_BLOCKED' || err?.status === 403) {
        setError(err.message);
        onNotify({
          type: 'error',
          title: 'Account Suspended',
          message: err.message,
        });
        return;
      }

      if (err instanceof KraAuthRequiredError || err?.code === 'AUTH_REQUIRED') {
        onRequireAuth();
        onNotify({
          type: 'warning',
          title: 'Sign In Required',
          message: 'Log in or purchase checks from KSh 20 via M-Pesa to verify VAT certificates (KSh 50+ unlocks +10 free checks for new accounts).',
        });
        return;
      }

      if (err instanceof KraPaymentRequiredError || err?.code === 'PAYMENT_REQUIRED') {
        onRequirePayment(err.credits);
        onNotify({
          type: 'warning',
          title: 'Credits Used Up',
          message: 'Purchase additional checks from KSh 20 via Paystack to continue.',
        });
        return;
      }

      const message = err?.message || 'Error verifying VAT Exemption Certificate.';
      setError(message);
      onLogActivity({
        mode: 'vat-exemption',
        input: cleanCert,
        success: false,
        resultTitle: 'VAT Check Error',
        resultDetail: message,
      });
      onNotify({
        type: 'error',
        title: 'VAT Exemption Check Failed',
        message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runCheck(certNo);
  };

  const handleClear = () => {
    setCertNo('');
    setResult(null);
    setError(null);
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
        taxpayerName: details?.taxPayerName,
        idNumber: result?.VatExemptionCertificateNo || certNo,
        taxpayerType: cleanPin.startsWith('P') ? 'COMP' : 'KE',
        status: isResultValid ? 'VAT Exempt Approved' : result?.response_status,
      });
    }
  };

  const handleToggleLiveStatus = async () => {
    if (!isAdmin) return;
    setTogglingLive(true);
    try {
      const next = !vatExemptionLive;
      const res = await updateVatExemptionLiveStatus(next);
      onVatExemptionLiveChange?.(res.features.vatExemptionLive);
      onNotify({
        type: res.features.vatExemptionLive ? 'success' : 'info',
        title: res.features.vatExemptionLive
          ? 'VAT Exemption Checker Published Live'
          : 'Reverted to Admin Testing Mode',
        message: res.features.vatExemptionLive
          ? 'All signed-in and Paystack users can now access the VAT Exemption Checker tab.'
          : 'VAT Exemption Checker is now hidden from regular users for Admin-only testing.',
      });
    } catch (err: any) {
      onNotify({
        type: 'error',
        title: 'Status Update Failed',
        message: err?.message || 'Could not update VAT Exemption go-live status.',
      });
    } finally {
      setTogglingLive(false);
    }
  };

  const isResultValid = Boolean(
    result &&
      (result.isValid ??
        (result.response_code === '83000' || result.response_status?.toUpperCase() === 'OK'))
  );
  const details = result?.vatExemptionCertificateDetails;
  const rows = details?.vatExemptionCheckerDtls || [];
  const pinLooksValid = Boolean(details?.pinNo && /^[AP]\d{9}[A-Z]$/.test(details.pinNo.trim().toUpperCase()));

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
                  {vatExemptionLive
                    ? 'Live for All Users (Admin Controls)'
                    : 'Pre-Live Admin Test Mode (Hidden From Public Users)'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                VAT Exemption API Staging &amp; Go-Live Switch
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Test against KRA Sandbox (<code>sbx.kra.go.ke/checker/v1/vatexemption</code>) or Production (<code>api.kra.go.ke</code>) before publishing live to customers.
              </p>
            </div>

            <button
              type="button"
              id="vat-exemption-go-live-btn"
              onClick={() => void handleToggleLiveStatus()}
              disabled={togglingLive}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                vatExemptionLive
                  ? 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white border border-slate-700'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>
                {togglingLive
                  ? 'Updating...'
                  : vatExemptionLive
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
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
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
                One-Click KRA Sample Test Data
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_CERTS.map((sample) => (
                  <button
                    key={sample.certNo}
                    type="button"
                    disabled={loading}
                    onClick={() => void runCheck(sample.certNo)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#F6821F]/10 hover:border-[#F6821F] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span className="font-mono">{sample.certNo}</span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 ml-1.5">
                      {sample.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Optional Temporary Consumer Key / Secret Override for Immediate Sandbox Testing */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCustomCreds((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#F6821F] cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>
                {showCustomCreds
                  ? 'Hide Custom KRA VAT / Sandbox App Keys'
                  : 'Test With Custom Sandbox / VAT App Consumer Key & Secret'}
              </span>
              {showCustomCreds ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showCustomCreds && (
              <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Leave blank to use server environment keys (<code>KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY</code> / <code>KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY</code>). Temporary test keys entered here are used only for the single test request and never saved.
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

      {/* Main VAT Exemption Verification Form Card */}
      <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800">
        <BrandWatermark className="w-56 h-56 -bottom-10 -right-10 opacity-[0.04]" />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <FileBadge2 className="w-5 h-5 text-[#F6821F] shrink-0" />
                <span>KRA VAT Exemption Certificate Checker</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verify the validity, taxpayer PIN, and approved certificate records for any KRA VAT Exemption Certificate number.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="vat-exemption-cert-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                VAT Exemption Certificate Number
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  ref={inputRef}
                  id="vat-exemption-cert-input"
                  type="text"
                  value={certNo}
                  onChange={(e) => setCertNo(e.target.value.toUpperCase())}
                  placeholder="e.g. 7434R22801A3K46 or AR8437352682K04"
                  maxLength={40}
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-sm font-bold tracking-wide text-slate-900 dark:text-white placeholder-slate-400 uppercase focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    id="vat-exemption-submit-btn"
                    disabled={loading}
                    className="flex-1 sm:flex-initial min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-extrabold text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <FileBadge2 className="w-4 h-4 shrink-0" />
                    <span>{loading ? 'Verifying...' : 'Verify Certificate'}</span>
                  </button>

                  {(certNo || result || error) && (
                    <button
                      type="button"
                      onClick={handleClear}
                      disabled={loading}
                      className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                      aria-label="Clear VAT certificate input"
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
              <KraBrandLoader message="Checking VAT Exemption Certificate with KRA..." />
            </div>
          )}

          {error && !loading && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Could not verify certificate</div>
                <p className="leading-relaxed">{error}</p>
              </div>
            </div>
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
                    {result.response_message}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums ${
                      isResultValid
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                    }`}
                  >
                    Code {result.response_code} · {result.response_status}
                  </span>
                  {result.isSimulated && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                      Simulator
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Certificate Checked:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {result.VatExemptionCertificateNo || certNo}
                  </strong>
                </p>
              </div>
            </div>
          </div>

          {/* Taxpayer Summary & Quick PIN Actions */}
          {details && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Taxpayer Name
                  </span>
                  <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-1 break-words">
                    {details.taxPayerName || '—'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Taxpayer KRA PIN
                    </span>
                    <div className="text-base sm:text-lg font-mono font-black text-[#F6821F] mt-0.5 tabular-nums">
                      {details.pinNo || '—'}
                    </div>
                  </div>
                  {details.pinNo && (
                    <button
                      type="button"
                      onClick={() => handleCopy(details.pinNo, 'pin')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#F6821F] cursor-pointer"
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
                  id="share-vat-exemption-pin-card-btn"
                  variant="prominent"
                  layout="banner"
                  data={{
                    pin: details.pinNo.toUpperCase(),
                    taxpayerName: details.taxPayerName,
                    idNumber: result.VatExemptionCertificateNo || certNo,
                    taxpayerType: details.pinNo.toUpperCase().startsWith('P') ? 'COMP' : 'KE',
                    status: 'VAT Exempt Approved',
                  }}
                  onNotify={onNotify}
                />
              )}

              {pinLooksValid && (
                <div className="flex flex-wrap items-center gap-2">
                  {onSelectPinForVerify && (
                    <button
                      type="button"
                      onClick={() => onSelectPinForVerify(details.pinNo.toUpperCase())}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Verify PIN Status</span>
                    </button>
                  )}

                  {onSelectPinForObligations && (
                    <button
                      type="button"
                      onClick={() => onSelectPinForObligations(details.pinNo.toUpperCase())}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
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
                          pin: details.pinNo.toUpperCase(),
                          name: details.taxPayerName || 'VAT Exempt Taxpayer',
                          idNumber: result.VatExemptionCertificateNo || certNo,
                          taxpayerType: details.pinNo.toUpperCase().startsWith('P') ? 'COMP' : 'KE',
                          status: 'VAT Exempt Approved',
                        })
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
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
                          pin: details.pinNo.toUpperCase(),
                          taxpayerName: details.taxPayerName,
                          idNumber: result.VatExemptionCertificateNo || certNo,
                          taxpayerType: details.pinNo.toUpperCase().startsWith('P') ? 'COMP' : 'KE',
                          status: 'VAT Exempt Approved',
                        })
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>Order Services</span>
                    </button>
                  )}
                </div>
              )}

              {/* VAT Exemption Certificate Details Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Certificate Records ({rows.length})
                </h4>
                {rows.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    No certificate line records returned for this entry.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                        <tr>
                          <th className="p-3">Certificate No (certiNo)</th>
                          <th className="p-3">Issued Timestamp (issueDt)</th>
                          <th className="p-3">Status (statusFlag)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {rows.map((row, idx) => {
                          const approved = row.statusFlag.toLowerCase().includes('approv');
                          return (
                            <tr
                              key={`${row.certiNo}-${idx}`}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="p-3 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                {row.certiNo || '—'}
                              </td>
                              <td className="p-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                                {row.issueDt || '—'}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                    approved
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                  }`}
                                >
                                  {row.statusFlag || 'Unknown'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {pinLooksValid && (
                <PostVerifyKraServices
                  context={{
                    pin: details.pinNo.toUpperCase(),
                    taxpayerName: details.taxPayerName,
                    status: 'VAT Exemption Verified',
                  }}
                  onOpenAllServices={onOpenServices}
                />
              )}
            </div>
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
