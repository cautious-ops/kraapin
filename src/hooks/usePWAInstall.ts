import { useEffect, useState, useCallback } from 'react';

export type DetectedOS = 'android' | 'ios' | 'windows' | 'mac' | 'linux';
export type DetectedBrowser = 'chrome' | 'edge' | 'samsung' | 'safari' | 'inapp' | 'other';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const OS_LABELS: Record<DetectedOS, string> = {
  android: 'Android',
  ios: 'iPhone / iPad',
  windows: 'Windows',
  mac: 'macOS',
  linux: 'Desktop',
};

function detectClientOS(): DetectedOS {
  if (typeof window === 'undefined') return 'android';
  const ua = window.navigator.userAgent.toLowerCase();
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  if (/windows|win32|win64|wow64/.test(ua)) {
    return 'windows';
  }
  if (/macintosh|mac os x/.test(ua)) {
    return 'mac';
  }
  return 'linux';
}

function detectClientBrowser(os: DetectedOS): DetectedBrowser {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent.toLowerCase();

  // Detect embedded in-app WebViews where PWA install must be opened in main browser
  if (/whatsapp|fban|fbav|instagram|tiktok|bytedance|linkedinapp|line\/|micromessenger|wv\)/.test(ua)) {
    return 'inapp';
  }
  if (/samsungbrowser/.test(ua)) return 'samsung';
  if (/edg\//.test(ua) || /edga\//.test(ua) || /edgios\//.test(ua)) return 'edge';
  if (os === 'ios') {
    if (/crios|fxios|edgios/.test(ua)) return 'other';
    if (/safari/.test(ua)) return 'safari';
  }
  if (/chrome|chromium|crios/.test(ua)) return 'chrome';
  if (/safari/.test(ua)) return 'safari';
  return 'other';
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__deferredPwaPrompt) {
      return window.__deferredPwaPrompt as BeforeInstallPromptEvent;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [detectedOS, setDetectedOS] = useState<DetectedOS>(() => detectClientOS());
  const [detectedBrowser, setDetectedBrowser] = useState<DetectedBrowser>(() =>
    detectClientBrowser(detectClientOS())
  );

  useEffect(() => {
    const os = detectClientOS();
    setDetectedOS(os);
    setDetectedBrowser(detectClientBrowser(os));

    if (window.__deferredPwaPrompt) {
      setDeferredPrompt(window.__deferredPwaPrompt as BeforeInstallPromptEvent);
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const syncDeferredPrompt = () => {
      setDeferredPrompt(
        (window.__deferredPwaPrompt as BeforeInstallPromptEvent | null) || null
      );
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__deferredPwaPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__deferredPwaPrompt = null;
      window.dispatchEvent(new Event('pwa-prompt-updated'));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('pwa-prompt-updated', syncDeferredPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('pwa-prompt-updated', syncDeferredPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    const promptEvent =
      deferredPrompt || (typeof window !== 'undefined' ? (window.__deferredPwaPrompt as BeforeInstallPromptEvent | null) : null);
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    window.__deferredPwaPrompt = null;
    setDeferredPrompt(null);
    window.dispatchEvent(new Event('pwa-prompt-updated'));
    if (outcome === 'accepted') {
      setIsInstalled(true);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const openInExternalBrowser = useCallback(() => {
    const currentUrl = window.location.href;
    if (detectedOS === 'android') {
      const noProto = currentUrl.replace(/^https?:\/\//i, '');
      const scheme = currentUrl.startsWith('https://') ? 'https' : 'http';
      window.location.href = `intent://${noProto}#Intent;scheme=${scheme};package=com.android.chrome;end`;
      return true;
    }
    return false;
  }, [detectedOS]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS: detectedOS === 'ios',
    isInAppBrowser: detectedBrowser === 'inapp',
    detectedOS,
    detectedBrowser,
    osLabel: OS_LABELS[detectedOS],
    install,
    openInExternalBrowser,
  };
}
