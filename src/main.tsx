import React, { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initAppServiceWorker, refreshInstalledApp } from './utils/pwaUpdate';

declare global {
  interface Window {
    __deferredPwaPrompt?: any;
    __kraSplashStart?: number;
    __setKraLaunchStatus?: (text: string) => void;
    __dismissKraLaunchSplash?: () => void;
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  declare props: Readonly<{ children: React.ReactNode }>;
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    window.__dismissKraLaunchSplash?.();
  }

  private handleResetAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white">
          <div className="max-w-sm w-full bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-lg text-center space-y-4">
            <img
              src="/kra-icon-192-v2.png"
              alt="KRA PIN Checker"
              className="w-16 h-16 mx-auto rounded-2xl object-contain bg-white p-1 border border-slate-200"
            />
            <h1 className="text-lg font-extrabold">KRA PIN Checker</h1>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              A fresh update is ready. Tap below to refresh cleanly.
            </p>
            <button
              type="button"
              onClick={() => void this.handleResetAndReload()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Capture native install prompt early before React mounts
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__deferredPwaPrompt = e;
  window.dispatchEvent(new Event('pwa-prompt-updated'));
});

// Register Service Worker and check for new deployments on app launch & resume
initAppServiceWorker();

// Recover automatically if an open tab requests a hashed JS/CSS chunk replaced by a newer deployment
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void refreshInstalledApp(true);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
