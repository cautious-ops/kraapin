import React, { useEffect, useRef, useState } from 'react';
import {
  Moon,
  Sun,
  Settings,
  PackageCheck,
  LogIn,
  LogOut,
  CreditCard,
  User,
  Bell,
  BellRing,
  CheckCheck,
  ShieldCheck,
} from 'lucide-react';
import { AdminNotificationRecord, ApiSettings, AuthUser, CreditsSummary } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

const LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg';

interface HeaderProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  apiSettings: ApiSettings;
  user: AuthUser | null;
  credits: CreditsSummary | null;
  onOpenAuth: () => void;
  onOpenPaystack: () => void;
  onOpenClone: () => void;
  onLogout: () => void;
  adminNotifications?: AdminNotificationRecord[];
  unreadNotificationsCount?: number;
  onMarkNotificationsRead?: () => void;
  onOpenAdminDashboard?: () => void;
  desktopAlertsEnabled?: boolean;
  onToggleDesktopAlerts?: () => void;
  openNotifPanelSignal?: number;
  highlightedNotifId?: string | null;
}

export const Header: React.FC<HeaderProps> = ({
  darkMode,
  onToggleDarkMode,
  onOpenSettings,
  apiSettings,
  user,
  credits,
  onOpenAuth,
  onOpenPaystack,
  onOpenClone,
  onLogout,
  adminNotifications = [],
  unreadNotificationsCount = 0,
  onMarkNotificationsRead,
  onOpenAdminDashboard,
  desktopAlertsEnabled = false,
  onToggleDesktopAlerts,
  openNotifPanelSignal = 0,
  highlightedNotifId = null,
}) => {
  const isAdmin = Boolean(user?.isAdmin);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isAdmin && openNotifPanelSignal > 0) {
      setNotifOpen(true);
    }
  }, [isAdmin, openNotifPanelSignal]);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  return (
    <header className="sticky top-0 z-40 w-full pt-[env(safe-area-inset-top,0px)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-2xs transition-colors">
      <div className="max-w-6xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
        {/* Brand Zone — truncates cleanly so action buttons never clip at edges */}
        <a
          href="/"
          className="flex items-center gap-2 min-w-0 flex-1"
          title="KRA PIN Checker"
        >
          <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0 flex items-center justify-center overflow-hidden shadow-2xs">
            <img
              src={LOGO_URL}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/kra-icon-192-v2.png';
              }}
              alt="KRA PIN Checker"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
            KRA PIN Checker
          </span>
        </a>

        {/* Action Zone — roomy touch targets, guaranteed inside viewport edges */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                onClick={onOpenPaystack}
                id="header-credits-btn"
                className={`min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border whitespace-nowrap ${
                  !(credits?.isUnlimited || isAdmin) && (credits?.totalRemaining ?? 0) <= 0
                    ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                }`}
                title={credits?.isUnlimited || isAdmin ? 'Unlimited Admin Checks' : 'View Balance or Buy Checks'}
              >
                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                {credits?.isUnlimited || isAdmin ? (
                  <span>Unlimited</span>
                ) : (
                  <>
                    <span className="tabular-nums">{credits?.totalRemaining ?? 0}</span>
                    <span className="hidden sm:inline">Checks</span>
                  </>
                )}
              </button>

              <div
                className="min-h-[40px] inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200/80 dark:border-slate-700"
                title={user.email}
              >
                {user.picture ? (
                  <img src={user.picture} alt={user.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                ) : (
                  <User className="w-3.5 h-3.5 text-[#F6821F] shrink-0" />
                )}
                <span className="hidden lg:inline max-w-[96px] truncate">{user.name || user.email}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  id="header-logout-btn"
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-red-600 cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              id="header-login-signin-btn"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Login</span>
            </button>
          )}

          {/* Direct Install Button (icon-compact on narrow mobile, full on tablet/desktop) */}
          <PWAInstallButton compact />

          {isAdmin && (
            <>
              {/* Direct Admin Logs Button */}
              {onOpenAdminDashboard && (
                <button
                  type="button"
                  onClick={onOpenAdminDashboard}
                  id="header-admin-logs-btn"
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                  title="Open Admin Logs & Records"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Admin</span>
                </button>
              )}

              {/* Real-Time Admin Notification Bell */}
              <div className="relative" ref={notifContainerRef}>
                <button
                  type="button"
                  id="admin-notifications-bell-btn"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 cursor-pointer"
                  title="Live Admin Login & Check Alerts"
                  aria-label="Admin Real-Time Notifications"
                >
                  {unreadNotificationsCount > 0 ? (
                    <BellRing className="w-4 h-4 text-[#F6821F]" />
                  ) : (
                    <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  )}
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums shadow-xs">
                      {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 top-16 sm:top-12 sm:w-96 max-h-[75vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col z-50">
                    <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span>Live Admin Alerts</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Real-time logins, KRA PIN checks &amp; payments
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {onToggleDesktopAlerts && (
                          <button
                            type="button"
                            onClick={onToggleDesktopAlerts}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer border ${
                              desktopAlertsEnabled
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {desktopAlertsEnabled ? 'Device Alerts On' : 'Allow Alerts'}
                          </button>
                        )}
                        {onMarkNotificationsRead && unreadNotificationsCount > 0 && (
                          <button
                            type="button"
                            onClick={onMarkNotificationsRead}
                            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-[#F6821F] cursor-pointer"
                            title="Mark all as read"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 max-h-80">
                      {adminNotifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          No real-time alerts yet. New user logins and KRA PIN checks appear here instantly.
                        </div>
                      ) : (
                        adminNotifications.slice(0, 25).map((n) => {
                          const isHighlighted = Boolean(highlightedNotifId && n.id === highlightedNotifId);
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (onOpenAdminDashboard) {
                                  setNotifOpen(false);
                                  onOpenAdminDashboard();
                                }
                              }}
                              className={`w-full text-left px-4 py-2.5 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer block ${
                                isHighlighted
                                  ? 'bg-orange-100/80 dark:bg-orange-950/50 border-l-4 border-[#F6821F]'
                                  : !n.read
                                  ? 'bg-orange-50/60 dark:bg-orange-950/20'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                                <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                                  {new Date(n.createdAt).toLocaleString('en-GB', {
                                    year: 'numeric',
                                    month: 'short',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                    hour12: false,
                                  })}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                {n.message}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {onOpenAdminDashboard && (
                      <div className="p-2.5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onOpenAdminDashboard();
                          }}
                          className="w-full py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#F6821F]" />
                          <span>Open Admin Activity Logs</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenClone}
                id="header-clone-site-btn"
                className="hidden md:inline-flex min-h-[40px] items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer border border-slate-700 whitespace-nowrap"
                title="Clone Site License"
              >
                <PackageCheck className="w-3.5 h-3.5 text-[#F6821F]" />
                <span className="hidden lg:inline">Clone</span>
              </button>
            </>
          )}

          {/* User Device Notification Toggle (iOS / Android / PC when installed or in browser) */}
          {!isAdmin && onToggleDesktopAlerts && (
            <button
              type="button"
              onClick={onToggleDesktopAlerts}
              id="user-device-alerts-btn"
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer ${
                desktopAlertsEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title={
                desktopAlertsEnabled
                  ? 'Verification Alerts On (iOS / Android / PC) — Click to pause'
                  : 'Enable Verification Notifications on this device'
              }
              aria-label={desktopAlertsEnabled ? 'Verification Notifications On' : 'Enable Verification Notifications'}
            >
              {desktopAlertsEnabled ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </button>
          )}

          {/* Settings / Developer Settings (API Keys & Docs for all users; Env & Mode Setup for Admin) */}
          <button
            type="button"
            onClick={onOpenSettings}
            id="open-settings-btn"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 whitespace-nowrap"
            title="Quick Settings & Developer Settings"
          >
            <Settings className="w-4 h-4 text-[#F6821F]" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {/* Prominent Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            id="theme-toggle-header-btn"
            className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>
        </div>
      </div>
    </header>
  );
};
