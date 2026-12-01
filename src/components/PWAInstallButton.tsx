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
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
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
  const [showGuide, setShowGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isInAppBrowser && detectedOS === 'android') {
      openInExternalBrowser();
      return;
    }
    setShowGuide(true);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(window.location.origin);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const isMobileOS = detectedOS === 'android' || detectedOS === 'ios';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        id="pwa-install-btn"
        className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
        } ${
          isInstallable
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
            : 'bg-emerald-600/90 hover:bg-emerald-700 text-white'
        }`}
        title={isInstallable ? `Install App on ${osLabel}` : `How to install on ${osLabel}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Install' : 'Install App'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                {isMobileOS ? (
                  <Smartphone className="w-4 h-4 text-[#F6821F]" />
                ) : (
                  <Monitor className="w-4 h-4 text-[#F6821F]" />
                )}
                <span>Install on {osLabel}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInAppBrowser ? (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  This link opened inside an in-app browser. Open it in{' '}
                  <strong>{detectedOS === 'ios' ? 'Safari' : 'Google Chrome'}</strong> to install KRA PIN Checker directly on your device.
                </p>
                <div className="flex gap-2">
                  {detectedOS === 'android' && (
                    <button
                      type="button"
                      onClick={() => openInExternalBrowser()}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-[#F6821F] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in Chrome</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied!' : 'Copy App Link'}</span>
                  </button>
                </div>
              </div>
            ) : detectedOS === 'ios' ? (
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                {detectedBrowser !== 'safari' && (
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span>
                      Open this URL in <strong>Safari</strong> (iOS only installs Web Apps from Safari).
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                    {detectedBrowser !== 'safari' ? 2 : 1}
                  </span>
                  <span>
                    Tap <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#0BA4DB]" />{' '}
                    <strong>Share</strong> in Safari&apos;s bottom toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                    {detectedBrowser !== 'safari' ? 3 : 2}
                  </span>
                  <span>
                    Tap <PlusSquare className="w-3.5 h-3.5 inline mx-0.5 text-emerald-500" />{' '}
                    <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            ) : detectedOS === 'android' ? (
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap <MoreVertical className="w-3.5 h-3.5 inline" /> <strong>Menu</strong> in{' '}
                    {detectedBrowser === 'samsung' ? 'Samsung Internet' : 'Google Chrome'}.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    In <strong>Chrome</strong> or <strong>Edge</strong>, click the{' '}
                    <strong>Install</strong> button on the right side of the address bar.
                  </span>
                </li>
                {detectedOS === 'mac' && (
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-[#F6821F] font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span>
                      In <strong>Safari</strong>, click <strong>File &rarr; Add to Dock</strong>.
                    </span>
                  </li>
                )}
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
