import React from 'react';
import {
  CreditCard,
  CheckCircle,
  FileCheck2,
  Layers,
  Wallet,
  History,
  Briefcase,
  ShieldCheck,
  Settings,
  FileBadge2,
  PackageCheck,
  MapPin,
} from 'lucide-react';

export type ActiveTab =
  | 'id-lookup'
  | 'pin-verify'
  | 'obligations'
  | 'vat-exemption'
  | 'import-cert'
  | 'tax-station'
  | 'bulk'
  | 'pocket'
  | 'history'
  | 'services'
  | 'sitemap'
  | 'settings'
  | 'admin';

interface TabNavigationProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  bulkCount?: number;
  pocketCount?: number;
  isAdmin?: boolean;
  showVatExemption?: boolean;
  vatExemptionTestMode?: boolean;
  showImportCertificate?: boolean;
  importCertificateTestMode?: boolean;
  showTaxStation?: boolean;
  taxStationTestMode?: boolean;
}

export const TabNavigation: React.FC<TabNavigationProps> = ({
  activeTab,
  onChangeTab,
  bulkCount = 0,
  pocketCount = 0,
  isAdmin = false,
  showVatExemption = false,
  vatExemptionTestMode = false,
  showImportCertificate = false,
  importCertificateTestMode = false,
  showTaxStation = false,
  taxStationTestMode = false,
}) => {
  const desktopTabs = [
    {
      id: 'id-lookup' as ActiveTab,
      label: 'ID to PIN',
      icon: CreditCard,
      badge: null,
    },
    {
      id: 'pin-verify' as ActiveTab,
      label: 'Verify PIN',
      icon: CheckCircle,
      badge: null,
    },
    {
      id: 'obligations' as ActiveTab,
      label: 'Obligations',
      icon: FileCheck2,
      badge: null,
    },
    ...(showVatExemption
      ? [
          {
            id: 'vat-exemption' as ActiveTab,
            label: 'VAT Exemption',
            icon: FileBadge2,
            badge: vatExemptionTestMode ? 'TEST' : null,
          },
        ]
      : []),
    ...(showImportCertificate
      ? [
          {
            id: 'import-cert' as ActiveTab,
            label: 'Import Certs',
            icon: PackageCheck,
            badge: importCertificateTestMode ? 'TEST' : null,
          },
        ]
      : []),
    ...(showTaxStation
      ? [
          {
            id: 'tax-station' as ActiveTab,
            label: 'Tax Station',
            icon: MapPin,
            badge: taxStationTestMode ? 'TEST' : null,
          },
        ]
      : []),
    {
      id: 'bulk' as ActiveTab,
      label: 'Bulk Check',
      icon: Layers,
      badge: bulkCount > 0 ? `${bulkCount}` : null,
    },
    {
      id: 'pocket' as ActiveTab,
      label: 'PIN Pocket',
      icon: Wallet,
      badge: `${pocketCount}/10`,
    },
    {
      id: 'history' as ActiveTab,
      label: 'Activity Log',
      icon: History,
      badge: null,
    },
    {
      id: 'services' as ActiveTab,
      label: 'KRA Services',
      icon: Briefcase,
      badge: null,
    },
    {
      id: 'settings' as ActiveTab,
      label: 'Settings',
      icon: Settings,
      badge: null,
    },
    ...(isAdmin
      ? [
          {
            id: 'admin' as ActiveTab,
            label: 'Admin Logs',
            icon: ShieldCheck,
            badge: null,
          },
        ]
      : []),
  ];

  const mobileBottomTabs = [
    {
      id: 'id-lookup' as ActiveTab,
      mobileLabel: 'ID→PIN',
      icon: CreditCard,
      badgeCount: 0,
    },
    {
      id: 'pin-verify' as ActiveTab,
      mobileLabel: 'Verify',
      icon: CheckCircle,
      badgeCount: 0,
    },
    {
      id: 'obligations' as ActiveTab,
      mobileLabel: 'Oblig.',
      icon: FileCheck2,
      badgeCount: 0,
    },
    {
      id: 'bulk' as ActiveTab,
      mobileLabel: 'Bulk',
      icon: Layers,
      badgeCount: bulkCount,
    },
    {
      id: 'pocket' as ActiveTab,
      mobileLabel: 'Pocket',
      icon: Wallet,
      badgeCount: pocketCount,
    },
    {
      id: 'history' as ActiveTab,
      mobileLabel: 'Log',
      icon: History,
      badgeCount: 0,
    },
  ];

  return (
    <>
      {/* Desktop / Tablet Top Navigation Bar (visible from 640px+ so split-screen & scaled PC windows never lose tabs) */}
      <nav aria-label="Main Navigation" className="hidden sm:block mb-5">
        <div className="flex flex-wrap items-center p-1.5 gap-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          {desktopTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                id={`tab-btn-${tab.id}`}
                onClick={() => onChangeTab(tab.id)}
                className={`flex items-center gap-1.5 px-2.5 lg:px-3 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? tab.id === 'admin'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-[#F6821F] text-white shadow-xs'
                    : tab.id === 'admin'
                    ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : tab.id === 'admin'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Secondary Quick-Switch Row (VAT Exemption, KRA Services, Settings & Admin Logs) */}
      <div className="flex sm:hidden items-center gap-2 overflow-x-auto scrollbar-none mb-3.5 pb-0.5">
        {showVatExemption && (
          <button
            type="button"
            id="mobile-tab-btn-vat-exemption"
            onClick={() => onChangeTab('vat-exemption')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
              activeTab === 'vat-exemption'
                ? 'bg-[#F6821F] border-[#F6821F] text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <FileBadge2 className="w-3.5 h-3.5" />
            <span>VAT Exemption{vatExemptionTestMode ? ' (Test)' : ''}</span>
          </button>
        )}

        {showImportCertificate && (
          <button
            type="button"
            id="mobile-tab-btn-import-cert"
            onClick={() => onChangeTab('import-cert')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
              activeTab === 'import-cert'
                ? 'bg-[#F6821F] border-[#F6821F] text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Import Certs{importCertificateTestMode ? ' (Test)' : ''}</span>
          </button>
        )}

        {showTaxStation && (
          <button
            type="button"
            id="mobile-tab-btn-tax-station"
            onClick={() => onChangeTab('tax-station')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
              activeTab === 'tax-station'
                ? 'bg-[#F6821F] border-[#F6821F] text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Tax Station{taxStationTestMode ? ' (Test)' : ''}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onChangeTab('services')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
            activeTab === 'services'
              ? 'bg-[#F6821F] border-[#F6821F] text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>KRA Services</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('settings')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-[#F6821F] border-[#F6821F] text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => onChangeTab('admin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
              activeTab === 'admin'
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Logs</span>
          </button>
        )}
      </div>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,0.08)]"
      >
        <div className="grid grid-cols-6 h-15">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                id={`mobile-tab-btn-${tab.id}`}
                onClick={() => onChangeTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 relative cursor-pointer transition-colors ${
                  isActive
                    ? 'text-[#F6821F] font-bold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 w-7 h-0.5 rounded-full bg-[#F6821F]" />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 px-1 min-w-[15px] h-3.5 rounded-full bg-[#F6821F] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {tab.badgeCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-none whitespace-nowrap">{tab.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
