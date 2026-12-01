import React, { useState } from 'react';
import {
  Wallet,
  Plus,
  Copy,
  Check,
  Trash2,
  FileCheck2,
  ShieldCheck,
  AlertCircle,
  User,
  Globe,
  Building2,
  Briefcase,
} from 'lucide-react';
import { ApiSettings, CreditsSummary, SavedPinRecord, TaxpayerType } from '../types';
import { savePinToPocket, removePinFromPocket } from '../services/authAndBilling';
import { KraAuthRequiredError, KraPaymentRequiredError, KraBlockedError } from '../services/kraApi';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';
import type { VerifiedOrderContext } from '../types';
import { SharePinButton } from './SharePinButton';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';

interface PinPocketProps {
  pocket: SavedPinRecord[];
  maxPins?: number;
  apiSettings: ApiSettings;
  isAuthenticated: boolean;
  onPocketChange: (nextPocket: SavedPinRecord[]) => void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onCheckObligations: (pin: string) => void;
  onVerifyPin: (pin: string) => void;
  onRequireAuth: () => void;
  onRequirePayment: (credits?: CreditsSummary) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOrderServices?: (context: VerifiedOrderContext) => void;
}

export const PinPocket: React.FC<PinPocketProps> = ({
  pocket,
  maxPins = 10,
  apiSettings,
  isAuthenticated,
  onPocketChange,
  onCreditsUpdated,
  onCheckObligations,
  onVerifyPin,
  onRequireAuth,
  onRequirePayment,
  onNotify,
  onOrderServices,
}) => {
  const [idNumber, setIdNumber] = useState('');
  const [taxpayerType, setTaxpayerType] = useState<TaxpayerType>('KE');
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState<string | null>(null);

  const handleSaveById = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanId = idNumber.trim();
    if (!cleanId) {
      setError('Enter your National ID or registration number to fetch and save your PIN.');
      return;
    }

    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }

    if (pocket.length >= maxPins) {
      setError(`Your KRA PIN Pocket already has ${maxPins} saved PINs. Remove one first to add another.`);
      return;
    }

    setLoading(true);
    setLoadingStatus(`Querying KRA for ID ${cleanId} & saving to your PIN Pocket...`);
    try {
      const res = await savePinToPocket({
        idNumber: cleanId,
        taxpayerType,
        mode: apiSettings.mode,
      });
      setLoadingStatus('Updating your KRA PIN Pocket...');

      if (res._credits) {
        onCreditsUpdated(res._credits);
      }

      onPocketChange(res.pocket);
      setIdNumber('');

      onNotify({
        type: 'success',
        title: res.alreadySaved ? 'PIN Already in Pocket' : 'Saved to KRA PIN Pocket',
        badge: res.savedItem?.pin,
        message: res.savedItem
          ? `${res.savedItem.name} (${res.pocket.length}/${maxPins} slots used)`
          : 'KRA PIN saved to your account pocket.',
      });
    } catch (err: any) {
      if (err instanceof KraBlockedError || err?.code === 'USER_BLOCKED' || err?.status === 403) {
        const msg = err.message || 'Your account has been suspended by the administrator.';
        setError(msg);
        onNotify({ type: 'error', title: 'Account Suspended', message: msg });
      } else if (err instanceof KraAuthRequiredError || err?.code === 'AUTH_REQUIRED' || err?.status === 401) {
        onRequireAuth();
      } else if (
        err instanceof KraPaymentRequiredError ||
        err?.code === 'PAYMENT_REQUIRED' ||
        err?.status === 402
      ) {
        onRequirePayment(err.credits);
      } else {
        const msg = err.message || 'Could not retrieve and save KRA PIN.';
        setError(msg);
        onNotify({ type: 'error', title: 'Save PIN Failed', message: msg });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (pin: string) => {
    const cleanPin = pin.trim().toUpperCase();
    navigator.clipboard.writeText(cleanPin);
    setCopiedPin(cleanPin);
    setTimeout(() => setCopiedPin(null), 1800);
    const savedItem = pocket.find((item) => item.pin.trim().toUpperCase() === cleanPin);
    if (/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
      triggerPinCopiedOrderPopup({
        pin: cleanPin,
        taxpayerName: savedItem?.name,
        idNumber: savedItem?.idNumber,
        taxpayerType: savedItem?.taxpayerType,
        status: savedItem?.status || 'Active',
        obligations: savedItem?.obligations,
      });
    } else {
      onNotify({
        type: 'info',
        title: 'KRA PIN Copied',
        badge: cleanPin,
        message: 'Copied from your KRA PIN Pocket.',
      });
    }
  };

  const handleRemove = async (pin: string) => {
    const optimistic = pocket.filter((item) => item.pin !== pin);
    onPocketChange(optimistic);
    if (isAuthenticated) {
      try {
        const serverPocket = await removePinFromPocket(pin);
        onPocketChange(serverPocket);
      } catch {
        // Keep optimistic state on transient error
      }
    }
    onNotify({
      type: 'info',
      title: 'PIN Removed',
      badge: pin,
      message: 'Removed from your KRA PIN Pocket.',
    });
  };

  const categories = [
    { code: 'KE' as TaxpayerType, label: 'Kenyan ID', icon: User },
    { code: 'NKE' as TaxpayerType, label: 'Alien ID', icon: Globe },
    { code: 'NKENR' as TaxpayerType, label: 'Passport', icon: Globe },
    { code: 'COMP' as TaxpayerType, label: 'Company', icon: Building2 },
  ];

  return (
    <div className="space-y-4">
      <KraBrandLoader
        open={loading}
        statusText={loadingStatus || `Looking up KRA PIN for ID ${idNumber.trim() || ''}...`}
      />
      {/* Add by ID Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#F6821F]" />
              <span>Save My PIN — KRA PIN Pocket</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter your ID number to automatically fetch and store up to {maxPins} KRA PINs on your account for anytime access.
            </p>
          </div>

          <div className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
            {pocket.length} / {maxPins} Saved
          </div>
        </div>

        <form onSubmit={handleSaveById} className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const Icon = cat.icon;
              const selected = taxpayerType === cat.code;
              return (
                <button
                  key={cat.code}
                  type="button"
                  onClick={() => setTaxpayerType(cat.code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#F6821F] text-white border-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder={taxpayerType === 'COMP' ? 'Enter Company Reg No. (e.g. CPR/2021/12345)' : 'Enter National ID Number (e.g. 28941052)'}
              className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-base font-mono focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              autoComplete="off"
            />
            <button
              type="submit"
              disabled={loading || !idNumber.trim() || pocket.length >= maxPins}
              id="save-my-pin-btn"
              className="min-h-[46px] px-5 py-3 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-sm"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Fetching &amp; Saving...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Fetch &amp; Save PIN</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Saved PINs List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">
          Saved KRA PINs ({pocket.length}/{maxPins})
        </h3>

        {pocket.length === 0 ? (
          <div className="py-10 text-center text-slate-400 dark:text-slate-500">
            <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Your KRA PIN Pocket is empty
            </p>
            <p className="text-xs mt-1">
              Enter your National ID above or tap &ldquo;Save PIN&rdquo; on any lookup result to store up to {maxPins} PINs here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pocket.map((item) => (
              <div
                key={item.pin}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-black text-base text-[#F6821F] tracking-wide">
                      {item.pin}
                    </div>
                    <div className="font-bold text-xs text-slate-900 dark:text-white truncate mt-0.5">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-x-2">
                      {item.idNumber && <span>ID: {item.idNumber}</span>}
                      <span>Status: {item.status || 'Active'}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemove(item.pin)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                    title="Remove from PIN Pocket"
                    aria-label={`Remove ${item.pin}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => handleCopy(item.pin)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedPin === item.pin ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedPin === item.pin ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onCheckObligations(item.pin)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileCheck2 className="w-3.5 h-3.5 text-[#F6821F]" />
                    <span>Obligations</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onVerifyPin(item.pin)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Verify</span>
                  </button>

                  <SharePinButton
                    variant="prominent"
                    label="Share"
                    data={{
                      pin: item.pin,
                      taxpayerName: item.name,
                      idNumber: item.idNumber,
                      taxpayerType: item.taxpayerType,
                      status: item.status,
                      obligations: item.obligations,
                      verifiedAt: item.savedAt,
                    }}
                    onNotify={onNotify}
                  />

                  {onOrderServices && (
                    <button
                      type="button"
                      onClick={() =>
                        onOrderServices({
                          pin: item.pin,
                          taxpayerName: item.name,
                          idNumber: item.idNumber,
                          taxpayerType: item.taxpayerType,
                          status: item.status,
                          obligations: item.obligations,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>Order Services</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
