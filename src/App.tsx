import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import { BellRing, Scale } from 'lucide-react';
import { Header } from './components/Header';
import { CreditsBanner } from './components/CreditsBanner';
import { InstallAppBanner } from './components/InstallAppBanner';
import { TabNavigation, ActiveTab } from './components/TabNavigation';
import { IdToPinChecker } from './components/IdToPinChecker';
import type { SettingsModalTab } from './components/ApiDocsAndSettingsModal';
import type { ThemePreference } from './components/SettingsSection';
import { SeoFooter } from './components/SeoFooter';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BrandWatermark } from './components/BrandWatermark';
import { SmartToastItem, SmartToastStack } from './components/SmartToast';
import { PostCopyServicesPopup } from './components/PostCopyServicesPopup';
import type { VerifiedOrderContext } from './types';

const PinVerifier = lazy(() => import('./components/PinVerifier').then((m) => ({ default: m.PinVerifier })));
const ObligationsChecker = lazy(() =>
  import('./components/ObligationsChecker').then((m) => ({ default: m.ObligationsChecker }))
);
const VatExemptionChecker = lazy(() =>
  import('./components/VatExemptionChecker').then((m) => ({ default: m.VatExemptionChecker }))
);
const ImportCertificateChecker = lazy(() =>
  import('./components/ImportCertificateChecker').then((m) => ({
    default: m.ImportCertificateChecker,
  }))
);
const TaxStationChecker = lazy(() =>
  import('./components/TaxStationChecker').then((m) => ({
    default: m.TaxStationChecker,
  }))
);
const BulkProcessor = lazy(() => import('./components/BulkProcessor').then((m) => ({ default: m.BulkProcessor })));
const PinPocket = lazy(() => import('./components/PinPocket').then((m) => ({ default: m.PinPocket })));
const KraServicesShowcase = lazy(() =>
  import('./components/KraServicesShowcase').then((m) => ({ default: m.KraServicesShowcase }))
);
const SitemapPage = lazy(() =>
  import('./components/SitemapPage').then((m) => ({ default: m.SitemapPage }))
);
const ActivityHistory = lazy(() =>
  import('./components/ActivityHistory').then((m) => ({ default: m.ActivityHistory }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const ApiDocsAndSettingsModal = lazy(() =>
  import('./components/ApiDocsAndSettingsModal').then((m) => ({ default: m.ApiDocsAndSettingsModal }))
);
const SettingsSection = lazy(() =>
  import('./components/SettingsSection').then((m) => ({ default: m.SettingsSection }))
);
const LoginModal = lazy(() => import('./components/LoginModal').then((m) => ({ default: m.LoginModal })));
const PaystackModal = lazy(() => import('./components/PaystackModal').then((m) => ({ default: m.PaystackModal })));
const CloneLicenseModal = lazy(() =>
  import('./components/CloneLicenseModal').then((m) => ({ default: m.CloneLicenseModal }))
);
const KenyaDataNoticeModal = lazy(() =>
  import('./components/KenyaDataNoticeModal').then((m) => ({ default: m.KenyaDataNoticeModal }))
);
import {
  disableDeviceNotifications,
  enableDeviceNotifications,
  isDeviceAlertsEnabled,
  isDeviceNotificationSupported,
  isInstalledStandaloneApp,
  needsIOSHomeScreenForNotifications,
  sendDeviceNotification,
  syncPushSubscriptionWithServer,
} from './utils/deviceNotifications';
import {
  AdminNotificationRecord,
  ApiSettings,
  ActivityCheckLog,
  AuthUser,
  BulkPricingTier,
  CreditsSummary,
  DeveloperApiKeyRecord,
  PublicAuthConfig,
  SavedPinRecord,
  SiteLicenseRecord,
  TaxpayerType,
} from './types';
import { getStoredApiSettings, KraAuthRequiredError } from './services/kraApi';
import {
  fetchPublicAuthConfig,
  fetchCurrentSession,
  getStoredUserSnapshot,
  setStoredUserSnapshot,
  getStoredSessionToken,
  setStoredSessionToken,
  verifyPaystackPayment,
  logoutSession,
  fetchPinPocket,
  savePinToPocket,
  syncPinPocket,
  fetchAccountActivityLogs,
  syncAccountActivityLogs,
  clearAccountActivityLogs,
  reportAppVisit,
  fetchAdminNotifications,
  markAdminNotificationsReadApi,
  savePendingGuestToken,
  getPendingGuestToken,
  clearPendingGuestToken,
  mergeGuestPassSession,
} from './services/authAndBilling';

const THEME_STORAGE_KEY = 'kra_checker_theme';
const MAX_POCKET_PINS = 10;
const GUEST_LOGS_STORAGE_KEY = 'kra_activity_device_guest';

const getLogsStorageKey = (sub?: string | null) => (sub ? `kra_activity_${sub}` : GUEST_LOGS_STORAGE_KEY);
const getPocketStorageKey = (sub?: string | null) => (sub ? `kra_pocket_${sub}` : null);

function readStoredArray<T>(key: string | null): T[] {
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredArray<T>(key: string | null, items: T[]): void {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
}

function mergeLogsClient(primary: ActivityCheckLog[], secondary: ActivityCheckLog[]): ActivityCheckLog[] {
  const combined: ActivityCheckLog[] = [];
  const isSameEvent = (a: ActivityCheckLog, b: ActivityCheckLog) => {
    if (a.id === b.id) return true;
    if (
      a.mode === b.mode &&
      a.input === b.input &&
      (a.pin || '') === (b.pin || '') &&
      a.success === b.success
    ) {
      const t1 = Date.parse(a.createdAt || '');
      const t2 = Date.parse(b.createdAt || '');
      if (Number.isFinite(t1) && Number.isFinite(t2) && Math.abs(t1 - t2) < 15000) {
        return true;
      }
    }
    return false;
  };

  for (const item of [...primary, ...secondary]) {
    if (!item?.id) continue;
    if (!combined.some((existing) => isSameEvent(existing, item))) {
      combined.push(item);
    }
  }
  return combined
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, 500);
}

const CANONICAL_ORIGIN = 'https://krachecker.mwashcyber.co.ke';

const TAB_TO_PATH: Record<ActiveTab, string> = {
  'id-lookup': '/',
  'pin-verify': '/verify-pin',
  obligations: '/tax-obligations',
  'vat-exemption': '/vat-exemption',
  'import-cert': '/import-certificate',
  'tax-station': '/tax-station',
  bulk: '/bulk-checker',
  pocket: '/pin-pocket',
  history: '/activity-log',
  services: '/kra-services',
  sitemap: '/sitemap',
  settings: '/settings',
  admin: '/admin',
};

const PATH_TO_TAB: Record<string, ActiveTab> = {
  '/': 'id-lookup',
  '/index.html': 'id-lookup',
  '/verify-pin': 'pin-verify',
  '/verify-kra-pin': 'pin-verify',
  '/kra-pin-checker': 'pin-verify',
  '/tools/kra-pin-checker': 'pin-verify',
  '/tax-obligations': 'obligations',
  '/vat-exemption': 'vat-exemption',
  '/import-certificate': 'import-cert',
  '/tax-station': 'tax-station',
  '/bulk-checker': 'bulk',
  '/pin-pocket': 'pocket',
  '/activity-log': 'history',
  '/kra-services': 'services',
  '/sitemap': 'sitemap',
  '/settings': 'settings',
  '/admin': 'admin',
};

const PUBLIC_INDEXABLE_TABS = new Set<ActiveTab>([
  'id-lookup',
  'pin-verify',
  'obligations',
  'vat-exemption',
  'import-cert',
  'tax-station',
  'bulk',
  'services',
  'sitemap',
]);

function normalizePathname(raw: string): string {
  const cleaned = (raw || '/').replace(/\/+$/, '');
  return cleaned || '/';
}

function getTabFromCurrentLocation(): { tab: ActiveTab; isKnownRoute: boolean } {
  if (typeof window === 'undefined') return { tab: 'id-lookup', isKnownRoute: true };
  const path = normalizePathname(window.location.pathname).toLowerCase();
  const matched = PATH_TO_TAB[path];
  return matched ? { tab: matched, isKnownRoute: true } : { tab: 'id-lookup', isKnownRoute: false };
}

export default function App() {
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage access errors on strict browsers
    }
    return 'system';
  });
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch {
      return false;
    }
  });
  const darkMode = themePreference === 'system' ? systemDark : themePreference === 'dark';

  const [{ tab: initialTab, isKnownRoute: initialKnownRoute }] = useState(getTabFromCurrentLocation);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [isKnownRoute, setIsKnownRoute] = useState<boolean>(initialKnownRoute);
  const [apiSettings, setApiSettings] = useState<ApiSettings>(getStoredApiSettings);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsModalTab>('developer-api');
  const [bulkCount, setBulkCount] = useState<number>(0);

  // Auth, Paystack Credits, Bulk Tier Selection & Clone License state
  const [authConfig, setAuthConfig] = useState<PublicAuthConfig | null>(null);
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUserSnapshot().user);
  const [credits, setCredits] = useState<CreditsSummary | null>(() => getStoredUserSnapshot().credits);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isPaystackModalOpen, setIsPaystackModalOpen] = useState<boolean>(false);
  const [paystackBulkTierId, setPaystackBulkTierId] = useState<BulkPricingTier['id'] | null>(null);
  const [paystackSingleChecks, setPaystackSingleChecks] = useState<number | null>(null);
  const [isCloneModalOpen, setIsCloneModalOpen] = useState<boolean>(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState<boolean>(false);
  const [returnedLicense, setReturnedLicense] = useState<SiteLicenseRecord | null>(null);
  const [returnedApiKey, setReturnedApiKey] = useState<DeveloperApiKeyRecord | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<SmartToastItem[]>([]);

  // Real-time Admin Notifications & Device Verification Alerts State
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationRecord[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [adminRefreshCounter, setAdminRefreshCounter] = useState<number>(0);
  const [vatExemptionLiveOverride, setVatExemptionLiveOverride] = useState<boolean | null>(null);
  const [importCertificateLiveOverride, setImportCertificateLiveOverride] = useState<boolean | null>(null);
  const [taxStationLiveOverride, setTaxStationLiveOverride] = useState<boolean | null>(null);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState<boolean>(() => isDeviceAlertsEnabled());
  const [notifBannerDismissed, setNotifBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kra_notif_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifSeededRef = useRef<boolean>(false);
  const lastPollIsoRef = useRef<string>(new Date().toISOString());
  const desktopAlertsRef = useRef<boolean>(desktopAlertsEnabled);
  useEffect(() => {
    desktopAlertsRef.current = desktopAlertsEnabled;
  }, [desktopAlertsEnabled]);

  // Cross-tab prefilled values & notification deep-link targets
  const [targetPinForVerify, setTargetPinForVerify] = useState<string>('');
  const [targetPinForObligations, setTargetPinForObligations] = useState<string>('');
  const [serviceOrderContext, setServiceOrderContext] = useState<VerifiedOrderContext | null>(null);
  const [openNotifPanelSignal, setOpenNotifPanelSignal] = useState<number>(0);
  const [highlightedNotifId, setHighlightedNotifId] = useState<string | null>(null);
  const [highlightedLogId, setHighlightedLogId] = useState<string | null>(null);
  const [highlightedPin, setHighlightedPin] = useState<string | null>(null);
  const [pendingNotifRoute, setPendingNotifRoute] = useState<{
    view: 'result' | 'admin-activity';
    notifId?: string | null;
    logId?: string | null;
    pin?: string | null;
  } | null>(null);

  // Account-synced Activity Logs & KRA PIN Pocket
  const [logs, setLogs] = useState<ActivityCheckLog[]>(() =>
    readStoredArray<ActivityCheckLog>(getLogsStorageKey(getStoredUserSnapshot().user?.sub))
  );
  const [pocket, setPocket] = useState<SavedPinRecord[]>(() =>
    readStoredArray<SavedPinRecord>(getPocketStorageKey(getStoredUserSnapshot().user?.sub))
  );

  const showToast = useCallback((toast: Omit<SmartToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 3));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const isAdmin = Boolean(user?.isAdmin);
  const vatExemptionLive = Boolean(vatExemptionLiveOverride ?? authConfig?.features?.vatExemptionLive);
  const showVatExemption = isAdmin || vatExemptionLive;
  const importCertificateLive = Boolean(
    importCertificateLiveOverride ?? authConfig?.features?.importCertificateLive
  );
  const showImportCertificate = isAdmin || importCertificateLive;
  const taxStationLive = Boolean(taxStationLiveOverride ?? authConfig?.features?.taxStationLive);
  const showTaxStation = isAdmin || taxStationLive;

  const handleVatExemptionLiveChange = useCallback((live: boolean) => {
    setVatExemptionLiveOverride(live);
    setAuthConfig((prev) =>
      prev
        ? {
            ...prev,
            features: {
              ...prev.features,
              vatExemptionLive: live,
            },
          }
        : prev
    );
    setAdminRefreshCounter((c) => c + 1);
  }, []);

  const handleImportCertificateLiveChange = useCallback((live: boolean) => {
    setImportCertificateLiveOverride(live);
    setAuthConfig((prev) =>
      prev
        ? {
            ...prev,
            features: {
              ...prev.features,
              importCertificateLive: live,
            },
          }
        : prev
    );
    setAdminRefreshCounter((c) => c + 1);
  }, []);

  const handleTaxStationLiveChange = useCallback((live: boolean) => {
    setTaxStationLiveOverride(live);
    setAuthConfig((prev) =>
      prev
        ? {
            ...prev,
            features: {
              ...prev.features,
              taxStationLive: live,
            },
          }
        : prev
    );
    setAdminRefreshCounter((c) => c + 1);
  }, []);

  const navigateToTab = useCallback((tab: ActiveTab, replace = false) => {
    setActiveTab(tab);
    setIsKnownRoute(true);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_TO_PATH[tab] || '/';
      if (normalizePathname(window.location.pathname) !== targetPath) {
        if (replace) {
          window.history.replaceState(null, '', targetPath);
        } else {
          window.history.pushState(null, '', targetPath);
        }
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const { tab, isKnownRoute: known } = getTabFromCurrentLocation();
      setActiveTab(tab);
      setIsKnownRoute(known);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Ensure restricted tabs remain inaccessible when unauthorized or pre-live
  useEffect(() => {
    if (!isAdmin && activeTab === 'admin') {
      navigateToTab('id-lookup', true);
    } else if (!showVatExemption && activeTab === 'vat-exemption') {
      navigateToTab('id-lookup', true);
    } else if (!showImportCertificate && activeTab === 'import-cert') {
      navigateToTab('id-lookup', true);
    } else if (!showTaxStation && activeTab === 'tax-station') {
      navigateToTab('id-lookup', true);
    }
  }, [isAdmin, showVatExemption, showImportCertificate, showTaxStation, activeTab, navigateToTab]);

  // Dynamic SEO Title, Meta Description, Keywords, Robots, JSON-LD & Canonical URL sync per active section
  useEffect(() => {
    const seoByTab: Record<ActiveTab, { title: string; description: string; keywords?: string }> = {
      'id-lookup': {
        title: 'KRA PIN Checker – Instant ID to PIN & iTax Verify',
        description:
          'Check KRA PIN using National ID, verify PIN status and iTax tax obligations, or run bulk Excel lookups online in Kenya with KRA PIN Checker.',
      },
      'pin-verify': {
        title: 'KRA PIN Checker – Verify KRA PIN Online (No Captcha)',
        description:
          'Verify any 11-character KRA PIN online in Kenya with no iTax CAPTCHA. Confirm active status, taxpayer name, entity type, and PAYE/VAT obligations instantly.',
        keywords:
          'KRA PIN checker, verify KRA PIN online, check KRA PIN status, iTax PIN checker, verify KRA PIN without captcha, active KRA PIN verification Kenya, KRA taxpayer name lookup, verify A and P KRA PIN, PAYE VAT obligation checker',
      },
      obligations: {
        title: 'Check KRA Tax Obligations (PAYE, VAT) – KRA PIN Checker',
        description:
          'Check registered iTax tax obligations including PAYE, VAT, Individual Income Tax, and Turnover Tax for any KRA PIN in Kenya.',
      },
      'vat-exemption': {
        title: 'VAT Exemption Certificate Checker – KRA PIN Checker',
        description:
          'Verify KRA VAT Exemption Certificate validity, approved certificate numbers, and associated taxpayer KRA PINs in Kenya.',
      },
      'import-cert': {
        title: 'Import Certificate Checker by PIN – KRA PIN Checker',
        description:
          'Verify KRA Import Certificate validity, certificate numbers, approval status, and imported product categories by KRA PIN in Kenya.',
      },
      'tax-station': {
        title: 'Know KRA Tax Service Office (Station) – KRA PIN Checker',
        description:
          'Check the official KRA Tax Service Office (stationName) assigned to any Kenyan taxpayer KRA PIN instantly.',
      },
      bulk: {
        title: 'Bulk KRA PIN Checker & Excel Export – KRA PIN Checker',
        description:
          'Verify multiple Kenyan National IDs and KRA PINs in bulk and download clean Excel or CSV compliance reports.',
      },
      pocket: {
        title: 'KRA PIN Pocket – Saved Taxpayer PINs & Quick Verify',
        description:
          'Save and organize up to 10 verified KRA PINs securely in your KRA PIN Pocket for fast re-checks.',
      },
      services: {
        title: 'KRA Services & iTax Assistance – Mwash Cyber Kenya',
        description:
          'Order fast KRA PIN certificate reprints, iTax email & phone updates, nil & P9 tax returns, and Tax Compliance Certificates (TCC) online in Kenya.',
      },
      sitemap: {
        title: 'Sitemap – KRA PIN Checker Tools & Pages',
        description:
          'Browse all KRA PIN Checker verification tools, tax obligation lookups, bulk Excel processor, e-services, and XML sitemap.',
      },
      history: {
        title: 'Verification Logs & Activity History – KRA PIN Checker',
        description:
          'Review your permanent KRA PIN lookup findings, verified taxpayer names, and tax obligations logs.',
      },
      settings: {
        title: 'Settings & Developer REST API – KRA PIN Checker',
        description:
          'Configure appearance, device verification alerts, and KRA PIN Checker Developer REST API keys.',
      },
      admin: {
        title: 'Admin Console – KRA PIN Checker',
        description: 'System administrator dashboard for KRA PIN Checker.',
      },
    };

    const defaultKeywords =
      'KRA PIN checker, check KRA PIN with ID, KRA PIN lookup Kenya, KRA PIN verification, iTax PIN checker, verify KRA PIN online, check KRA PIN by ID number, KRA tax obligations check, bulk KRA PIN checker, KRA PIN retrieval Kenya, Mwash Cyber';
    const current = seoByTab[activeTab] || seoByTab['id-lookup'];
    document.title = current.title;

    const isPublicIndexable = isKnownRoute && PUBLIC_INDEXABLE_TABS.has(activeTab);
    const canonicalPath = isPublicIndexable ? TAB_TO_PATH[activeTab] || '/' : '/';
    const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };

    setMeta(
      'meta[name="robots"]',
      isPublicIndexable
        ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
        : 'noindex, follow'
    );
    setMeta('meta[name="description"]', current.description);
    setMeta('meta[name="keywords"]', current.keywords || defaultKeywords);
    setMeta('meta[property="og:title"]', current.title);
    setMeta('meta[property="og:description"]', current.description);
    setMeta('meta[property="og:url"]', canonicalUrl);
    setMeta('meta[name="twitter:title"]', current.title);
    setMeta('meta[name="twitter:description"]', current.description);

    // Inject / update route-specific Schema.org JSON-LD (HowTo, FAQPage, SoftwareApplication, BreadcrumbList)
    const routeLdId = 'kra-route-jsonld';
    let routeLdScript = document.getElementById(routeLdId) as HTMLScriptElement | null;
    if (isPublicIndexable && activeTab !== 'id-lookup') {
      const breadcrumbLabel =
        activeTab === 'pin-verify'
          ? 'Verify KRA PIN'
          : activeTab === 'obligations'
          ? 'Tax Obligations'
          : activeTab === 'bulk'
          ? 'Bulk KRA Checker'
          : activeTab === 'services'
          ? 'KRA Services'
          : current.title.split('–')[0].trim();

      const graph: Record<string, unknown>[] = [
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: current.title,
          description: current.description,
          inLanguage: 'en-KE',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'KRA PIN Checker',
              item: `${CANONICAL_ORIGIN}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: breadcrumbLabel,
              item: canonicalUrl,
            },
          ],
        },
      ];

      if (activeTab === 'pin-verify') {
        graph.push(
          {
            '@type': 'SoftwareApplication',
            name: 'Verify KRA PIN Online – KRA PIN Checker',
            url: canonicalUrl,
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web, Android, iOS',
            areaServed: { '@type': 'Country', name: 'Kenya' },
            description: current.description,
            featureList: [
              'Verify 11-character KRA PIN status without iTax CAPTCHA',
              'Confirm registered taxpayer name and Individual (A) vs Company (P) entity',
              'View registered tax obligations including Income Tax, PAYE, VAT, and TOT',
              'Copy verified KRA PIN, save to PIN Pocket, or share verification card',
            ],
            offers: {
              '@type': 'Offer',
              price: '20',
              priceCurrency: 'KES',
              description: 'Paid checks from KSh 20 via M-Pesa STK Push; new accounts unlock 10 free checks on first purchase from KSh 50.',
            },
          },
          {
            '@type': 'HowTo',
            name: 'How to Verify a KRA PIN Online in Kenya',
            description:
              'Check whether any 11-character individual or company KRA PIN is genuine and active on iTax without solving a math captcha.',
            totalTime: 'PT10S',
            step: [
              {
                '@type': 'HowToStep',
                position: 1,
                name: 'Type or paste the KRA PIN',
                text: 'Enter an individual PIN starting with A (e.g. A012345678Z) or a business/company PIN starting with P (e.g. P051234567M).',
              },
              {
                '@type': 'HowToStep',
                position: 2,
                name: 'Click Verify KRA PIN — No Captcha',
                text: 'Our KRA PIN Checker queries KRA taxpayer records directly without requiring an iTax login password or arithmetic security stamp captcha.',
              },
              {
                '@type': 'HowToStep',
                position: 3,
                name: 'Review Taxpayer Name & Tax Types',
                text: 'Instantly confirm PIN status (Active/Inactive), registered taxpayer name, entity type, and tax obligations (Income Tax, PAYE, VAT, or TOT), then copy or save to PIN Pocket.',
              },
            ],
          },
          {
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: 'How do I check if a KRA PIN is genuine and active?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Enter the 11-character KRA PIN into the Verify KRA PIN tool above and click Verify KRA PIN. You immediately see whether the PIN is Active in KRA records along with the registered taxpayer name and tax obligations.',
                },
              },
              {
                '@type': 'Question',
                name: 'Do I need an iTax password or math captcha to verify a KRA PIN?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'No. Unlike the manual iTax portal PIN Checker that requires solving a security stamp calculation on every lookup, KRA PIN Checker verifies KRA PINs automatically without an iTax password or captcha.',
                },
              },
              {
                '@type': 'Question',
                name: 'What is the difference between KRA PINs starting with A and P?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'A KRA PIN starting with A belongs to an individual taxpayer (Kenyan resident or non-resident), while a KRA PIN starting with P belongs to a non-individual entity such as a limited company, partnership, school, SACCO, or NGO.',
                },
              },
              {
                '@type': 'Question',
                name: 'What details does the KRA PIN Verification tool show?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Each verified result returns the validated 11-character KRA PIN, official registered taxpayer or company name, PIN status (Active or Inactive), taxpayer entity type, and registered iTax tax obligations such as Income Tax, PAYE, VAT, or TOT.',
                },
              },
              {
                '@type': 'Question',
                name: 'Why should businesses verify supplier and employee KRA PINs?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Kenyan employers, withholding agents, and eTIMS-compliant businesses must confirm that employee and supplier KRA PINs are active and match the payee name before running PAYE payroll, deducting Withholding Tax (WHT), or claiming input VAT.',
                },
              },
              {
                '@type': 'Question',
                name: 'What if a KRA PIN fails validation or needs a certificate reprint?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Double-check that all 11 characters are accurate (prefix letter, 9 digits, trailing letter). If you forgot the PIN, use the ID to PIN tab with a National ID, or order a KRA PIN Certificate Reprint (KSh 100) or iTax Email/Phone Update (KSh 150) online.',
                },
              },
            ],
          }
        );
      }

      if (!routeLdScript) {
        routeLdScript = document.createElement('script');
        routeLdScript.id = routeLdId;
        routeLdScript.type = 'application/ld+json';
        document.head.appendChild(routeLdScript);
      }
      routeLdScript.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': graph,
      });
    } else if (routeLdScript) {
      routeLdScript.remove();
    }
  }, [activeTab, isKnownRoute]);

  // Real-time Admin Notifications: SSE stream + serverless polling fallback
  useEffect(() => {
    if (!isAdmin) {
      setAdminNotifications([]);
      setUnreadNotificationsCount(0);
      seenNotifIdsRef.current.clear();
      initialNotifSeededRef.current = false;
      return;
    }

    let cancelled = false;

    const pushLiveNotification = (notif: AdminNotificationRecord) => {
      if (!notif?.id || seenNotifIdsRef.current.has(notif.id)) return;
      seenNotifIdsRef.current.add(notif.id);
      if (notif.createdAt > lastPollIsoRef.current) {
        lastPollIsoRef.current = notif.createdAt;
      }

      setAdminNotifications((prev) => {
        const merged = [notif, ...prev.filter((p) => p.id !== notif.id)].slice(0, 100);
        return merged;
      });
      if (!notif.read) {
        setUnreadNotificationsCount((c) => c + 1);
      }
      setAdminRefreshCounter((c) => c + 1);

      showToast({
        type: notif.type === 'payment' || notif.type === 'api_key' ? 'success' : 'info',
        title: notif.title,
        badge: notif.input || notif.actorEmail || notif.status || 'Live',
        message: notif.message,
      });

      if (desktopAlertsRef.current) {
        void sendDeviceNotification({
          title: notif.title,
          body: notif.message,
          tag: notif.id,
          url: `/?notif_view=admin-activity&notif_id=${encodeURIComponent(notif.id)}`,
        });
      }
    };

    const seedSnapshot = (items: AdminNotificationRecord[], unread: number) => {
      for (const n of items) {
        seenNotifIdsRef.current.add(n.id);
        if (n.createdAt > lastPollIsoRef.current) {
          lastPollIsoRef.current = n.createdAt;
        }
      }
      setAdminNotifications(items);
      setUnreadNotificationsCount(unread);
      initialNotifSeededRef.current = true;
    };

    const token = getStoredSessionToken();
    const streamUrl = token
      ? `/api/admin/notifications/stream?token=${encodeURIComponent(token)}`
      : '/api/admin/notifications/stream';

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(streamUrl, { withCredentials: true });
      eventSource.addEventListener('snapshot', (ev: MessageEvent) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(ev.data);
          seedSnapshot(payload.notifications || [], payload.unreadCount || 0);
        } catch {
          // Ignore malformed snapshot
        }
      });
      eventSource.addEventListener('notification', (ev: MessageEvent) => {
        if (cancelled) return;
        try {
          const notif = JSON.parse(ev.data) as AdminNotificationRecord;
          pushLiveNotification(notif);
        } catch {
          // Ignore malformed event
        }
      });
    } catch {
      // Fallback polling below still handles updates
    }

    const pollInterval = window.setInterval(() => {
      if (cancelled) return;
      if (!initialNotifSeededRef.current) {
        void fetchAdminNotifications()
          .then((res) => {
            if (!cancelled && !initialNotifSeededRef.current) {
              seedSnapshot(res.notifications, res.unreadCount);
            }
          })
          .catch(() => {});
        return;
      }

      void fetchAdminNotifications(lastPollIsoRef.current)
        .then((res) => {
          if (cancelled || !res.notifications.length) return;
          // Oldest-first so UI prepends chronologically
          const ordered = [...res.notifications].sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
          );
          for (const item of ordered) {
            pushLiveNotification(item);
          }
        })
        .catch(() => {});
    }, 6000);

    return () => {
      cancelled = true;
      window.clearInterval(pollInterval);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [isAdmin, showToast]);

  // Sync Account Activity Log & KRA PIN Pocket whenever active user account changes
  useEffect(() => {
    const sub = user?.sub;
    if (!sub) {
      setLogs(readStoredArray<ActivityCheckLog>(GUEST_LOGS_STORAGE_KEY));
      setPocket([]);
      return;
    }

    let cancelled = false;
    const cachedLogs = readStoredArray<ActivityCheckLog>(getLogsStorageKey(sub));
    const cachedPocket = readStoredArray<SavedPinRecord>(getPocketStorageKey(sub));

    setLogs(cachedLogs);
    setPocket(cachedPocket);

    Promise.all([
      fetchAccountActivityLogs().catch(() => [] as ActivityCheckLog[]),
      fetchPinPocket()
        .then((res) => ({ ok: true as const, pocket: res.pocket }))
        .catch(() => ({ ok: false as const, pocket: [] as SavedPinRecord[] })),
    ]).then(([serverLogs, pocketRes]) => {
      if (cancelled) return;

      const serverPocket = pocketRes.pocket;
      const mergedLogs = mergeLogsClient(serverLogs, cachedLogs);
      setLogs(mergedLogs);
      writeStoredArray(getLogsStorageKey(sub), mergedLogs);
      const serverIdSet = new Set(serverLogs.map((item) => item.id));
      const hasUnsyncedLogs = mergedLogs.some((item) => item.id && !serverIdSet.has(item.id));
      if (hasUnsyncedLogs) {
        void syncAccountActivityLogs(mergedLogs);
      }

      // Merge local cache & server pocket respecting max 10 cap
      const byPin = new Map<string, SavedPinRecord>();
      for (const item of [...serverPocket, ...cachedPocket]) {
        if (item?.pin && !byPin.has(item.pin.toUpperCase())) {
          byPin.set(item.pin.toUpperCase(), { ...item, pin: item.pin.toUpperCase() });
        }
      }
      const mergedPocket = Array.from(byPin.values()).slice(0, MAX_POCKET_PINS);
      setPocket(mergedPocket);
      writeStoredArray(getPocketStorageKey(sub), mergedPocket);
      const serverPinSet = new Set(serverPocket.map((item) => item.pin.toUpperCase()));
      const hasUnsyncedCachedPins = mergedPocket.some((item) => !serverPinSet.has(item.pin.toUpperCase()));
      if (pocketRes.ok && hasUnsyncedCachedPins) {
        void syncPinPocket(mergedPocket);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [user?.sub]);

  // Load Auth / Paystack config and current user session
  const refreshSession = useCallback(async () => {
    try {
      const [cfg, session] = await Promise.all([
        fetchPublicAuthConfig().catch(() => null),
        fetchCurrentSession(),
      ]);
      if (cfg) setAuthConfig(cfg);
      if (session.blocked) {
        setUser(null);
        setCredits(null);
        const msg =
          session.blockedMessage ||
          'Your account has been suspended by the administrator.';
        setAuthError(msg);
        showToast({
          type: 'error',
          title: 'Account Suspended',
          message: msg,
        });
      } else if (session.authenticated && session.user) {
        setUser(session.user);
        setCredits(session.credits);
        if (!session.offlineFallback) {
          setStoredUserSnapshot(session.user, session.credits ?? null);
        }
      } else if (!session.offlineFallback) {
        setUser(null);
        setCredits(null);
      }
      if (isDeviceAlertsEnabled()) {
        setDesktopAlertsEnabled(true);
        void syncPushSubscriptionWithServer({
          token: getStoredSessionToken(),
          installed: isInstalledStandaloneApp(),
        });
      }
      return session;
    } catch (err) {
      console.warn('Failed to load session:', err);
      return null;
    }
  }, [showToast]);

  useEffect(() => {
    const onUserBlocked = (e: Event) => {
      const msg =
        (e as CustomEvent<{ message?: string }>).detail?.message ||
        'Your account has been suspended by the administrator.';
      setUser(null);
      setCredits(null);
      setAuthError(msg);
      showToast({
        type: 'error',
        title: 'Account Suspended',
        message: msg,
      });
    };
    window.addEventListener('kra-user-blocked', onUserBlocked);
    return () => window.removeEventListener('kra-user-blocked', onUserBlocked);
  }, [showToast]);

  // Silently renew persistent session when returning to app or regaining connectivity
  useEffect(() => {
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void refreshSession();
      }
    };
    const handleOnline = () => {
      void refreshSession();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleOnline);
    };
  }, [refreshSession]);

  // Record every app visit (including anonymous visitors) for Admin analytics
  useEffect(() => {
    void reportAppVisit();
  }, []);

  // Process same-page Login & Paystack redirect results on load
  useEffect(() => {
    let urlChanged = false;

    if (window.location.hash && window.location.hash.includes('auth_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const token = hashParams.get('auth_token');
      if (token) {
        setStoredSessionToken(token);
      }
      urlChanged = true;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const authStatus = searchParams.get('auth_status');
    const returnedAuthError = searchParams.get('auth_error');
    const paymentStatus = searchParams.get('payment_status');
    const purchaseType = searchParams.get('purchase_type');
    const checksAdded = searchParams.get('checks_added');
    const paymentError = searchParams.get('payment_error');
    const reference = searchParams.get('reference');
    const notifView = searchParams.get('notif_view');
    const notifId = searchParams.get('notif_id');
    const notifLog = searchParams.get('notif_log');
    const notifPin = searchParams.get('notif_pin');
    const mergedChecksParam = parseInt(searchParams.get('merged_checks') || '0', 10) || 0;
    const bonusFreeParam = parseInt(searchParams.get('bonus_free') || '0', 10) || 0;

    if (authStatus || returnedAuthError || paymentStatus || notifView || mergedChecksParam > 0 || bonusFreeParam > 0) {
      urlChanged = true;
    }

    if (urlChanged) {
      window.history.replaceState(null, '', window.location.pathname);
    }

    if (notifView === 'admin-activity') {
      setPendingNotifRoute({
        view: 'admin-activity',
        notifId,
      });
    } else if (notifView === 'result') {
      setPendingNotifRoute({
        view: 'result',
        logId: notifLog || '__latest__',
        pin: notifPin,
      });
    }

    if (returnedAuthError) {
      setAuthError(returnedAuthError);
      setIsAuthModalOpen(true);
      showToast({
        type: 'error',
        title: 'Login Not Completed',
        message: returnedAuthError,
      });
    }

    if (paymentStatus === 'error') {
      showToast({
        type: 'error',
        title: 'Payment Not Completed',
        message: paymentError || 'Payment was not completed.',
      });
    } else if (paymentStatus === 'success') {
      if (purchaseType === 'site_license' && reference) {
        verifyPaystackPayment(reference)
          .then((res) => {
            if (res.license) {
              setReturnedLicense(res.license);
              setIsCloneModalOpen(true);
              showToast({
                type: 'success',
                title: 'Clone License Issued',
                badge: res.license.licenseKey,
                message: `Ready for ${res.license.targetDomain}`,
              });
            }
          })
          .catch(() => {});
      } else if (purchaseType === 'api_key' && reference) {
        verifyPaystackPayment(reference)
          .then((res) => {
            if (res.apiKeyRecord) {
              setReturnedApiKey(res.apiKeyRecord);
              setSettingsInitialTab('developer-api');
              setIsSettingsOpen(true);
              showToast({
                type: 'success',
                title: 'Annual API Key Activated',
                badge: res.apiKeyRecord.label,
                message: 'Your 1-year KRA Developer API key is ready to use.',
              });
            }
          })
          .catch(() => {});
      } else {
        showToast({
          type: 'success',
          title: bonusFreeParam > 0 ? 'Payment Confirmed + Bonus Unlocked' : 'Payment Confirmed',
          badge:
            bonusFreeParam > 0
              ? `+${checksAdded || '1'} + ${bonusFreeParam} Free`
              : `+${checksAdded || '1'} Check(s)`,
          message:
            bonusFreeParam > 0
              ? `Added +${checksAdded || '1'} paid check(s) plus +${bonusFreeParam} FREE first-purchase bonus checks!`
              : 'Paystack credits have been added to your account.',
        });
      }
    }

    window.__setKraLaunchStatus?.('Checking your session & credits...');
    const splashFallbackTimer = window.setTimeout(() => {
      window.__dismissKraLaunchSplash?.();
    }, 1500);

    void refreshSession()
      .then(async (session) => {
        if (authStatus === 'success') {
          let activeCredits = session?.credits;
          let combinedChecks = mergedChecksParam;
          let bonusAwarded = bonusFreeParam;

          const pendingGuestToken = getPendingGuestToken();
          if (pendingGuestToken) {
            if (combinedChecks <= 0 && session?.authenticated && session.user && !session.user.isGuest) {
              const mergeRes = await mergeGuestPassSession(pendingGuestToken).catch(() => null);
              if (mergeRes && (mergeRes.mergedPaidChecks > 0 || (mergeRes.bonusFreeChecksAwarded || 0) > 0)) {
                combinedChecks = mergeRes.mergedPaidChecks;
                bonusAwarded = Math.max(bonusAwarded, Number(mergeRes.bonusFreeChecksAwarded || 0));
                if (mergeRes.credits) {
                  activeCredits = mergeRes.credits;
                  setCredits(mergeRes.credits);
                }
                if (mergeRes.user) {
                  setUser(mergeRes.user);
                  setStoredUserSnapshot(mergeRes.user, mergeRes.credits ?? null);
                }
              }
            }
            clearPendingGuestToken();
          }

          if (activeCredits?.freeChecksRevoked) {
            showToast({
              type: 'info',
              title: combinedChecks > 0 ? 'Guest Checks Combined' : 'Login Successful',
              badge: `${activeCredits.totalRemaining} Credits`,
              message:
                combinedChecks > 0
                  ? `Combined +${combinedChecks} Guest Pass check(s) onto your account (${activeCredits.totalRemaining} paid checks ready).`
                  : 'Account signed in. Complimentary free checks are unavailable on this account — pay via M-Pesa STK Push to check PINs.',
            });
          } else if (activeCredits?.firstPurchaseFreeBonusPending) {
            const minBonusKes = activeCredits.firstPurchaseBonusMinKes ?? 50;
            showToast({
              type: 'success',
              title: combinedChecks > 0 ? 'Guest Pass Combined' : 'Login Successful',
              badge: `${activeCredits.totalRemaining} Checks Ready`,
              message:
                combinedChecks > 0
                  ? `Added your ${combinedChecks} Guest Pass check(s). First purchase from KSh ${minBonusKes} unlocks +10 free checks!`
                  : `Account active! Make your first purchase from KSh ${minBonusKes} to unlock +10 Free Checks (6 paid + 10 free = 16 checks).`,
            });
          } else {
            const readyCount = activeCredits?.totalRemaining ?? 0;
            showToast({
              type: 'success',
              title:
                combinedChecks > 0 && bonusAwarded > 0
                  ? 'Guest Pass Combined + Free Bonus'
                  : combinedChecks > 0
                  ? 'Guest Pass Combined'
                  : 'Login Successful',
              badge: `${readyCount} Checks Ready`,
              message:
                combinedChecks > 0 && bonusAwarded > 0
                  ? `Added your ${combinedChecks} Guest Pass check(s) + ${bonusAwarded} free checks (${readyCount} total ready).`
                  : combinedChecks > 0
                  ? `Added your ${combinedChecks} Guest Pass check(s) onto your account (${readyCount} total ready).`
                  : 'Your account is active and ready to verify KRA PINs.',
            });
          }
        } else if (session?.authenticated && session.user && !session.user.isGuest && getPendingGuestToken()) {
          clearPendingGuestToken();
        }
      })
      .finally(() => {
        window.clearTimeout(splashFallbackTimer);
        window.__dismissKraLaunchSplash?.();
      });
  }, [refreshSession, showToast]);

  // Listen for popup / WebView postMessage completions from /auth/callback and /payment/callback
  useEffect(() => {
    const isTrustedOrigin = (origin: string) => {
      if (!origin) return false;
      if (origin === window.location.origin) return true;
      try {
        const parsed = new URL(origin);
        return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      } catch {
        return false;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOrigin(event.origin)) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'KRA_AUTH_SUCCESS') {
        const mergedFromCallback = Number(data.mergedGuestChecks || 0);
        const bonusFromCallback = Number(data.bonusFreeChecksAwarded || 0);
        const pendingGuestToken = getPendingGuestToken();
        if (data.token) {
          setStoredSessionToken(data.token);
        }
        if (data.user) {
          setUser(data.user);
          setStoredUserSnapshot(data.user, data.credits ?? null);
        }
        if (data.credits) setCredits(data.credits);
        setAuthError(null);
        setIsAuthModalOpen(false);
        const displayName =
          data.user?.name && !String(data.user.name).includes('@') ? String(data.user.name) : '';
        const readyTotal = Number(data.credits?.totalRemaining ?? 0);
        const pendingBonus = Boolean(data.credits?.firstPurchaseFreeBonusPending);
        const minBonusKes = Number(data.credits?.firstPurchaseBonusMinKes ?? 50);
        showToast({
          type: 'success',
          title: mergedFromCallback > 0 ? 'Guest Checks Combined' : 'Login Successful',
          badge:
            mergedFromCallback > 0
              ? `+${mergedFromCallback} Guest · ${readyTotal} Ready`
              : `${readyTotal} Checks Ready`,
          message:
            mergedFromCallback > 0 && bonusFromCallback > 0
              ? `Welcome${displayName ? ` ${displayName}` : ''}! Your ${mergedFromCallback} Guest Pass check(s) + ${bonusFromCallback} free checks are ready (${readyTotal} total).`
              : mergedFromCallback > 0
              ? `Welcome${displayName ? ` ${displayName}` : ''}! Combined ${mergedFromCallback} Guest Pass check(s) (${readyTotal} total).${pendingBonus ? ` First purchase from KSh ${minBonusKes} unlocks +10 free.` : ''}`
              : pendingBonus
              ? `Signed in${displayName ? ` as ${displayName}` : ''}. Buy from KSh ${minBonusKes} to unlock +10 Free Checks!`
              : `Signed in${displayName ? ` as ${displayName}` : ''}.`,
        });

        if (pendingGuestToken) {
          clearPendingGuestToken();
          if (mergedFromCallback <= 0 && data.user && !data.user.isGuest) {
            void mergeGuestPassSession(pendingGuestToken)
              .then((res) => {
                const mergeBonus = Number(res.bonusFreeChecksAwarded || 0);
                if (res.mergedPaidChecks > 0 || mergeBonus > 0) {
                  if (res.user) {
                    setUser(res.user);
                    setStoredUserSnapshot(res.user, res.credits ?? null);
                  }
                  if (res.credits) {
                    setCredits(res.credits);
                  }
                  const totalReady = res.credits?.totalRemaining ?? 0;
                  showToast({
                    type: 'success',
                    title: mergeBonus > 0 ? 'Guest Pass + Free Bonus' : 'Guest Pass Combined',
                    badge: `+${res.mergedPaidChecks}${mergeBonus > 0 ? ` + ${mergeBonus} Free` : ''} · ${totalReady} Ready`,
                    message:
                      mergeBonus > 0
                        ? `Added ${res.mergedPaidChecks} Guest Pass check(s) + ${mergeBonus} FREE bonus checks!`
                        : `Added ${res.mergedPaidChecks} Guest Pass check(s) onto your account balance.`,
                  });
                }
              })
              .catch(() => {});
          }
        }
        void refreshSession();
      } else if (data.type === 'KRA_AUTH_ERROR') {
        setAuthError(data.error || 'Login was not completed.');
        setIsAuthModalOpen(true);
        showToast({
          type: 'error',
          title: 'Login Error',
          message: data.error || 'Login was not completed.',
        });
      } else if (data.type === 'KRA_PAYMENT_SUCCESS') {
        if (data.token) {
          setStoredSessionToken(data.token);
        }
        if (data.user) {
          setUser(data.user);
          setStoredUserSnapshot(data.user, data.credits ?? null);
        }
        if (data.credits) setCredits(data.credits);

        if (data.purchaseType === 'site_license' && data.license) {
          setReturnedLicense(data.license);
          setIsCloneModalOpen(true);
          showToast({
            type: 'success',
            title: 'Clone License Ready',
            badge: data.license.licenseKey,
            message: 'Your site license & deployment kit are ready.',
          });
        } else if (data.purchaseType === 'api_key' && data.apiKeyRecord) {
          setReturnedApiKey(data.apiKeyRecord);
          setSettingsInitialTab('developer-api');
          setIsSettingsOpen(true);
          showToast({
            type: 'success',
            title: 'Annual API Key Activated',
            badge: data.apiKeyRecord.label,
            message: 'Your 1-year Developer API Key is active.',
          });
        } else {
          setIsPaystackModalOpen(false);
          const bonusAwarded = Number(data.bonusFreeChecksAwarded || 0);
          showToast({
            type: 'success',
            title: bonusAwarded > 0 ? 'Payment Confirmed + Bonus Unlocked' : 'Payment Confirmed',
            badge:
              bonusAwarded > 0
                ? `+${data.checksAdded || '1'} + ${bonusAwarded} Free`
                : `+${data.checksAdded || '1'} Check(s)`,
            message:
              bonusAwarded > 0
                ? `Added +${data.checksAdded || '1'} paid check(s) plus +${bonusAwarded} FREE bonus checks!`
                : 'Paystack credits added to your balance.',
          });
        }
        void refreshSession();
      } else if (data.type === 'KRA_PAYMENT_ERROR') {
        showToast({
          type: 'error',
          title: 'Payment Not Completed',
          message: data.error || 'Payment was not completed.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshSession, showToast]);

  // Handle opening a device notification (either from Service Worker postMessage or desktop Notification onclick)
  const routeFromNotificationUrl = useCallback((rawUrl?: string | null) => {
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const view = parsed.searchParams.get('notif_view');
      const notifId = parsed.searchParams.get('notif_id');
      const logId = parsed.searchParams.get('notif_log');
      const pin = parsed.searchParams.get('notif_pin');
      if (view === 'admin-activity') {
        setPendingNotifRoute({ view: 'admin-activity', notifId });
      } else if (view === 'result') {
        setPendingNotifRoute({ view: 'result', logId: logId || '__latest__', pin });
      }
    } catch {
      // Ignore malformed notification URL
    }
  }, []);

  useEffect(() => {
    const onCustomNotifClick = (e: Event) => {
      const detail = (e as CustomEvent<{ url?: string }>).detail;
      routeFromNotificationUrl(detail?.url);
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'KRA_NOTIFICATION_CLICK') {
        routeFromNotificationUrl(event.data.url || event.data?.data?.url);
      }
    };

    window.addEventListener('kra-notification-click', onCustomNotifClick);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.removeEventListener('kra-notification-click', onCustomNotifClick);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [routeFromNotificationUrl]);

  useEffect(() => {
    if (!pendingNotifRoute) return;
    if (pendingNotifRoute.view === 'admin-activity') {
      if (isAdmin) {
        setActiveTab('admin');
        setHighlightedNotifId(pendingNotifRoute.notifId || null);
        setOpenNotifPanelSignal((c) => c + 1);
        setPendingNotifRoute(null);
      } else if (user) {
        // Non-admin user falls back to Activity Log
        setActiveTab('history');
        setPendingNotifRoute(null);
      }
    } else if (pendingNotifRoute.view === 'result') {
      setActiveTab('history');
      setHighlightedLogId(pendingNotifRoute.logId || '__latest__');
      setHighlightedPin(pendingNotifRoute.pin || null);
      setPendingNotifRoute(null);
    }
  }, [pendingNotifRoute, isAdmin, user]);

  // Watch OS color scheme when set to Auto (system) with Safari fallback
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, []);

  // Dark / Light mode effect
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      if (themePreference === 'system') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, themePreference);
      }
    } catch {
      // Ignore storage error
    }
  }, [darkMode, themePreference]);

  const handleLogout = async () => {
    await logoutSession();
    try {
      sessionStorage.removeItem('kra_admin_overview_cache');
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    setCredits(null);
    setLogs(readStoredArray<ActivityCheckLog>(GUEST_LOGS_STORAGE_KEY));
    setPocket([]);
  };

  const handleCreditsUpdated = useCallback(
    (updated: CreditsSummary) => {
      setCredits(updated);
      if (user) {
        setStoredUserSnapshot(user, updated);
      }
    },
    [user]
  );

  const handleSessionCreated = useCallback((newUser: AuthUser, newCredits: CreditsSummary) => {
    setUser(newUser);
    setCredits(newCredits);
    setStoredUserSnapshot(newUser, newCredits);
  }, []);

  const handleRequireAuth = useCallback(() => {
    if (user?.isGuest) {
      savePendingGuestToken();
    }
    setIsAuthModalOpen(true);
  }, [user?.isGuest]);

  const handleRequirePayment = useCallback(
    (
      latestCredits?: CreditsSummary,
      bulkTierId?: BulkPricingTier['id'],
      recommendedSingleChecks?: number
    ) => {
      if (latestCredits) setCredits(latestCredits);
      setPaystackBulkTierId(bulkTierId || null);
      setPaystackSingleChecks(recommendedSingleChecks || null);
      setIsPaystackModalOpen(true);
    },
    []
  );

  // Account-synced activity logger with rich findings
  const handleLogActivity = useCallback(
    (entry: {
      mode: 'id' | 'pin' | 'obligations' | 'vat-exemption' | 'import-certificate' | 'tax-station' | 'bulk' | 'pocket';
      input: string;
      taxpayerType?: TaxpayerType;
      success: boolean;
      resultTitle?: string;
      resultDetail?: string;
      pin?: string;
      taxpayerName?: string;
      status?: string;
      obligations?: string[];
    }) => {
      const now = new Date();
      const newLog: ActivityCheckLog = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        mode: entry.mode,
        input: entry.input,
        taxpayerType: entry.taxpayerType,
        success: entry.success,
        resultTitle: entry.resultTitle,
        resultDetail: entry.resultDetail,
        pin: entry.pin,
        taxpayerName: entry.taxpayerName,
        status: entry.status,
        obligations: entry.obligations,
        createdAt: now.toISOString(),
        timestamp: now.toLocaleString('en-GB', {
          timeZone: 'Africa/Nairobi',
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
      };

      setLogs((prev) => {
        const updated = [newLog, ...prev].slice(0, 500);
        writeStoredArray(getLogsStorageKey(user?.sub), updated);
        return updated;
      });

      if (entry.success && entry.pin) {
        setServiceOrderContext({
          pin: entry.pin,
          taxpayerName: entry.taxpayerName,
          idNumber: entry.mode === 'id' ? entry.input : undefined,
          taxpayerType: entry.taxpayerType,
          status: entry.status,
          obligations: entry.obligations,
        });
      }

      if (user?.sub) {
        void syncAccountActivityLogs([newLog]);
      }

      if (desktopAlertsRef.current) {
        let notifTitle = 'KRA Verification Notice';
        let notifBody = `${entry.input}: ${entry.resultDetail || entry.resultTitle || 'Completed'}`;

        if (entry.mode === 'bulk') {
          notifTitle = entry.success ? 'Bulk KRA Verification Complete' : 'Bulk Verification Notice';
          notifBody = `${entry.resultTitle || entry.input}${entry.resultDetail ? ` • ${entry.resultDetail}` : ''}`;
        } else if (entry.success) {
          if (entry.mode === 'id') {
            notifTitle = `KRA PIN Found${entry.pin ? ` • ${entry.pin}` : ''}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || entry.input}${entry.status ? ` (${entry.status})` : ''}`;
          } else if (entry.mode === 'pin') {
            notifTitle = `KRA PIN Verified • ${entry.pin || entry.input}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || 'Verified'}${entry.status ? ` (${entry.status})` : ''}`;
          } else if (entry.mode === 'obligations') {
            notifTitle = `Tax Obligations Checked • ${entry.pin || entry.input}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || 'Obligations retrieved'}`;
          } else if (entry.mode === 'vat-exemption') {
            notifTitle = `VAT Exemption Valid • ${entry.input}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || 'Approved'}${entry.pin ? ` (${entry.pin})` : ''}`;
          } else if (entry.mode === 'import-certificate') {
            notifTitle = `Import Certificate Valid • ${entry.pin || entry.input}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || 'Approved'}${entry.resultDetail ? ` · ${entry.resultDetail}` : ''}`;
          } else if (entry.mode === 'tax-station') {
            notifTitle = `KRA Tax Station Found • ${entry.pin || entry.input}`;
            notifBody = `${entry.resultTitle || entry.resultDetail || 'Station resolved'}`;
          } else if (entry.mode === 'pocket') {
            notifTitle = `PIN Pocket Updated • ${entry.pin || entry.input}`;
            notifBody = `${entry.taxpayerName || entry.resultTitle || 'Saved'}`;
          }
        }

        void sendDeviceNotification({
          title: notifTitle,
          body: notifBody,
          tag: `kra-verify-${entry.mode}-${entry.pin || entry.input}-${newLog.id}`,
          url: `/?notif_view=result&notif_log=${encodeURIComponent(newLog.id)}${
            entry.pin ? `&notif_pin=${encodeURIComponent(entry.pin)}` : ''
          }`,
        });
      }
    },
    [user?.sub]
  );

  const handleClearLogs = () => {
    setLogs([]);
    const key = getLogsStorageKey(user?.sub);
    if (key) localStorage.removeItem(key);
    if (user?.sub) {
      void clearAccountActivityLogs();
    }
  };

  // KRA PIN Pocket handlers
  const handlePocketChange = useCallback(
    (nextPocket: SavedPinRecord[]) => {
      const capped = nextPocket.slice(0, MAX_POCKET_PINS);
      setPocket(capped);
      writeStoredArray(getPocketStorageKey(user?.sub), capped);
      if (user?.sub) {
        void fetchAccountActivityLogs()
          .then((serverLogs) => {
            if (serverLogs.length > 0) {
              setLogs((prev) => {
                const merged = mergeLogsClient(serverLogs, prev);
                writeStoredArray(getLogsStorageKey(user.sub), merged);
                return merged;
              });
            }
          })
          .catch(() => {});
      }
    },
    [user?.sub]
  );

  const handleSaveToPocket = useCallback(
    async (entry: Omit<SavedPinRecord, 'savedAt'>) => {
      if (!user) {
        setIsAuthModalOpen(true);
        showToast({
          type: 'warning',
          title: 'Login Required to Save PIN',
          message: 'Sign in so your KRA PIN Pocket stays synced to your account.',
        });
        return;
      }

      const cleanPin = entry.pin.trim().toUpperCase();
      const exists = pocket.some((item) => item.pin === cleanPin);
      if (!exists && pocket.length >= MAX_POCKET_PINS) {
        showToast({
          type: 'error',
          title: 'KRA PIN Pocket Full',
          badge: `${pocket.length}/${MAX_POCKET_PINS}`,
          message: `You can store up to ${MAX_POCKET_PINS} PINs. Remove one in the PIN Pocket tab first.`,
        });
        return;
      }

      try {
        const res = await savePinToPocket({
          pin: cleanPin,
          name: entry.name,
          idNumber: entry.idNumber,
          taxpayerType: entry.taxpayerType,
          status: entry.status,
          obligations: entry.obligations,
        });
        handlePocketChange(res.pocket);
        showToast({
          type: 'success',
          title: exists ? 'Updated in PIN Pocket' : 'Saved to KRA PIN Pocket',
          badge: cleanPin,
          message: `${entry.name} (${res.pocket.length}/${MAX_POCKET_PINS} slots used)`,
        });
      } catch (err: any) {
        if (err instanceof KraAuthRequiredError || err?.status === 401) {
          setIsAuthModalOpen(true);
        } else if (err?.code === 'USER_BLOCKED' || err?.status === 403) {
          setUser(null);
          setCredits(null);
          setAuthError(err.message || 'Your account has been suspended by the administrator.');
          showToast({
            type: 'error',
            title: 'Account Suspended',
            message: err.message || 'Your account has been suspended by the administrator.',
          });
        } else {
          showToast({
            type: 'error',
            title: 'Could Not Save PIN',
            message: err.message || 'Unable to save KRA PIN to your account pocket.',
          });
        }
      }
    },
    [user, pocket, handlePocketChange, showToast]
  );

  // Cross-tab actions
  const handleSelectPinForVerify = (pin: string) => {
    setTargetPinForVerify(pin);
    navigateToTab('pin-verify');
  };

  const handleSelectPinForObligations = (pin: string) => {
    setTargetPinForObligations(pin);
    navigateToTab('obligations');
  };

  const handleOpenServicesWithContext = useCallback((context: VerifiedOrderContext) => {
    setServiceOrderContext(context);
    navigateToTab('services');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigateToTab]);

  const handleMarkNotificationsRead = useCallback(async () => {
    try {
      const res = await markAdminNotificationsReadApi();
      setAdminNotifications(res.notifications);
      setUnreadNotificationsCount(res.unreadCount);
    } catch {
      // Ignore error
    }
  }, []);

  const handleToggleDesktopAlerts = useCallback(async () => {
    if (desktopAlertsEnabled) {
      await disableDeviceNotifications();
      setDesktopAlertsEnabled(false);
      showToast({
        type: 'info',
        title: 'Device Notifications Paused',
        message: 'Re-enable anytime from the bell icon in the header.',
      });
      return;
    }

    const result = await enableDeviceNotifications({
      token: getStoredSessionToken(),
      installed: isInstalledStandaloneApp(),
    });

    if (result.ok) {
      setDesktopAlertsEnabled(true);
      setNotifBannerDismissed(true);
      try {
        localStorage.setItem('kra_notif_banner_dismissed', '1');
      } catch {
        // Ignore storage error
      }
      await sendDeviceNotification({
        title: 'KRA PIN Checker Alerts Active',
        body: isAdmin
          ? 'You will receive real-time login, verification, and payment alerts on this device.'
          : 'You will receive instant notifications whenever you verify a KRA PIN on this device.',
        tag: 'kra-alerts-enabled',
        url: isAdmin ? '/?notif_view=admin-activity' : '/?notif_view=result',
      });
      showToast({
        type: 'success',
        title: 'Device Notifications Enabled',
        message: isAdmin
          ? 'Instant iOS, Android & PC alerts active for logins, KRA checks, and payments.'
          : 'Instant iOS, Android & PC alerts active whenever you verify a KRA PIN.',
      });
      return;
    }

    if (result.reason === 'ios_install_required') {
      showToast({
        type: 'warning',
        title: 'Install App on iPhone / iPad First',
        message: 'Tap Share → Add to Home Screen in Safari, then open the installed app to enable iOS notifications.',
      });
    } else if (result.reason === 'unsupported') {
      showToast({
        type: 'warning',
        title: 'Device Notifications Unsupported',
        message: 'This browser does not support device notifications.',
      });
    } else if (result.reason === 'denied') {
      showToast({
        type: 'warning',
        title: 'Notifications Blocked',
        message: 'Allow notifications for KRA PIN Checker in your device or browser settings.',
      });
    }
  }, [desktopAlertsEnabled, isAdmin, showToast]);

  const pricePerCheck = authConfig?.pricing?.pricePerCheckKes ?? 10;
  const minChecks = authConfig?.pricing?.minChecks ?? 2;
  const minAmountKes = authConfig?.pricing?.minAmountKes ?? 20;
  const licensePrice = authConfig?.pricing?.siteLicensePriceKes ?? 5000;
  const apiKeyAnnualPriceKes = authConfig?.pricing?.apiKeyAnnualPriceKes ?? 1000;
  const bulkTiers = authConfig?.pricing?.bulkTiers;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased transition-colors duration-200 overflow-x-hidden relative">
      <BrandWatermark variant="page" />

      {/* Sticky Edge-to-Edge Compact Header */}
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setThemePreference(darkMode ? 'light' : 'dark')}
        onOpenSettings={() => {
          navigateToTab('settings');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        apiSettings={apiSettings}
        user={user}
        credits={credits}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onOpenPaystack={() => {
          setPaystackBulkTierId(null);
          setIsPaystackModalOpen(true);
        }}
        onOpenClone={() => setIsCloneModalOpen(true)}
        onLogout={handleLogout}
        adminNotifications={adminNotifications}
        unreadNotificationsCount={unreadNotificationsCount}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        onOpenAdminDashboard={() => navigateToTab('admin')}
        desktopAlertsEnabled={desktopAlertsEnabled}
        onToggleDesktopAlerts={handleToggleDesktopAlerts}
        openNotifPanelSignal={openNotifPanelSignal}
        highlightedNotifId={highlightedNotifId}
      />

      <div className="relative z-10 w-full max-w-6xl mx-auto px-3.5 sm:px-5 pt-3.5 pb-28 sm:pb-10">
        {/* Minimal Mobile-First Install Prompt */}
        <InstallAppBanner />

        {/* Installed App One-Tap Notification Opt-In (iOS / Android / PC) */}
        {!desktopAlertsEnabled &&
          !notifBannerDismissed &&
          (isInstalledStandaloneApp() || isDeviceNotificationSupported()) &&
          !needsIOSHomeScreenForNotifications() && (
            <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/60 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-800 dark:text-slate-200">
                <BellRing className="w-4 h-4 text-[#0BA4DB] shrink-0" />
                <span>
                  {isAdmin
                    ? 'Allow notifications on this device to receive real-time Admin alerts for every login & verification.'
                    : 'Allow notifications on this device to receive instant alerts whenever you verify a KRA PIN.'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="enable-device-notifications-banner-btn"
                  onClick={handleToggleDesktopAlerts}
                  className="px-3 py-1.5 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold text-xs cursor-pointer transition-colors"
                >
                  Allow Notifications
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotifBannerDismissed(true);
                    try {
                      localStorage.setItem('kra_notif_banner_dismissed', '1');
                    } catch {
                      // Ignore storage error
                    }
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Later
                </button>
              </div>
            </div>
          )}

        {authError && !user && (
          <div
            role="alert"
            className="mb-3 px-3.5 py-3 rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200"
          >
            <span className="font-semibold">{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="px-2.5 py-1 rounded-lg bg-red-100 dark:bg-red-900/50 hover:bg-red-200 dark:hover:bg-red-900 font-bold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Login & Credits Status Strip */}
        <CreditsBanner
          user={user}
          credits={credits}
          pricePerCheckKes={pricePerCheck}
          minChecks={minChecks}
          minAmountKes={minAmountKes}
          firstPurchaseBonusMinKes={authConfig?.pricing?.firstPurchaseBonusMinKes}
          onOpenAuth={() => {
            if (user?.isGuest) savePendingGuestToken();
            setIsAuthModalOpen(true);
          }}
          onOpenPaystack={() => {
            setPaystackBulkTierId(null);
            setIsPaystackModalOpen(true);
          }}
        />

        {/* Tab Navigation (Top on Desktop, Fixed Thumb Bar on Mobile) */}
        <TabNavigation
          activeTab={activeTab}
          onChangeTab={(tab) => navigateToTab(tab)}
          bulkCount={bulkCount}
          pocketCount={pocket.length}
          isAdmin={isAdmin}
          showVatExemption={showVatExemption}
          vatExemptionTestMode={isAdmin && !vatExemptionLive}
          showImportCertificate={showImportCertificate}
          importCertificateTestMode={isAdmin && !importCertificateLive}
          showTaxStation={showTaxStation}
          taxStationTestMode={isAdmin && !taxStationLive}
        />

        {/* Main Workspace Area (Elevated cleanly above the fold for immediate H1 + tool visibility) */}
        <main className="space-y-5 transition-all duration-150">
          <Suspense
            fallback={
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center text-xs font-semibold text-slate-500">
                Loading section...
              </div>
            }
          >
            {activeTab === 'id-lookup' && (
              <IdToPinChecker
                apiSettings={apiSettings}
                onLogActivity={handleLogActivity}
                onSelectPinForVerify={handleSelectPinForVerify}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'pin-verify' && (
              <PinVerifier
                initialPin={targetPinForVerify}
                apiSettings={apiSettings}
                onLogActivity={handleLogActivity}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
                onSwitchToIdLookup={() => navigateToTab('id-lookup')}
              />
            )}

            {activeTab === 'obligations' && (
              <ObligationsChecker
                initialPin={targetPinForObligations}
                apiSettings={apiSettings}
                onLogActivity={handleLogActivity}
                onCreditsUpdated={handleCreditsUpdated}
                onSaveToPocket={handleSaveToPocket}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'vat-exemption' && showVatExemption && (
              <VatExemptionChecker
                apiSettings={apiSettings}
                isAdmin={isAdmin}
                vatExemptionLive={vatExemptionLive}
                onVatExemptionLiveChange={handleVatExemptionLiveChange}
                onLogActivity={handleLogActivity}
                onSelectPinForVerify={handleSelectPinForVerify}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'import-cert' && showImportCertificate && (
              <ImportCertificateChecker
                apiSettings={apiSettings}
                isAdmin={isAdmin}
                importCertificateLive={importCertificateLive}
                onImportCertificateLiveChange={handleImportCertificateLiveChange}
                onLogActivity={handleLogActivity}
                onSelectPinForVerify={handleSelectPinForVerify}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'tax-station' && showTaxStation && (
              <TaxStationChecker
                apiSettings={apiSettings}
                isAdmin={isAdmin}
                taxStationLive={taxStationLive}
                onTaxStationLiveChange={handleTaxStationLiveChange}
                onLogActivity={handleLogActivity}
                onSelectPinForVerify={handleSelectPinForVerify}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'bulk' && (
              <BulkProcessor
                apiSettings={apiSettings}
                credits={credits}
                bulkTiers={bulkTiers}
                onLogActivity={handleLogActivity}
                onUpdateBulkCount={setBulkCount}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
              />
            )}

            {activeTab === 'pocket' && (
              <PinPocket
                pocket={pocket}
                maxPins={MAX_POCKET_PINS}
                apiSettings={apiSettings}
                isAuthenticated={Boolean(user)}
                onPocketChange={handlePocketChange}
                onCreditsUpdated={handleCreditsUpdated}
                onCheckObligations={handleSelectPinForObligations}
                onVerifyPin={handleSelectPinForVerify}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOrderServices={handleOpenServicesWithContext}
              />
            )}

            {activeTab === 'services' && (
              <KraServicesShowcase
                initialOrderContext={serviceOrderContext}
                savedPins={pocket}
              />
            )}

            {activeTab === 'sitemap' && (
              <SitemapPage
                onNavigateTab={(tab) => navigateToTab(tab)}
                showVatExemption={showVatExemption}
                showImportCertificate={showImportCertificate}
                showTaxStation={showTaxStation}
              />
            )}

            {activeTab === 'history' && (
              <ActivityHistory
                logs={logs}
                userEmail={user?.email}
                isAdmin={isAdmin}
                onClearLogs={handleClearLogs}
                onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
                onNotify={showToast}
                highlightedLogId={highlightedLogId}
                highlightedPin={highlightedPin}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsSection
                darkMode={darkMode}
                themePreference={themePreference}
                onChangeThemePreference={setThemePreference}
                desktopAlertsEnabled={desktopAlertsEnabled}
                onToggleDesktopAlerts={handleToggleDesktopAlerts}
                user={user}
                credits={credits}
                isAdmin={isAdmin}
                apiMode={apiSettings.mode}
                onOpenAuth={() => {
                  if (user?.isGuest) savePendingGuestToken();
                  setIsAuthModalOpen(true);
                }}
                onLogout={handleLogout}
                onOpenPaystack={() => {
                  setPaystackBulkTierId(null);
                  setIsPaystackModalOpen(true);
                }}
                onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
                onOpenDeveloperSettings={(tab = 'developer-api') => {
                  setSettingsInitialTab(isAdmin ? tab : 'developer-api');
                  setIsSettingsOpen(true);
                }}
                onNavigateTab={(tab) => navigateToTab(tab)}
                onOpenClone={() => setIsCloneModalOpen(true)}
                onNotify={showToast}
              />
            )}

            {activeTab === 'admin' && isAdmin && (
              <AdminDashboard
                onOpenSettings={() => {
                  setSettingsInitialTab('setup');
                  setIsSettingsOpen(true);
                }}
                onOpenClone={() => setIsCloneModalOpen(true)}
                licensePriceKes={licensePrice}
                refreshTrigger={adminRefreshCounter}
                onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
                apiSettings={apiSettings}
                vatExemptionLive={vatExemptionLive}
                onVatExemptionLiveChange={handleVatExemptionLiveChange}
                importCertificateLive={importCertificateLive}
                onImportCertificateLiveChange={handleImportCertificateLiveChange}
                taxStationLive={taxStationLive}
                onTaxStationLiveChange={handleTaxStationLiveChange}
                onLogActivity={handleLogActivity}
                onSelectPinForVerify={handleSelectPinForVerify}
                onSelectPinForObligations={handleSelectPinForObligations}
                onSaveToPocket={handleSaveToPocket}
                onCreditsUpdated={handleCreditsUpdated}
                onRequireAuth={handleRequireAuth}
                onRequirePayment={handleRequirePayment}
                onNotify={showToast}
                onOpenServices={handleOpenServicesWithContext}
              />
            )}

            {/* Featured KRA Services Strip on primary checker tabs */}
            {activeTab !== 'services' &&
              activeTab !== 'sitemap' &&
              activeTab !== 'admin' &&
              activeTab !== 'settings' && (
                <KraServicesShowcase
                  compact
                  onViewAll={() => {
                    navigateToTab('services');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}
          </Suspense>
        </main>

        {/* Persistent Clickable Privacy Notice Bar (Visible on Every Tab without pushing H1 below the fold) */}
        <div className="mt-5 px-3.5 py-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 min-w-0">
            <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="leading-snug">
              <strong>Kenya Data Protection Notice:</strong> Your details are encrypted, never sold, and handled under ODPC &amp; Data Protection Act, 2019 guidelines.
            </span>
          </div>
          <button
            type="button"
            id="global-privacy-notice-btn"
            onClick={() => setIsPrivacyModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] transition-colors cursor-pointer shrink-0"
          >
            <span>Read Privacy Notice</span>
          </button>
        </div>

        {/* Footer */}
        <SeoFooter
          onOpenClone={() => setIsCloneModalOpen(true)}
          onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
          onOpenApiKeys={() => {
            setSettingsInitialTab('developer-api');
            setIsSettingsOpen(true);
          }}
          onNavigateTab={(tab) => {
            navigateToTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          siteLicensePriceKes={licensePrice}
          apiKeyAnnualPriceKes={apiKeyAnnualPriceKes}
        />

        <Suspense fallback={null}>
          {/* Login Modal */}
          {isAuthModalOpen && (
            <LoginModal
              isOpen={isAuthModalOpen}
              onClose={() => setIsAuthModalOpen(false)}
              onSwitchToPaystack={() => {
                setPaystackBulkTierId(null);
                setIsPaystackModalOpen(true);
              }}
              config={authConfig}
              authError={authError}
              onClearError={() => setAuthError(null)}
              onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
              user={user}
              credits={credits}
            />
          )}

          {/* Paystack Checkout Modal (Same-Page Redirect, Single + Bulk Pricing Packs) */}
          {isPaystackModalOpen && (
            <PaystackModal
              isOpen={isPaystackModalOpen}
              onClose={() => {
                setIsPaystackModalOpen(false);
                setPaystackBulkTierId(null);
                setPaystackSingleChecks(null);
              }}
              user={user}
              credits={credits}
              config={authConfig}
              initialBulkTierId={paystackBulkTierId}
              initialSingleChecks={paystackSingleChecks}
              onCreditsUpdated={handleCreditsUpdated}
              onSessionCreated={handleSessionCreated}
              onOpenAuth={() => {
                if (user?.isGuest) savePendingGuestToken();
                setIsPaystackModalOpen(false);
                setIsAuthModalOpen(true);
              }}
            />
          )}

          {/* Commercial Clone License Modal */}
          {isCloneModalOpen && (
            <CloneLicenseModal
              isOpen={isCloneModalOpen}
              onClose={() => setIsCloneModalOpen(false)}
              user={user}
              config={authConfig}
              initialLicense={returnedLicense}
            />
          )}

          {/* Kenya Data Protection Act, 2019 Notice Modal */}
          {isPrivacyModalOpen && (
            <KenyaDataNoticeModal
              isOpen={isPrivacyModalOpen}
              onClose={() => setIsPrivacyModalOpen(false)}
              adminEmail={user?.isAdmin ? user.email : 'martin.mbuco@gmail.com'}
            />
          )}

          {/* Settings & Developer API Modal */}
          {isSettingsOpen && (
            <ApiDocsAndSettingsModal
              isOpen={isSettingsOpen}
              onClose={() => setIsSettingsOpen(false)}
              apiSettings={apiSettings}
              authConfig={authConfig}
              onUpdateSettings={setApiSettings}
              user={user}
              isAdmin={isAdmin}
              returnedApiKey={returnedApiKey}
              initialTab={settingsInitialTab}
              onOpenAuth={() => {
                if (user?.isGuest) savePendingGuestToken();
                setIsAuthModalOpen(true);
              }}
              onOpenPrivacyNotice={() => setIsPrivacyModalOpen(true)}
              onNotify={showToast}
            />
          )}
        </Suspense>

        <OfflineIndicator />
        <SmartToastStack toasts={toasts} onDismiss={dismissToast} />
        <PostCopyServicesPopup onOpenAllServices={handleOpenServicesWithContext} />
      </div>
    </div>
  );
}
