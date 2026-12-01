import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, LogIn, Sparkles, CreditCard, AlertCircle, ExternalLink } from 'lucide-react';
import { AuthUser, CreditsSummary, PublicAuthConfig } from '../types';
import { getLoginAuthorizeUrl, savePendingGuestToken } from '../services/authAndBilling';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToPaystack: () => void;
  config: PublicAuthConfig | null;
  authError: string | null;
  onClearError: () => void;
  onOpenPrivacyNotice?: () => void;
  user?: AuthUser | null;
  credits?: CreditsSummary | null;
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onSwitchToPaystack,
  config,
  authError,
  onClearError,
  onOpenPrivacyNotice,
  user = null,
  credits = null,
}) => {
  const [loading, setLoading] = useState(false);
  const [waitingPopup, setWaitingPopup] = useState(false);
  const [preloadedUrl, setPreloadedUrl] = useState<string | null>(null);
  const [popupBlockedUrl, setPopupBlockedUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Pre-fetch authorize URL when modal opens so popup can launch synchronously on user tap
  useEffect(() => {
    if (!isOpen) {
      setWaitingPopup(false);
      setPopupBlockedUrl(null);
      setLoading(false);
      return;
    }

    if (user?.isGuest) {
      savePendingGuestToken();
    }

    let cancelled = false;
    getLoginAuthorizeUrl(false)
      .then((res) => {
        if (!cancelled && res.url) {
          setPreloadedUrl(res.url);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.sub, user?.isGuest]);

  if (!isOpen) return null;

  const combinedError = localError || authError;
  const pricePerCheck = config?.pricing?.pricePerCheckKes ?? 10;
  const minChecks = config?.pricing?.minChecks ?? 2;
  const minAmountKes = config?.pricing?.minAmountKes ?? 20;
  const bonusMinKes =
    credits?.firstPurchaseBonusMinKes ?? config?.pricing?.firstPurchaseBonusMinKes ?? 50;
  const displayError =
    combinedError && /unknown client|invalid_request|client_id|redirect_uri/i.test(combinedError)
      ? 'Sign-in is temporarily unavailable right now. Please try again later or pay directly via Paystack below.'
      : combinedError;

  const launchAuthPopup = (targetUrl: string): boolean => {
    const width = Math.min(520, window.screen.availWidth - 24);
    const height = Math.min(680, window.screen.availHeight - 48);
    const left = Math.max(0, Math.round((window.screen.width - width) / 2));
    const top = Math.max(0, Math.round((window.screen.height - height) / 2));
    const popup = window.open(
      targetUrl,
      'kra_pin_checker_login',
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
    );
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      return false;
    }
    popup.focus();
    return true;
  };

  const isGuestPass = Boolean(user?.isGuest);
  const guestPaidRemaining = isGuestPass ? Math.max(0, credits?.paidChecksRemaining ?? 0) : 0;
  const guestEligibleForBonus = Boolean(credits?.guestEligibleForFirstPurchaseBonus);

  const handleContinueWithLogin = async () => {
    setLocalError(null);
    setPopupBlockedUrl(null);
    onClearError();

    if (isGuestPass) {
      savePendingGuestToken();
    }

    const inIframe = isRunningInIframe();

    // Embedded WebViews/iframes block external login pages via X-Frame-Options,
    // so launch a popup window while standalone/mobile browsers redirect directly.
    if (inIframe) {
      if (preloadedUrl) {
        const target = preloadedUrl;
        setPreloadedUrl(null);
        const opened = launchAuthPopup(target);
        if (opened) {
          setWaitingPopup(true);
        } else {
          setPopupBlockedUrl(target);
        }
        return;
      }

      const pendingPopup = window.open(
        'about:blank',
        'kra_pin_checker_login',
        'width=520,height=680,scrollbars=yes,resizable=yes'
      );
      setLoading(true);
      try {
        const res = await getLoginAuthorizeUrl(false);
        if (!res.url) {
          if (pendingPopup && !pendingPopup.closed) pendingPopup.close();
          setLocalError(res.message || 'Login service is not configured on the server yet.');
          setLoading(false);
          return;
        }
        if (pendingPopup && !pendingPopup.closed) {
          pendingPopup.location.href = res.url;
          setWaitingPopup(true);
        } else {
          setPopupBlockedUrl(res.url);
        }
      } catch (err: any) {
        if (pendingPopup && !pendingPopup.closed) pendingPopup.close();
        setLocalError(err.message || 'Unable to start login flow.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Top-level browser / standalone mobile PWA: always fetch a fresh state + PKCE challenge and redirect cleanly
    setLoading(true);
    try {
      const res = await getLoginAuthorizeUrl(false);
      if (!res.url) {
        setLocalError(res.message || 'Login service is not configured on the server yet.');
        setLoading(false);
        return;
      }
      window.location.assign(res.url);
    } catch (err: any) {
      setLocalError(err.message || 'Unable to start login flow.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-[#F6821F] to-[#E86C10] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/15 border border-white/20">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold leading-tight">Login to KRA PIN Checker</h3>
              <p className="text-xs text-white/90">
                New accounts unlock 10 free checks on first purchase from KSh {bonusMinKes}, or start at KSh {minAmountKes} ({minChecks} checks)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/20 hover:bg-black/30 text-white transition-colors cursor-pointer"
            aria-label="Close login modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isGuestPass && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {guestEligibleForBonus
                      ? 'Keep Your Guest Pass + Unlock 10 Free Checks'
                      : 'Save Your Guest Pass to a Customer Account'}
                  </span>
                </span>
                {guestEligibleForBonus && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {guestPaidRemaining} + 10 = {guestPaidRemaining + 10}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-900/90 dark:text-emerald-200/90 leading-relaxed">
                {guestPaidRemaining > 0 && guestEligibleForBonus
                  ? `Your Guest Pass qualifies for the KSh ${bonusMinKes}+ first-purchase bonus! Log in now to combine your ${guestPaidRemaining} paid check${guestPaidRemaining === 1 ? '' : 's'} with +10 free checks (${guestPaidRemaining + 10} total) and save your PIN history.`
                  : guestPaidRemaining > 0
                  ? `You currently have ${guestPaidRemaining} paid check${guestPaidRemaining === 1 ? '' : 's'} on your Guest Pass. Log in to save them permanently (a purchase from KSh ${bonusMinKes} unlocks +10 free checks for new accounts).`
                  : `Log in to convert your Guest Pass into a permanent customer account. Your first purchase from KSh ${bonusMinKes} unlocks +10 free checks.`}
              </p>
            </div>
          )}

          {/* Two Ways to Check */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
              <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>KSh {bonusMinKes}+: +10 Free</span>
              </div>
              <p className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80">
                New accounts unlock 10 free checks on first purchase from KSh {bonusMinKes} (6 + 10 = 16 checks). Existing accounts keep their balance.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/50">
              <div className="flex items-center gap-1.5 font-bold text-[#0BA4DB] mb-1">
                <CreditCard className="w-3.5 h-3.5" />
                <span>Guest: From KSh {minAmountKes}</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Prefer not to log in? Pay directly via M-Pesa from KSh {minAmountKes} for {minChecks} checks (KSh {pricePerCheck}/check).
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <p className="leading-relaxed">
              <strong>One Account Policy:</strong> Do not create duplicate email addresses or multiple accounts to claim extra free bonuses. Duplicate accounts risk losing complimentary checks or getting permanently blocked.
            </p>
          </div>

          {displayError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <div>{displayError}</div>
            </div>
          )}

          {waitingPopup && (
            <div className="p-3.5 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/50 text-xs space-y-2">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <div className="w-3.5 h-3.5 border-2 border-[#F6821F]/30 border-t-[#F6821F] rounded-full animate-spin" />
                <span>Complete login in the popup window...</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Once you sign in, this page will update automatically.
              </p>
              {preloadedUrl && (
                <a
                  href={preloadedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F6821F] hover:underline"
                >
                  <span>Popup didn&apos;t appear? Open Login Window</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {popupBlockedUrl && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs space-y-2">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Popup Blocked by Browser
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Tap the button below to open the secure login window in a new tab:
              </p>
              <a
                href={popupBlockedUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setWaitingPopup(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Login Window</span>
              </a>
            </div>
          )}

          {config && !config.loginConfigured && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs space-y-1.5">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Sign-In Temporarily Unavailable
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Account login is currently unavailable. You can still buy checks from KSh {minAmountKes} ({minChecks} checks) via Paystack below.
              </p>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleContinueWithLogin}
              disabled={loading}
              id="login-continue-btn"
              className="w-full min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition-all cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Opening Login...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>
                    {isGuestPass && guestPaidRemaining > 0 && guestEligibleForBonus
                      ? `Combine ${guestPaidRemaining} Paid + 10 Free · Login (${guestPaidRemaining + 10} Checks)`
                      : isGuestPass && guestPaidRemaining > 0
                      ? `Save ${guestPaidRemaining} Guest Check${guestPaidRemaining === 1 ? '' : 's'} · Login`
                      : 'Continue to Login'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchToPaystack();
              }}
              id="login-switch-paystack-btn"
              className="w-full min-h-[44px] py-2.5 px-5 rounded-xl bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 border border-sky-200 dark:border-sky-800 text-[#098EC0] dark:text-sky-300 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>Skip Login — Pay From KSh {minAmountKes} ({minChecks} Checks)</span>
            </button>
          </div>

          {/* Kenya Data Protection Assurance */}
          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="leading-relaxed">
                Protected under the <strong>Kenya Data Protection Act, 2019 (ODPC)</strong>. Your account details and KRA lookup data are encrypted in transit and never sold or shared with third parties.
              </p>
              {onOpenPrivacyNotice && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrivacyNotice();
                  }}
                  className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                >
                  Read Kenya Data Protection Notice &rarr;
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
