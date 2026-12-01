import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Terminal,
  Copy,
  Check,
  Eye,
  EyeOff,
  RefreshCw,
  Trash2,
  CreditCard,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Code2,
  Clock,
  Mail,
  Tag,
} from 'lucide-react';
import { AuthUser, DeveloperApiKeyRecord, PublicAuthConfig } from '../types';
import {
  fetchUserDeveloperApiKeys,
  initializeApiKeyPayment,
  regenerateUserApiKey,
  revokeUserApiKey,
  verifyPaystackPayment,
  setStoredSessionToken,
} from '../services/authAndBilling';
import { SmartToastItem } from './SmartToast';

interface DeveloperApiPortalProps {
  user: AuthUser | null;
  authConfig: PublicAuthConfig | null;
  returnedApiKey?: DeveloperApiKeyRecord | null;
  onOpenAuth: () => void;
  onOpenPrivacyNotice: () => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
}

const LOCAL_API_KEYS_STORAGE = 'kra_checker_local_purchased_api_keys';

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function readLocalPurchasedKeys(): DeveloperApiKeyRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_API_KEYS_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalPurchasedKey(record: DeveloperApiKeyRecord): void {
  try {
    const current = readLocalPurchasedKeys().filter((k) => k.id !== record.id);
    localStorage.setItem(LOCAL_API_KEYS_STORAGE, JSON.stringify([record, ...current].slice(0, 10)));
  } catch {
    // Ignore storage issues
  }
}

