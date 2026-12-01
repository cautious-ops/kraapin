import React, { useState, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  PackageCheck,
  Mail,
  Globe,
  Download,
  Smartphone,
  Rocket,
  MessageCircle,
} from 'lucide-react';
import { AuthUser, PublicAuthConfig, SiteLicenseRecord } from '../types';
import { initializeSiteLicensePayment, verifyPaystackPayment } from '../services/authAndBilling';

interface CloneLicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser | null;
  config: PublicAuthConfig | null;
  initialLicense?: SiteLicenseRecord | null;
}

const WHATSAPP_NUMBER = '254707637143';

export const CloneLicenseModal: React.FC<CloneLicenseModalProps> = ({
  isOpen,
  onClose,
  user,
  config,
  initialLicense = null,
}) => {
  const [email, setEmail] = useState<string>(user?.email || '');
  const [targetDomain, setTargetDomain] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTx, setPendingTx] = useState<{
    reference: string;
    authorization_url: string;
    amountKes: number;
  } | null>(null);
  const [issuedLicense, setIssuedLicense] = useState<SiteLicenseRecord | null>(initialLicense);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [copiedCallbacks, setCopiedCallbacks] = useState(false);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user?.email]);

  useEffect(() => {
    if (initialLicense) {
      setIssuedLicense(initialLicense);
    }
  }, [initialLicense]);

  if (!isOpen) return null;

  const licenseFeeKes = config?.pricing?.siteLicensePriceKes ?? 5000;

  const isRunningInIframe = () => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  };

  const handleBuyLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address to receive your clone license.');
      return;
    }

    setLoading(true);
    try {
      const res = await initializeSiteLicensePayment(
        cleanEmail,
        targetDomain.trim() || 'your-domain.vercel.app'
      );

      if (!isRunningInIframe()) {
        window.location.assign(res.authorization_url);
        return;
      }

      setPendingTx({
        reference: res.reference,
        authorization_url: res.authorization_url,
        amountKes: res.amountKes,
      });
      setLoading(false);
    } catch (err: any) {
      setError(err.message || 'Unable to start Paystack checkout for site license.');
      setLoading(false);
    }
  };

  const handleManualVerify = async () => {
    if (!pendingTx) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyPaystackPayment(pendingTx.reference);
      if (res.ok && res.license) {
        setIssuedLicense(res.license);
        setPendingTx(null);
      }
    } catch (err: any) {
      setError(err.message || 'Payment not confirmed yet.');
    } finally {
      setVerifying(false);
    }
  };

  const buildBuyerEnvBlock = (license: SiteLicenseRecord) => {
    const cleanDomain = license.targetDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    return `APP_URL="https://${cleanDomain}"
APP_DOMAIN="${cleanDomain}"
ADMIN_EMAIL="${license.email}"

# 1. Login OAuth Keys (Customer accounts + KSh 50+ first-purchase 10 Free Bonus)
LOGIN_DOMAIN="your-login-domain.com"
LOGIN_CLIENT_ID="your_login_client_id"
LOGIN_CLIENT_SECRET="your_login_client_secret"
SESSION_SECRET="replace_with_32_char_random_secret"

# 2. Paystack Keys (Your M-Pesa / Card collections for KSh 10/check)
PAYSTACK_SECRET_KEY="sk_live_your_paystack_secret_key"
PAYSTACK_PUBLIC_KEY="pk_live_your_paystack_public_key"
SITE_LICENSE_PRICE_KES="5000"

    # 3. KRA GavaConnect API Keys (Required — add your own KRA app keys during install)
REQUIRE_CUSTOM_KRA_KEYS="true"
KRA_API_BASE_URL="https://api.kra.go.ke"
KRA_ID_CONSUMER_KEY="your_kra_id_checker_consumer_key"
KRA_ID_CONSUMER_SECRET="your_kra_id_checker_consumer_secret"
KRA_PIN_CONSUMER_KEY="your_kra_pin_checker_consumer_key"
KRA_PIN_CONSUMER_SECRET="your_kra_pin_checker_consumer_secret"

# 4. External System Developer API Keys (Optional — comma-separated keys for X-API-Key calls)
DEVELOPER_API_KEYS=""

# 5. Cloud Customer & Log Storage (Recommended for Vercel serverless persistence)
KV_REST_API_URL=""
KV_REST_API_TOKEN=""`;
  };

  const handleDownloadSetupBundle = () => {
    if (!issuedLicense) return;
    const cleanDomain = issuedLicense.targetDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const content = `KRA PIN CHECKER — COMMERCIAL CLONE LICENSE & SELF-DEPLOY GUIDE
===================================================================
License Key: ${issuedLicense.licenseKey}
Licensed Email: ${issuedLicense.email}
Target Domain: ${cleanDomain}
Paystack Reference: ${issuedLicense.reference}
Issued At: ${issuedLicense.createdAt}

HOW TO DEPLOY ON YOUR OWN (3 EASY STEPS)
----------------------------------------
Step 1: Deploy Project to Vercel
  - Push or import the licensed KRA PIN Checker repository to GitHub.
  - Go to https://vercel.com/new and import your repository.
  - Framework Preset: Vite | Build Command: npm run build | Output Directory: dist

Step 2: Paste Your Environment Variables in Vercel
  Go to Vercel -> Project Settings -> Environment Variables and add:

${buildBuyerEnvBlock(issuedLicense)}

Step 3: Configure Callback URLs & Redeploy
  - In your Login Provider -> Allowed Callback URLs:
    https://${cleanDomain}/auth/callback
  - In Paystack Dashboard -> Settings -> API Keys & Webhooks -> Callback URL:
    https://${cleanDomain}/payment/callback
  - Trigger "Redeploy" in Vercel so the environment variables activate.

NEED ASSISTANCE?
----------------
WhatsApp Mwash Cyber Support (+254 707 637 143) with your License Key (${issuedLicense.licenseKey}) for done-for-you Vercel & custom domain setup.
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kra-pin-checker-license-${issuedLicense.licenseKey}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cleanIssuedDomain = issuedLicense
    ? issuedLicense.targetDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
    : 'your-domain.vercel.app';

  const vercelOneClickUrl = config?.githubRepoUrl
    ? `https://vercel.com/new/clone?repository-url=${encodeURIComponent(config.githubRepoUrl)}&env=APP_URL,APP_DOMAIN,ADMIN_EMAIL,REQUIRE_CUSTOM_KRA_KEYS,LOGIN_DOMAIN,LOGIN_CLIENT_ID,LOGIN_CLIENT_SECRET,PAYSTACK_SECRET_KEY,PAYSTACK_PUBLIC_KEY,SESSION_SECRET,KRA_ID_CONSUMER_KEY,KRA_ID_CONSUMER_SECRET,KRA_PIN_CONSUMER_KEY,KRA_PIN_CONSUMER_SECRET,DEVELOPER_API_KEYS,KV_REST_API_URL,KV_REST_API_TOKEN`
    : 'https://vercel.com/new';

  const whatsappHelpUrl = issuedLicense
    ? `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
        `Hello Mwash Cyber, I purchased a KRA PIN Checker Clone License (${issuedLicense.licenseKey}) for domain "${cleanIssuedDomain}" (Email: ${issuedLicense.email}). Please assist with deployment / repo access.`
      )}`
    : `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
        'Hello Mwash Cyber, I would like more details about deploying my own copy of KRA PIN Checker.'
      )}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex items-center justify-between border-b border-slate-700">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#F6821F]/20 border border-[#F6821F]/40 text-[#F6821F]">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold leading-tight">Clone KRA PIN Checker</h3>
              <p className="text-xs text-slate-300">
                Commercial deployment license • One-time fee: KSh {licenseFeeKes.toLocaleString()}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            aria-label="Close clone modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Included Features */}
          {!issuedLicense && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white text-xs">
                What&apos;s Included in Your Clone License
              </div>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Full KRA PIN Checker (ID-to-PIN, PIN Verification &amp; Bulk Excel Export)</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Built-in Login (10 Free on First KSh 50+ Purchase) + M-Pesa/Paystack Collections</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Ready-made Vercel self-deploy kit + your own Admin dashboard &amp; domain</span>
                </li>
              </ul>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <div>{error}</div>
            </div>
          )}

          {issuedLicense ? (
            <div className="space-y-3.5">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3">
                <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-200 text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                  <span>Clone License Issued!</span>
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold">License Key</div>
                    <div className="font-mono font-black text-sm text-[#F6821F]">{issuedLicense.licenseKey}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(issuedLicense.licenseKey);
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 2000);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Post-Purchase Self-Deployment Guide */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                  <Rocket className="w-4 h-4 text-[#F6821F]" />
                  <span>Deploy Your Own Copy (3-Step Self-Service)</span>
                </div>

                <ol className="space-y-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#F6821F] text-white font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div className="space-y-1.5 flex-1">
                      <div>
                        <strong>Deploy on Vercel:</strong> Import the codebase into your Vercel account (Preset: <code className="font-mono">Vite</code>, Output: <code className="font-mono">dist</code>).
                      </div>
                      <a
                        href={vercelOneClickUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white font-bold text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{config?.githubRepoUrl ? '1-Click Deploy to Vercel' : 'Open Vercel New Project'}</span>
                      </a>
                    </div>
                  </li>

                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#F6821F] text-white font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div className="space-y-1.5 flex-1">
                      <div>
                        <strong>Feed Your Own Keys on Install:</strong> Add your KRA GavaConnect, Paystack, Login &amp; Admin keys in Vercel &rarr; Environment Variables (updatable anytime by your admin):
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(buildBuyerEnvBlock(issuedLicense));
                          setCopiedEnv(true);
                          setTimeout(() => setCopiedEnv(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-100 dark:bg-orange-950/50 text-[#F6821F] font-bold text-[11px] cursor-pointer"
                      >
                        {copiedEnv ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedEnv ? 'Env Vars Copied!' : 'Copy Ready-Made Vercel .env Keys'}</span>
                      </button>
                    </div>
                  </li>

                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#F6821F] text-white font-bold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <div className="space-y-1.5 flex-1">
                      <div>
                        <strong>Whitelist Callbacks &amp; Redeploy:</strong> Add these URLs to your Login &amp; Paystack dashboards, then redeploy:
                      </div>
                      <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] space-y-0.5 break-all">
                        <div>https://{cleanIssuedDomain}/auth/callback</div>
                        <div>https://{cleanIssuedDomain}/payment/callback</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(
                            `https://${cleanIssuedDomain}/auth/callback, https://${cleanIssuedDomain}/payment/callback`
                          );
                          setCopiedCallbacks(true);
                          setTimeout(() => setCopiedCallbacks(false), 2000);
                        }}
                        className="text-[11px] font-bold text-[#F6821F] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedCallbacks ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedCallbacks ? 'Callbacks Copied' : 'Copy Callback URLs'}</span>
                      </button>
                    </div>
                  </li>
                </ol>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSetupBundle}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Deploy Kit (.txt)</span>
                </button>

                <a
                  href={whatsappHelpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EB956] text-white font-bold flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Request Setup Help</span>
                </a>
              </div>
            </div>
          ) : pendingTx ? (
            <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sky-900 dark:text-sky-200">Awaiting Paystack Confirmation</span>
                <span className="font-mono text-[10px] text-slate-500">{pendingTx.reference}</span>
              </div>
              <p className="text-[11px] text-sky-800 dark:text-sky-300">
                Complete payment of <strong>KSh {pendingTx.amountKes.toLocaleString()}</strong> in Paystack to generate your commercial clone license key and deploy kit.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={pendingTx.authorization_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Paystack</span>
                </a>
                <button
                  type="button"
                  onClick={handleManualVerify}
                  disabled={verifying}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                  <span>{verifying ? 'Verifying...' : 'Verify Payment'}</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleBuyLicense} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  Your Email (For License &amp; Admin Access)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="founder@yourcompany.co.ke"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-base sm:text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  Target Deployment Domain
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetDomain}
                    onChange={(e) => setTargetDomain(e.target.value)}
                    placeholder="checker.yourbusiness.co.ke"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-base sm:text-xs font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                id="buy-clone-license-btn"
                className="w-full py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Initializing Paystack...</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-4 h-4" />
                    <span>Pay KSh {licenseFeeKes.toLocaleString()} via Paystack to Clone</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
