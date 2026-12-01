import React, { useState } from 'react';
import {
  Download,
  Smartphone,
  Monitor,
  Share,
  MoreVertical,
  PlusSquare,
  ExternalLink,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { DetectedBrowser, DetectedOS, usePWAInstall } from '../hooks/usePWAInstall';

const LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg';
const DISMISS_STORAGE_KEY = 'kra_install_dismissed_until';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

function renderSmartSteps(os: DetectedOS, browser: DetectedBrowser) {
  if (browser === 'inapp') {
    return (
      <div className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
        You opened this inside an in-app browser. Open in{' '}
        <strong>{os === 'ios' ? 'Safari' : 'Google Chrome'}</strong> to install on your home screen.
      </div>
    );
  }
  if (os === 'ios') {
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
        {browser !== 'safari' && (
          <span>
            1. Open in <strong>Safari</strong> ·
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          Tap <Share className="w-3.5 h-3.5 text-[#0BA4DB]" /> <strong>Share</strong>
        </span>
        <span>&rarr;</span>
        <span className="inline-flex items-center gap-1">
          <PlusSquare className="w-3.5 h-3.5 text-emerald-500" /> <strong>Add to Home Screen</strong>
        </span>
      </div>
    );
  }
  if (os === 'android') {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
        {browser === 'samsung' ? (
          <span>
            Tap <strong>Menu (≡) &rarr; Add page to &rarr; Home screen</strong>
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1">
              Tap <MoreVertical className="w-3.5 h-3.5" /> <strong>Chrome Menu</strong>
            </span>
            <span>&rarr;</span>
            <span>
              <strong>Install app</strong> / <strong>Add to Home screen</strong>
            </span>
          </>
        )}
      </div>
    );
  }
  if (os === 'mac') {
    return (
      <div className="text-[11px] text-slate-600 dark:text-slate-300">
        Safari: <strong>File &rarr; Add to Dock</strong> &middot; Chrome/Edge: click{' '}
        <strong>Install</strong> in the address bar.
      </div>
    );
  }
  return (
    <div className="text-[11px] text-slate-600 dark:text-slate-300">
      Click the <strong>Install</strong> icon inside Chrome or Edge&apos;s address bar.
    </div>
  );
}

export const InstallAppBanner: React.FC = () => {
  const {
    isInstallable,
    isInstalled,
    isInAppBrowser,
    detectedOS,
    detectedBrowser,
    osLabel,
    install,
    openInExternalBrowser,
  } = usePWAInstall();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      const until = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || '0');
      return Number.isFinite(until) && until > Date.now();
    } catch {
      return false;
    }
  });
  const [showSteps, setShowSteps] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + DISMISS_DURATION_MS));
    } catch {
      // Ignore storage error
    }
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(window.location.origin);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSmartInstall = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        await install();
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (isInAppBrowser && detectedOS === 'android') {
      openInExternalBrowser();
      return;
    }

    setShowSteps((prev) => !prev);
  };

  const isMobileOS = detectedOS === 'android' || detectedOS === 'ios';
  const subtitle = isInstallable
    ? `1-tap install for ${osLabel}`
    : isInAppBrowser
    ? `Open in ${detectedOS === 'ios' ? 'Safari' : 'Chrome'} to install`
    : detectedOS === 'ios'
    ? 'Share → Add to Home Screen'
    : `Quick install on ${osLabel}`;

  return (
    <div className="mb-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <img
            src={LOGO_URL}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/kra-icon-192-v2.png';
            }}
            alt="KRA PIN Checker"
            className="w-9 h-9 rounded-xl object-contain bg-white p-0.5 shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              Install KRA PIN Checker
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isInAppBrowser && detectedOS === 'ios' ? (
            <button
              type="button"
              onClick={handleCopyUrl}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSmartInstall}
              disabled={installing}
              id="install-banner-cta-btn"
              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                isInstallable
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                  : 'bg-[#F6821F] hover:bg-[#E86C10] text-white'
              }`}
            >
              {isInAppBrowser && detectedOS === 'android' ? (
                <>
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Chrome</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{installing ? 'Installing...' : isInstallable ? 'Install Now' : 'Install'}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            aria-label="Dismiss install banner"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showSteps && !isInstallable && (
        <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            {isMobileOS ? (
              <Smartphone className="w-3.5 h-3.5 text-[#F6821F] shrink-0 mt-0.5" />
            ) : (
              <Monitor className="w-3.5 h-3.5 text-[#F6821F] shrink-0 mt-0.5" />
            )}
            {renderSmartSteps(detectedOS, detectedBrowser)}
          </div>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer inline-flex items-center gap-1"
            title="Copy app URL"
          >
            {copiedLink ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copiedLink ? 'Copied' : 'Link'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