export const DeveloperApiPortal: React.FC<DeveloperApiPortalProps> = ({
  user,
  authConfig,
  returnedApiKey,
  onOpenAuth,
  onOpenPrivacyNotice,
  onNotify,
}) => {
  const annualPriceKes = authConfig?.pricing?.apiKeyAnnualPriceKes ?? 1000;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://krachecker.mwashcyber.co.ke';

  const [apiKeys, setApiKeys] = useState<DeveloperApiKeyRecord[]>(() => readLocalPurchasedKeys());
  const [loadingKeys, setLoadingKeys] = useState<boolean>(false);
  const [email, setEmail] = useState<string>(user?.email || '');
  const [label, setLabel] = useState<string>('Production System API Key');
  const [purchasing, setPurchasing] = useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTx, setPendingTx] = useState<{
    reference: string;
    authorization_url: string;
    amountKes: number;
    label: string;
  } | null>(null);

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ id: string; type: 'regenerate' | 'revoke' } | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [codeLang, setCodeLang] = useState<'curl' | 'node' | 'python' | 'php'>('curl');

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user?.email]);

  const loadKeys = useCallback(async () => {
    setLoadingKeys(true);
    try {
      const serverKeys = user ? await fetchUserDeveloperApiKeys() : [];
      const localKeys = readLocalPurchasedKeys();
      const byId = new Map<string, DeveloperApiKeyRecord>();
      for (const k of [...serverKeys, ...localKeys]) {
        if (k?.id && !byId.has(k.id)) {
          byId.set(k.id, k);
        }
      }
      if (returnedApiKey?.id) {
        byId.set(returnedApiKey.id, returnedApiKey);
        saveLocalPurchasedKey(returnedApiKey);
      }
      setApiKeys(Array.from(byId.values()).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
    } finally {
      setLoadingKeys(false);
    }
  }, [user?.sub, returnedApiKey?.id]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  useEffect(() => {
    if (returnedApiKey?.id) {
      setRevealedIds((prev) => ({ ...prev, [returnedApiKey.id]: true }));
      saveLocalPurchasedKey(returnedApiKey);
    }
  }, [returnedApiKey]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handlePurchaseKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = (email || user?.email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address to issue and manage your KSh 1,000/year API key.');
      return;
    }

    const cleanLabel = label.trim() || 'Production API Key';
    setPurchasing(true);

    try {
      const data = await initializeApiKeyPayment(cleanEmail, cleanLabel);

      // Inside embedded iframes (like preview panes), Paystack denies framing and window.top
      // navigation may be silently blocked by browser sandboxing, leaving the spinner stuck.
      // Present the direct checkout link (target="_blank") + instant Verify button instead.
      if (isRunningInIframe()) {
        setPendingTx({
          reference: data.reference,
          authorization_url: data.authorization_url,
          amountKes: data.amountKes,
          label: data.label,
        });
        setPurchasing(false);
        return;
      }

      window.location.assign(data.authorization_url);
    } catch (err: any) {
      setError(err.message || 'Unable to start Paystack checkout for annual API key.');
      setPurchasing(false);
    }
  };

  const handleVerifyPending = async () => {
    if (!pendingTx) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyPaystackPayment(pendingTx.reference);
      if (res.ok && res.apiKeyRecord) {
        if (res._sessionToken) setStoredSessionToken(res._sessionToken);
        saveLocalPurchasedKey(res.apiKeyRecord);
        setRevealedIds((prev) => ({ ...prev, [res.apiKeyRecord!.id]: true }));
        setPendingTx(null);
        await loadKeys();
        onNotify?.({
          type: 'success',
          title: 'Annual API Key Activated',
          badge: res.apiKeyRecord.label,
          message: 'Your 1-year Developer API Key is ready for use.',
        });
      }
    } catch (err: any) {
      setError(err.message || 'Payment not confirmed yet. Complete checkout in Paystack and tap Verify Payment.');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmKeyAction = async () => {
    if (!confirmAction) return;
    const { id, type } = confirmAction;
    setBusyKeyId(id);
    setError(null);
    try {
      if (type === 'regenerate') {
        const updated = await regenerateUserApiKey(id);
        saveLocalPurchasedKey(updated);
        setRevealedIds((prev) => ({ ...prev, [id]: true }));
        onNotify?.({
          type: 'success',
          title: 'API Key Rotated',
          message: 'Update external apps with your newly generated key.',
        });
      } else {
        await revokeUserApiKey(id);
        onNotify?.({
          type: 'warning',
          title: 'API Key Revoked',
          message: 'This key can no longer authenticate KRA requests.',
        });
      }
      setConfirmAction(null);
      await loadKeys();
    } catch (err: any) {
      setError(err.message || 'Action failed. Sign in with the email that purchased this key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const sampleKey = apiKeys.find((k) => k.status === 'active')?.key || 'kra_live_your_purchased_api_key';

  const codeSnippets: Record<'curl' | 'node' | 'python' | 'php', string> = {
    curl: `# 1. Verify KRA PIN + Obligations
curl -X POST ${origin}/api/kra/pin-verify \\
  -H "X-API-Key: ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"pin": "A012345678Z", "mode": "live"}'

# 2. National ID / Registration to KRA PIN Lookup
curl -X POST ${origin}/api/kra/id-lookup \\
  -H "X-API-Key: ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"idNumber": "28941052", "taxpayerType": "KE", "mode": "live"}'

# 3. Verify VAT Exemption Certificate
curl -X POST ${origin}/api/kra/vat-exemption \\
  -H "X-API-Key: ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"VatExemptionCertificateNo": "7434R22801A3K46", "mode": "live"}'

# 4. Check Import Certificates by PIN
curl -X POST ${origin}/api/kra/import-certificate \\
  -H "X-API-Key: ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"pin_no": "P560500026Y", "mode": "live"}'

# 5. Know KRA Tax Service Office (Station)
curl -X POST ${origin}/api/kra/tax-station \\
  -H "X-API-Key: ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"kraPin": "A744610021G", "mode": "live"}'`,
    node: `// Node.js / TypeScript (fetch)
const headers = {
  'Content-Type': 'application/json',
  'X-API-Key': '${sampleKey}',
};

// Verify KRA PIN & Tax Obligations
const pinRes = await fetch('${origin}/api/kra/pin-verify', {
  method: 'POST',
  headers,
  body: JSON.stringify({ pin: 'A012345678Z', mode: 'live' }),
});
const pinData = await pinRes.json();

// Lookup KRA PIN by National ID
const idRes = await fetch('${origin}/api/kra/id-lookup', {
  method: 'POST',
  headers,
  body: JSON.stringify({ idNumber: '28941052', taxpayerType: 'KE', mode: 'live' }),
});
const idData = await idRes.json();

// Verify VAT Exemption Certificate
const vatRes = await fetch('${origin}/api/kra/vat-exemption', {
  method: 'POST',
  headers,
  body: JSON.stringify({ VatExemptionCertificateNo: '7434R22801A3K46', mode: 'live' }),
});
const vatData = await vatRes.json();

// Check Import Certificates by PIN
const importRes = await fetch('${origin}/api/kra/import-certificate', {
  method: 'POST',
  headers,
  body: JSON.stringify({ pin_no: 'P560500026Y', mode: 'live' }),
});
const importData = await importRes.json();

// Know KRA Tax Service Office (Station)
const stationRes = await fetch('${origin}/api/kra/tax-station', {
  method: 'POST',
  headers,
  body: JSON.stringify({ kraPin: 'A744610021G', mode: 'live' }),
});
const stationData = await stationRes.json();`,
    python: `import requests

BASE_URL = "${origin}"
HEADERS = {
    "X-API-Key": "${sampleKey}",
    "Content-Type": "application/json",
}

# Verify KRA PIN & Obligations
res = requests.post(
    f"{BASE_URL}/api/kra/pin-verify",
    headers=HEADERS,
    json={"pin": "A012345678Z", "mode": "live"},
    timeout=15,
)
print(res.json())

# Verify VAT Exemption Certificate
vat_res = requests.post(
    f"{BASE_URL}/api/kra/vat-exemption",
    headers=HEADERS,
    json={"VatExemptionCertificateNo": "7434R22801A3K46", "mode": "live"},
    timeout=15,
)
print(vat_res.json())

# Check Import Certificates by PIN
import_res = requests.post(
    f"{BASE_URL}/api/kra/import-certificate",
    headers=HEADERS,
    json={"pin_no": "P560500026Y", "mode": "live"},
    timeout=15,
)
print(import_res.json())

# Know KRA Tax Service Office (Station)
station_res = requests.post(
    f"{BASE_URL}/api/kra/tax-station",
    headers=HEADERS,
    json={"kraPin": "A744610021G", "mode": "live"},
    timeout=15,
)
print(station_res.json())`,
    php: `<?php
$ch = curl_init("${origin}/api/kra/tax-station");
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Content-Type: application/json",
    "X-API-Key: ${sampleKey}"
  ],
  CURLOPT_POSTFIELDS => json_encode(["kraPin" => "A744610021G", "mode" => "live"])
]);
$response = curl_exec($ch);
curl_close($ch);
echo $response;`,
  };

  return (
    <div className="space-y-5">
      {/* Purchase Annual Developer API Key Banner + Form */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F6821F]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>KRA PIN Checker Developer API</span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Generate Live API Keys &amp; Integrate into Your Systems
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Connect your ERP, SACCO, payroll, e-commerce checkout, or cyber portal directly to our live KRA GavaConnect verification API.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#0BA4DB]/10 to-[#F6821F]/10 border border-[#F6821F]/30 shrink-0 text-right">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
              Annual API License
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
              KSh {annualPriceKes.toLocaleString()}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400"> / year</span>
            </div>
            <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              365 days active &middot; Paystack M-Pesa &amp; Card
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {pendingTx ? (
          <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sky-900 dark:text-sky-200">
                Complete Paystack Payment to Activate &ldquo;{pendingTx.label}&rdquo;
              </span>
              <span className="font-mono text-[10px] text-slate-500">{pendingTx.reference}</span>
            </div>
            <p className="text-sky-800 dark:text-sky-300">
              Pay <strong>KSh {pendingTx.amountKes.toLocaleString()}</strong> (1-year subscription), then tap Verify Payment to issue your <code className="font-mono font-bold">kra_live_...</code> key.
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={pendingTx.authorization_url}
                target="_blank"
                rel="noopener noreferrer"
                id="api-key-open-paystack-link"
                className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Paystack Checkout</span>
              </a>
              <button
                type="button"
                onClick={handleVerifyPending}
                disabled={verifying}
                className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                <span>{verifying ? 'Verifying...' : 'Verify Payment & Issue Key'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingTx(null)}
                className="px-3 py-2.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePurchaseKey} noValidate className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                API Key Label / App Name
              </label>
              <div className="relative">
                <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. SACCO Portal API"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Developer Email (For Receipt &amp; Key Sync)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="developer@company.co.ke"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={purchasing}
              id="buy-annual-api-key-btn"
              className="min-h-[42px] py-2.5 px-4 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {purchasing ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Opening Paystack...</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4" />
                  <span>Create API Key • KSh {annualPriceKes.toLocaleString()}/yr</span>
                </>
              )}
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              Secured by Paystack &middot; Processed under{' '}
              <button
                type="button"
                onClick={onOpenPrivacyNotice}
                className="font-bold text-[#F6821F] hover:underline cursor-pointer"
              >
                Kenya Data Protection Act, 2019 (ODPC)
              </button>
            </span>
          </div>
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="font-bold text-[#0BA4DB] hover:underline cursor-pointer"
            >
              Sign in to sync existing API keys across devices &rarr;
            </button>
          )}
        </div>
      </div>

      {/* User's Issued API Keys */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#F6821F]" />
              <span>Your Developer API Keys ({apiKeys.length})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Each active key stays valid for 1 full year (365 days) from activation. Keep your <code className="font-mono">kra_live_...</code> token private.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadKeys()}
            disabled={loadingKeys}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingKeys ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {apiKeys.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              No Developer API Keys issued yet
            </div>
            <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Use the Paystack checkout form above to activate an annual KRA Developer API Key for KSh {annualPriceKes.toLocaleString()}/year and start making automated REST calls immediately.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {apiKeys.map((k) => {
              const isExpired = Date.now() > Date.parse(k.expiresAt);
              const isActive = k.status === 'active' && !isExpired;
              const isRevealed = Boolean(revealedIds[k.id]);

              return (
                <div
                  key={k.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{k.label}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            isActive
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{k.status !== 'active' ? 'Revoked' : isExpired ? 'Expired' : 'Active (Annual)'}</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {k.email} &middot; Ref <span className="font-mono">{k.reference}</span>
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                      <div className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {k.requestCount || 0} API request{k.requestCount === 1 ? '' : 's'}
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>Expires {new Date(k.expiresAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Secret Token Box */}
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs">
                    <span className="flex-1 min-w-[180px] break-all select-all">
                      {isRevealed ? k.key : k.keyPreview}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealedIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(k.key, k.id)}
                      className="px-2.5 py-1 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-[11px] font-sans font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === k.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === k.id ? 'Copied' : 'Copy Key'}</span>
                    </button>
                  </div>

                  {isActive && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {k.lastUsedAt
                          ? `Last used: ${new Date(k.lastUsedAt).toLocaleString()}`
                          : 'Ready for first request'}
                      </div>

                      {confirmAction?.id === k.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                            {confirmAction.type === 'regenerate' ? 'Rotate secret token?' : 'Permanently revoke key?'}
                          </span>
                          <button
                            type="button"
                            disabled={busyKeyId === k.id}
                            onClick={handleConfirmKeyAction}
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                          >
                            {busyKeyId === k.id ? 'Working...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ id: k.id, type: 'regenerate' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-semibold text-[11px] cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Regenerate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ id: k.id, type: 'revoke' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/50 hover:bg-red-100 text-red-600 dark:text-red-400 font-semibold text-[11px] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive REST API Documentation */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#F6821F]" />
              <span>REST API Documentation</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Authenticate requests using <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">X-API-Key: kra_live_...</code> or <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">Authorization: Bearer kra_live_...</code>
            </p>
          </div>
        </div>

        {/* Endpoints Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px]">POST</span>
              <span>/api/kra/id-lookup</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Find a taxpayer&apos;s KRA PIN &amp; legal name using National ID, Alien ID, or Company Reg No.
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"idNumber":"28941052","taxpayerType":"KE","mode":"live"}`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px]">POST</span>
              <span>/api/kra/pin-verify</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Verify an 11-character KRA PIN status (Active/Invalid), taxpayer type, and obligations.
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"pin":"A012345678Z","mode":"live"}`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
              <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px]">POST</span>
              <span>/api/kra/obligations</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Query registered tax obligations (Income Tax, PAYE, VAT, MRI, TOT) for a KRA PIN.
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"pin":"P051234567X","mode":"live"}`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
                <span className="px-1.5 py-0.5 rounded bg-[#F6821F] text-white text-[10px]">POST</span>
                <span>/api/kra/vat-exemption</span>
              </div>
              {!authConfig?.features?.vatExemptionLive && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  Admin Pre-Live Test
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Validate a KRA VAT Exemption Certificate number (code 83000/83002), taxpayer PIN, and approved certificates.
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"VatExemptionCertificateNo":"7434R22801A3K46","mode":"live"}`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px]">POST</span>
                <span>/api/kra/import-certificate</span>
              </div>
              {!authConfig?.features?.importCertificateLive && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  Admin Pre-Live Test
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Retrieve Import Certificate details (certiNo, issueDt, statusFlag, productCode) for a KRA PIN (code 83000/83002).
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"pin_no":"P560500026Y","mode":"live"}`}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
                <span className="px-1.5 py-0.5 rounded bg-[#0BA4DB] text-white text-[10px]">POST</span>
                <span>/api/kra/tax-station</span>
              </div>
              {!authConfig?.features?.taxStationLive && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  Admin Pre-Live Test
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Fetch a taxpayer&apos;s KRA Tax Service Office (<code className="font-mono">STATIONDATA.stationName</code>) by KRA PIN (code 84000/84002).
            </p>
            <div className="p-2 rounded-lg bg-slate-900 text-slate-200 font-mono text-[10px] overflow-x-auto">
              {`{"kraPin":"A744610021G","mode":"live"}`}
            </div>
          </div>
        </div>

        {/* Multi-Language Code Samples */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'curl', label: 'cURL' },
                  { id: 'node', label: 'Node.js' },
                  { id: 'python', label: 'Python' },
                  { id: 'php', label: 'PHP' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setCodeLang(lang.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    codeLang === lang.id
                      ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleCopy(codeSnippets[codeLang], `snippet-${codeLang}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-bold text-[#F6821F] cursor-pointer"
            >
              {copiedId === `snippet-${codeLang}` ? <Check className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
              <span>{copiedId === `snippet-${codeLang}` ? 'Copied Code' : 'Copy Code'}</span>
            </button>
          </div>

          <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
            {codeSnippets[codeLang]}
          </pre>
        </div>
      </div>
    </div>
  );
};
