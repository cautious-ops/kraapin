import React, { useEffect, useState } from 'react';
import { X, Settings, Radio, Shield, Copy, Check, Server, CheckCircle2, AlertCircle, KeyRound } from 'lucide-react';
import { ApiSettings, AuthUser, DeveloperApiKeyRecord, PublicAuthConfig } from '../types';
import { saveApiSettings } from '../services/kraApi';
import { DeveloperApiPortal } from './DeveloperApiPortal';
import { SmartToastItem } from './SmartToast';

export type SettingsModalTab = 'developer-api' | 'setup' | 'deploy';

interface ApiDocsAndSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiSettings: ApiSettings;
  authConfig: PublicAuthConfig | null;
  onUpdateSettings: (newSettings: ApiSettings) => void;
  user: AuthUser | null;
  isAdmin?: boolean;
  returnedApiKey?: DeveloperApiKeyRecord | null;
  initialTab?: SettingsModalTab;
  onOpenAuth: () => void;
  onOpenPrivacyNotice: () => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
}

export const ApiDocsAndSettingsModal: React.FC<ApiDocsAndSettingsModalProps> = ({
  isOpen,
  onClose,
  apiSettings,
  authConfig,
  onUpdateSettings,
  user,
  isAdmin = false,
  returnedApiKey = null,
  initialTab = 'developer-api',
  onOpenAuth,
  onOpenPrivacyNotice,
  onNotify,
}) => {
  const [formData, setFormData] = useState<ApiSettings>({ ...apiSettings });
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<SettingsModalTab>(
    !isAdmin ? 'developer-api' : initialTab
  );

  useEffect(() => {
    if (isOpen) {
      setFormData({ ...apiSettings });
      setActiveTab(!isAdmin ? 'developer-api' : initialTab);
    }
  }, [isOpen, initialTab, isAdmin, apiSettings]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveApiSettings(formData);
    onUpdateSettings(formData);
    setSavedToast(true);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 1000);
  };

  const handleCopyText = (text: string, sectionId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(sectionId);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  const setup = authConfig?.setupStatus;
  const currentCallback = `${window.location.origin}/auth/callback`;
  const currentPaymentCallback = `${window.location.origin}/payment/callback`;

  const initialEnvTemplate = `APP_URL="${window.location.origin}"
APP_DOMAIN="${formData.domain || window.location.hostname}"

# 1. Login Service Keys (Required for user accounts + first-purchase bonus)
LOGIN_DOMAIN="your-login-domain.com"
LOGIN_CLIENT_ID="your_login_client_id"
LOGIN_CLIENT_SECRET="your_login_client_secret"
SESSION_SECRET="replace_with_32_char_random_secret"

# 2. Paystack Keys (Required for KSh 10/check & Clone License payments)
PAYSTACK_SECRET_KEY="sk_test_or_sk_live_your_paystack_secret_key"
PAYSTACK_PUBLIC_KEY="pk_test_or_pk_live_your_paystack_public_key"
SITE_LICENSE_PRICE_KES="5000"

# 3. KRA Gateway Keys (Required on cloned installs — supply your own GavaConnect keys)
REQUIRE_CUSTOM_KRA_KEYS="false"
KRA_SANDBOX_BASE_URL="https://sbx.kra.go.ke"
KRA_ID_CONSUMER_KEY=""
KRA_ID_CONSUMER_SECRET=""
KRA_PIN_CONSUMER_KEY=""
KRA_PIN_CONSUMER_SECRET=""

# API 1: VAT Exemption Certificate Checker (/checker/v1/vatexemption)
KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY=""
KRA_VAT_EXEMPTION_PROD_CONSUMER_SECRET=""
KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY=""
KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_SECRET=""
KRA_VAT_EXEMPTION_GO_LIVE="false"

# API 2: Import Certificate Checker by PIN (/cbc/checker/v1/importcertificate/pin)
KRA_IMPORT_CERT_PROD_CONSUMER_KEY=""
KRA_IMPORT_CERT_PROD_CONSUMER_SECRET=""
KRA_IMPORT_CERT_SANDBOX_CONSUMER_KEY=""
KRA_IMPORT_CERT_SANDBOX_CONSUMER_SECRET=""
KRA_IMPORT_CERT_GO_LIVE="false"

# API 3: Know KRA Tax Service Office / Station (/dtd/checker/v1/station)
KRA_TAX_STATION_PROD_CONSUMER_KEY=""
KRA_TAX_STATION_PROD_CONSUMER_SECRET=""
KRA_TAX_STATION_SANDBOX_CONSUMER_KEY=""
KRA_TAX_STATION_SANDBOX_CONSUMER_SECRET=""
KRA_TAX_STATION_GO_LIVE="false"

# 4. External System Developer API Keys (Comma-separated keys for external systems)
DEVELOPER_API_KEYS=""

# 5. Permanent Cloud Database (Auto-detects Postgres, Upstash/KV, Redis, or Vercel Blob)
POSTGRES_URL=""
KV_REST_API_URL=""
KV_REST_API_TOKEN=""
REDIS_URL=""
BLOB_READ_WRITE_TOKEN=""
`;

  const StatusRow = ({
    label,
    envName,
    ok,
    warning,
    hint,
  }: {
    label: string;
    envName: string;
    ok?: boolean;
    warning?: boolean;
    hint?: string;
  }) => (
    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
      <div className="min-w-0">
        <div className="font-semibold text-slate-900 dark:text-white text-xs truncate">{label}</div>
        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">{envName}</div>
        {hint && (
          <div className="font-mono text-[10px] text-red-600 dark:text-red-400 mt-0.5 break-words">
            {hint}
          </div>
        )}
      </div>
      {warning ? (
        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-bold text-[10px]">
          <AlertCircle className="w-3 h-3" />
          <span>Sync Error</span>
        </span>
      ) : ok ? (
        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
          <CheckCircle2 className="w-3 h-3" />
          <span>Saved</span>
        </span>
      ) : (
        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
          <AlertCircle className="w-3 h-3" />
          <span>Add in Env</span>
        </span>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-[#F6821F] to-[#E86C10] text-white flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Settings className="w-5 h-5" />
              <span>
                {isAdmin
                  ? 'Developer Settings, API Keys & Admin Setup'
                  : 'Developer Settings & API Keys'}
              </span>
            </h3>
            <p className="text-xs text-white/90 mt-0.5">
              {isAdmin
                ? 'Manage Developer API keys (KSh 1,000/yr), REST API docs, gateway mode, and environment keys.'
                : 'Generate KSh 1,000/yr Developer API keys via Paystack and view REST API endpoints.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/20 hover:bg-black/30 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inner Navigation Tabs */}
        <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 pt-2 gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('developer-api')}
            className={`px-3.5 py-2.5 border-b-2 transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'developer-api'
                ? 'border-[#F6821F] text-[#F6821F]'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Developer API &amp; Keys (KSh 1,000/yr)</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('setup')}
                className={`px-3.5 py-2.5 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'setup'
                    ? 'border-[#F6821F] text-[#F6821F]'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Initial Setup &amp; Mode
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('deploy')}
                className={`px-3.5 py-2.5 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'deploy'
                    ? 'border-[#F6821F] text-[#F6821F]'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Env Keys Template
              </button>
            </>
          )}
        </div>

        {/* Tab Content Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 text-xs">
          {activeTab === 'developer-api' && (
            <DeveloperApiPortal
              user={user}
              authConfig={authConfig}
              returnedApiKey={returnedApiKey}
              onOpenAuth={() => {
                onClose();
                onOpenAuth();
              }}
              onOpenPrivacyNotice={onOpenPrivacyNotice}
              onNotify={onNotify}
            />
          )}

          {isAdmin && activeTab === 'setup' && (
            <form onSubmit={handleSave} className="space-y-4">
              {/* Server Environment Status Checklist */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Initial Setup Key Status (Server Env)
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('deploy')}
                    className="text-[#F6821F] hover:underline font-bold text-[11px] cursor-pointer"
                  >
                    View .env Template →
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add or update keys in <strong>Vercel → Project Settings → Environment Variables</strong> (or <code className="font-mono">.env</code>) and redeploy. Cloned installations must provide their own <code className="font-mono">KRA_*</code>, Login, Paystack, and <code className="font-mono">ADMIN_EMAIL</code> environment keys.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <StatusRow label="Login Domain" envName="LOGIN_DOMAIN" ok={setup?.loginDomain} />
                  <StatusRow label="Login Client ID" envName="LOGIN_CLIENT_ID" ok={setup?.loginClientId} />
                  <StatusRow label="Login Client Secret" envName="LOGIN_CLIENT_SECRET" ok={setup?.loginClientSecret} />
                  <StatusRow label="Paystack Secret Key" envName="PAYSTACK_SECRET_KEY" ok={setup?.paystackSecretKey} />
                  <StatusRow label="Paystack Public Key" envName="PAYSTACK_PUBLIC_KEY" ok={setup?.paystackPublicKey} />
                  <StatusRow label="KRA ID & PIN Keys" envName="KRA_ID / KRA_PIN" ok={setup?.kraKeysSaved} />
                  <StatusRow
                    label="KRA VAT Exemption Keys"
                    envName="KRA_VAT_EXEMPTION_PROD / _SANDBOX"
                    ok={setup?.vatKeysSaved}
                  />
                  <StatusRow
                    label="KRA Import Certificate Keys"
                    envName="KRA_IMPORT_CERT_PROD / _SANDBOX"
                    ok={setup?.importCertKeysSaved}
                  />
                  <StatusRow
                    label="KRA Tax Station Keys"
                    envName="KRA_TAX_STATION_PROD / _SANDBOX"
                    ok={setup?.taxStationKeysSaved}
                  />
                  <StatusRow
                    label="External API Keys"
                    envName="DEVELOPER_API_KEYS"
                    ok={setup?.developerApiKeys}
                  />
                  <StatusRow
                    label={
                      setup?.databaseBackend?.label
                        ? `Database: ${setup.databaseBackend.label}`
                        : 'Permanent Cloud Database'
                    }
                    envName={
                      setup?.databaseBackend?.envHint ||
                      'POSTGRES_URL / KV_REST_API_URL / REDIS_URL / BLOB'
                    }
                    ok={setup?.cloudPersistence}
                    warning={
                      Boolean(setup?.cloudPersistence) &&
                      (setup?.databaseSyncStatus?.lastWriteOk === false ||
                        setup?.databaseSyncStatus?.lastLoadOk === false)
                    }
                    hint={setup?.databaseSyncStatus?.lastError}
                  />
                </div>
              </div>

              {/* Gateway Mode Switch */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <label className="block font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-2">
                  KRA Lookup Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, mode: 'sandbox' })}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                      formData.mode === 'sandbox'
                        ? 'border-[#F6821F] bg-orange-50/50 dark:bg-orange-950/20 text-[#F6821F] ring-2 ring-[#F6821F]/20'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Radio className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Sandbox Engine</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Deterministic test PINs for rapid development &amp; QA.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, mode: 'live' })}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${
                      formData.mode === 'live'
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-600 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Radio className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Live KRA Gateway</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Connects via saved server KRA OAuth credentials.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Custom Domain Configuration */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <label className="block text-[11px] font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Display Domain
                </label>
                <input
                  type="text"
                  value={formData.domain || ''}
                  onChange={(e) => setFormData({ ...formData, domain: e.target.value })}
                  placeholder={window.location.hostname}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-base sm:text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="save-api-settings-btn"
                  className="px-5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {savedToast ? <Check className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                  <span>{savedToast ? 'Saved!' : 'Save Preferences'}</span>
                </button>
              </div>
            </form>
          )}

          {isAdmin && activeTab === 'deploy' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#F6821F]" />
                  <span>Multi-Domain Login &amp; Paystack Callback URLs</span>
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add all of these comma-separated URLs to your Login Provider &rarr; Application &rarr; Allowed Callback URLs so the same keys work seamlessly on AI Studio, Vercel, and your custom domain:
                </p>
                <div className="space-y-1.5 text-[11px]">
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Current Origin Callback: </span>
                    <code className="font-mono bg-slate-200/70 dark:bg-slate-900 px-1.5 py-0.5 rounded break-all">{currentCallback}</code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Vercel Production: </span>
                    <code className="font-mono bg-slate-200/70 dark:bg-slate-900 px-1.5 py-0.5 rounded break-all">https://krachecker.vercel.app/auth/callback</code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Custom Domain: </span>
                    <code className="font-mono bg-slate-200/70 dark:bg-slate-900 px-1.5 py-0.5 rounded break-all">https://krachecker.mwashcyber.co.ke/auth/callback</code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Paystack Callback URL: </span>
                    <code className="font-mono bg-slate-200/70 dark:bg-slate-900 px-1.5 py-0.5 rounded break-all">{currentPaymentCallback}</code>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Environment Variables (.env / Hosting Secrets)
                  </span>
                  <button
                    onClick={() => handleCopyText(initialEnvTemplate, 'env')}
                    className="text-[#F6821F] hover:underline flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  >
                    {copiedSection === 'env' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSection === 'env' ? 'Copied' : 'Copy Template'}</span>
                  </button>
                </div>

                <pre className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-[11px] overflow-x-auto">
                  {initialEnvTemplate}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
