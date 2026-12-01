import React, { useState } from 'react';
import {
  Settings,
  Sun,
  Moon,
  Monitor,
  Bell,
  BellRing,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Code2,
  ArrowRight,
  CreditCard,
  LogIn,
  LogOut,
  User,
  Scale,
  History,
  Wallet,
  ShieldCheck,
  Server,
  FileCode2,
  PackageCheck,
  Send,
  RefreshCw,
} from 'lucide-react';
import { AuthUser, CreditsSummary } from '../types';
import { SettingsModalTab } from './ApiDocsAndSettingsModal';
import { PWAInstallButton } from './PWAInstallButton';
import {
  detectDevicePlatform,
  getNotificationPermission,
  isDeviceNotificationSupported,
  isInstalledStandaloneApp,
  needsIOSHomeScreenForNotifications,
  sendDeviceNotification,
} from '../utils/deviceNotifications';
import { refreshInstalledApp } from '../utils/pwaUpdate';
import { SmartToastItem } from './SmartToast';

export type ThemePreference = 'light' | 'dark' | 'system';

interface SettingsSectionProps {
  darkMode: boolean;
  themePreference: ThemePreference;
  onChangeThemePreference: (pref: ThemePreference) => void;
  desktopAlertsEnabled: boolean;
  onToggleDesktopAlerts: () => Promise<void> | void;
  user: AuthUser | null;
  credits: CreditsSummary | null;
  isAdmin: boolean;
  apiMode: 'live' | 'sandbox';
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenPaystack: () => void;
  onOpenPrivacyNotice: () => void;
  onOpenDeveloperSettings: (tab?: SettingsModalTab) => void;
  onNavigateTab: (tab: 'history' | 'pocket' | 'admin') => void;
  onOpenClone: () => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  darkMode,
  themePreference,
  onChangeThemePreference,
  desktopAlertsEnabled,
  onToggleDesktopAlerts,
  user,
  credits,
  isAdmin,
  apiMode,
  onOpenAuth,
  onLogout,
  onOpenPaystack,
  onOpenPrivacyNotice,
  onOpenDeveloperSettings,
  onNavigateTab,
  onOpenClone,
  onNotify,
}) => {
  const [testingAlert, setTestingAlert] = useState(false);
  const [refreshingApp, setRefreshingApp] = useState(false);

  const platform = detectDevicePlatform();
  const platformLabel =
    platform === 'ios' ? 'iPhone / iPad (iOS)' : platform === 'android' ? 'Android' : 'Desktop / PC';
  const isStandalone = isInstalledStandaloneApp();
  const notifPermission = getNotificationPermission();
  const notifSupported = isDeviceNotificationSupported();
  const needsIOSInstall = needsIOSHomeScreenForNotifications();

  const handleRefreshApp = async () => {
    setRefreshingApp(true);
    onNotify?.({
      type: 'info',
      title: 'Checking for App Updates',
      message: 'Clearing cached app shell and loading the latest settings & features...',
    });
    await refreshInstalledApp(true);
    setRefreshingApp(false);
  };

  const handleSendTestAlert = async () => {
    setTestingAlert(true);
    try {
      const sent = await sendDeviceNotification({
        title: 'KRA PIN Checker Test Alert',
        body: isAdmin
          ? 'Device alerts are working. Real-time admin activity will open here.'
          : 'Device alerts are working. Tap any alert to open your result.',
        tag: `kra-test-${Date.now()}`,
        url: isAdmin ? '/?notif_view=admin-activity' : '/?notif_view=result',
      });
      onNotify?.({
        type: sent ? 'success' : 'warning',
        title: sent ? 'Test Notification Sent' : 'Could Not Display Alert',
        message: sent
          ? 'Check your device notification shade or lock screen.'
          : 'Make sure notifications are allowed for KRA PIN Checker on this device.',
      });
    } finally {
      setTestingAlert(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200/70 dark:border-orange-900/60 text-[#F6821F] shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Quick Settings
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Customize theme, device notifications, installed app options, account shortcuts, and Developer Settings.
            </p>
          </div>
        </div>

        <button
          type="button"
          id="settings-quick-dev-btn"
          onClick={() => onOpenDeveloperSettings(isAdmin ? 'setup' : 'developer-api')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 transition-colors cursor-pointer shrink-0"
        >
          <Code2 className="w-4 h-4 text-[#F6821F]" />
          <span>Developer Settings</span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
      </div>

      {/* Quick Settings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Appearance & Display */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
                {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Appearance &amp; Theme
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Instant light, dark, or automatic system mode
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">
              {darkMode ? 'Dark' : 'Light'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              id="settings-theme-light"
              onClick={() => onChangeThemePreference('light')}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                themePreference === 'light'
                  ? 'border-[#F6821F] bg-orange-50 dark:bg-orange-950/30 text-[#F6821F] ring-2 ring-[#F6821F]/20'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>

            <button
              type="button"
              id="settings-theme-dark"
              onClick={() => onChangeThemePreference('dark')}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                themePreference === 'dark'
                  ? 'border-[#F6821F] bg-orange-50 dark:bg-orange-950/30 text-[#F6821F] ring-2 ring-[#F6821F]/20'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>

            <button
              type="button"
              id="settings-theme-system"
              onClick={() => onChangeThemePreference('system')}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                themePreference === 'system'
                  ? 'border-[#F6821F] bg-orange-50 dark:bg-orange-950/30 text-[#F6821F] ring-2 ring-[#F6821F]/20'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Auto</span>
            </button>
          </div>
        </div>

        {/* 2. Device Notifications */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`p-2 rounded-xl ${
                  desktopAlertsEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                    : 'bg-sky-50 dark:bg-sky-950/40 text-[#0BA4DB]'
                }`}
              >
                {desktopAlertsEnabled ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Device Notifications
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? 'Instant alerts for logins, verifications & payments'
                    : 'Get notified immediately when a PIN check completes'}
                </p>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                desktopAlertsEnabled
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {desktopAlertsEnabled ? 'Active' : 'Off'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
              Device: <strong>{platformLabel}</strong>
            </span>
            <span className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
              Permission:{' '}
              <strong className="capitalize">
                {notifPermission === 'unsupported' ? 'Not Supported' : notifPermission}
              </strong>
            </span>
          </div>

          {needsIOSInstall && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                On iPhone/iPad, tap Safari&apos;s <strong>Share &rarr; Add to Home Screen</strong> first, then open the installed app to turn on notifications.
              </span>
            </div>
          )}

          {notifPermission === 'denied' && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-[11px] text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
              <span>
                Notifications are blocked in your browser/device settings. Allow notifications for this site and try again.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              id="settings-toggle-notifications-btn"
              onClick={onToggleDesktopAlerts}
              disabled={!notifSupported && !needsIOSInstall}
              className={`flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                desktopAlertsEnabled
                  ? 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  : 'bg-[#0BA4DB] hover:bg-[#098EC0] text-white'
              }`}
            >
              {desktopAlertsEnabled ? 'Pause Notifications' : 'Allow Notifications'}
            </button>

            {desktopAlertsEnabled && (
              <button
                type="button"
                id="settings-test-notification-btn"
                onClick={handleSendTestAlert}
                disabled={testingAlert}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testingAlert ? 'Sending...' : 'Test Alert'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 3. Account & Credits */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#F6821F] shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {user ? user.name || user.email : 'Account & Credits'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user ? user.email : 'Login & unlock +10 free KRA checks on first purchase from KSh 50'}
                </p>
              </div>
            </div>

            {user && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                  credits?.isUnlimited || isAdmin
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-orange-100 dark:bg-orange-950/60 text-[#F6821F]'
                }`}
              >
                {credits?.isUnlimited || isAdmin
                  ? 'Unlimited'
                  : `${credits?.totalRemaining ?? 0} Checks`}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={onOpenPaystack}
                  className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isAdmin ? 'Credits & Pricing' : 'Top Up Checks'}</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-700 dark:text-slate-200 hover:text-red-600 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login / Account</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenPaystack}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Top Up</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4. Installed App & Data Shortcuts */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  App Install &amp; Saved Data
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Quick access to installed app mode, saved PINs, logs &amp; privacy
                </p>
              </div>
            </div>

            {isStandalone && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                <span>Installed</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isStandalone && <PWAInstallButton />}
            <button
              type="button"
              id="settings-refresh-app-btn"
              onClick={handleRefreshApp}
              disabled={refreshingApp}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingApp ? 'animate-spin' : ''}`} />
              <span>{refreshingApp ? 'Updating...' : 'Update / Refresh App'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('pocket')}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>PIN Pocket</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('history')}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#0BA4DB]" />
              <span>Activity Log</span>
            </button>
            <button
              type="button"
              onClick={onOpenPrivacyNotice}
              className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-900/60 text-xs font-bold transition-colors cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Privacy Notice</span>
            </button>
          </div>

          {isStandalone && !user && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl px-3 py-2">
              Installed apps keep separate login &amp; theme storage from your browser. Sign in here to access your Admin Settings &amp; synced PINs.
            </p>
          )}
        </div>
      </div>

      {/* Developer Settings & Admin Configuration Access Card */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-[#F6821F]/20 border border-[#F6821F]/40 text-[#F6821F] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-white">
                  Developer Settings &amp; API Access
                </h2>
                {isAdmin && (
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Gateway: {apiMode}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                {isAdmin
                  ? 'Access Developer API keys (KSh 1,000/yr), REST endpoint docs, gateway mode, environment templates, callback URLs, and Admin tools.'
                  : 'Generate a dedicated KSh 1,000/year Developer API key via Paystack, inspect REST endpoints, and integrate KRA PIN verification into your own apps.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            id="settings-open-developer-api-btn"
            onClick={() => onOpenDeveloperSettings('developer-api')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <KeyRound className="w-4 h-4" />
            <span>Open Developer Settings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Direct Sub-links to Developer & Admin Panels */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onOpenDeveloperSettings('developer-api')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-[#0BA4DB]" />
            <span>REST API Keys &amp; Docs</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                id="settings-open-initial-setup-btn"
                onClick={() => onOpenDeveloperSettings('setup')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-emerald-400" />
                <span>Initial Setup &amp; Gateway Mode</span>
              </button>
              <button
                type="button"
                id="settings-open-env-template-btn"
                onClick={() => onOpenDeveloperSettings('deploy')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Env Keys &amp; Callback URLs</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('admin')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Logs &amp; Records</span>
              </button>
              <button
                type="button"
                onClick={onOpenClone}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Clone Site License</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
