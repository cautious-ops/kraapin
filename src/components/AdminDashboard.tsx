import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Users,
  ShoppingBag,
  CreditCard,
  Settings,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  PackageCheck,
  Globe,
  Activity,
  Download,
  Search,
  Trash2,
  Scale,
  Clock,
  Database,
  Ban,
  UserCheck,
  Gift,
  AlertTriangle,
  Plus,
  FileSpreadsheet,
  FileText,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AdminOverviewResponse,
  AdminUserSummary,
  ApiSettings,
  CreditsSummary,
  DatabaseTestResult,
  SavedPinRecord,
} from '../types';
import {
  fetchAdminOverview,
  testAdminDatabaseSave,
  deleteAdminSystemEvent,
  deleteAdminUserLog,
  clearAdminLogsApi,
  revokeAdminApiKey,
  deleteAdminServiceOrder,
  adminSetUserBlocked,
  adminRevokeUserFreeChecks,
  adminAwardUserFreeChecks,
} from '../services/authAndBilling';
import {
  exportAdminVisitorsToCsv,
  exportAdminVisitorsToExcel,
  exportAdminVisitorsToPdf,
  exportAdminUserLogsToCsv,
  exportAdminUserLogsToExcel,
  exportAdminUserLogsToPdf,
  exportAdminServiceOrdersToCsv,
  exportAdminServiceOrdersToExcel,
  exportAdminServiceOrdersToPdf,
  exportAdminSystemEventsToCsv,
  exportAdminSystemEventsToExcel,
  exportAdminSystemEventsToPdf,
  exportAdminOrdersToCsv,
  exportAdminOrdersToExcel,
  exportAdminOrdersToPdf,
  exportAdminUsersToCsv,
  exportAdminUsersToExcel,
  exportAdminUsersToPdf,
  formatAuditDateTime,
  preloadPdfBrandLogo,
} from '../utils/exportUtils';
import { AdminExportConfig, AdminExportModal } from './AdminExportModal';
import { AdminFinancialReports } from './AdminFinancialReports';
import {
  AuditFilterBar,
  AuditPaginationBar,
  SortableHeaderButton,
  SortDirection,
  matchesAuditDateRange,
  paginateSlice,
  parseAuditTimestamp,
} from './AuditControls';
import { VatExemptionChecker } from './VatExemptionChecker';
import { ImportCertificateChecker } from './ImportCertificateChecker';
import { TaxStationChecker } from './TaxStationChecker';
import { SmartToastItem } from './SmartToast';
import type { VerifiedOrderContext } from '../types';

interface AdminDashboardProps {
  onOpenSettings: () => void;
  onOpenClone: () => void;
  licensePriceKes: number;
  refreshTrigger?: number;
  onOpenPrivacyNotice?: () => void;
  apiSettings?: ApiSettings;
  vatExemptionLive?: boolean;
  onVatExemptionLiveChange?: (live: boolean) => void;
  importCertificateLive?: boolean;
  onImportCertificateLiveChange?: (live: boolean) => void;
  taxStationLive?: boolean;
  onTaxStationLiveChange?: (live: boolean) => void;
  onLogActivity?: (entry: {
    mode: 'vat-exemption' | 'import-certificate' | 'tax-station';
    input: string;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
    pin?: string;
    taxpayerName?: string;
    status?: string;
  }) => void;
  onSelectPinForVerify?: (pin: string) => void;
  onSelectPinForObligations?: (pin: string) => void;
  onSaveToPocket?: (entry: Omit<SavedPinRecord, 'savedAt'>) => Promise<void> | void;
  onCreditsUpdated?: (credits: CreditsSummary) => void;
  onRequireAuth?: () => void;
  onRequirePayment?: (credits?: CreditsSummary) => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
  onOpenServices?: (context: VerifiedOrderContext) => void;
}

type AdminSubTab =
  | 'customers'
  | 'userLogs'
  | 'serviceOrders'
  | 'activity'
  | 'vatTest'
  | 'importTest'
  | 'stationTest'
  | 'apiKeys'
  | 'financials'
  | 'orders'
  | 'users'
  | 'licenses'
  | 'setup';
type CustomerFilter = 'all' | 'registered' | 'guest_paid' | 'anonymous';
type UserAccountFilter = 'all' | 'active' | 'blocked' | 'revoked' | 'duplicates';
type EventCategoryFilter = 'all' | 'checks' | 'orders' | 'auth' | 'payments' | 'visits';
type ServiceOrderSourceFilter = 'all' | 'post_verify' | 'invalid_pin_prompt' | 'services_portal';

type ConfirmDeleteTarget =
  | { kind: 'event'; id: string }
  | { kind: 'userLog'; sub: string; id: string }
  | { kind: 'serviceOrder'; id: string; label: string }
  | { kind: 'apiKey'; id: string; label: string }
  | { kind: 'clear'; scope: 'events' | 'userLogs' | 'visitors' | 'serviceOrders' | 'all' }
  | null;

const ADMIN_OVERVIEW_CACHE_KEY = 'kra_admin_overview_cache';

function readCachedAdminOverview(): AdminOverviewResponse | null {
  try {
    const raw = sessionStorage.getItem(ADMIN_OVERVIEW_CACHE_KEY);
    return raw ? (JSON.parse(raw) as AdminOverviewResponse) : null;
  } catch {
    return null;
  }
}

function writeCachedAdminOverview(res: AdminOverviewResponse): void {
  try {
    sessionStorage.setItem(ADMIN_OVERVIEW_CACHE_KEY, JSON.stringify(res));
  } catch {
    // Ignore storage quota issues
  }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onOpenSettings,
  onOpenClone,
  licensePriceKes,
  refreshTrigger = 0,
  onOpenPrivacyNotice,
  apiSettings = {
    mode: 'live',
    idConsumerKey: '',
    idConsumerSecret: '',
    pinConsumerKey: '',
    pinConsumerSecret: '',
  },
  vatExemptionLive,
  onVatExemptionLiveChange,
  importCertificateLive,
  onImportCertificateLiveChange,
  taxStationLive,
  onTaxStationLiveChange,
  onLogActivity,
  onSelectPinForVerify,
  onSelectPinForObligations,
  onSaveToPocket,
  onCreditsUpdated,
  onRequireAuth,
  onRequirePayment,
  onNotify,
  onOpenServices,
}) => {
  const [initialCache] = useState<AdminOverviewResponse | null>(() => readCachedAdminOverview());
  const [data, setData] = useState<AdminOverviewResponse | null>(initialCache);
  const [loading, setLoading] = useState<boolean>(() => !initialCache);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<AdminSubTab>('activity');
  const [eventFilter, setEventFilter] = useState<EventCategoryFilter>('all');
  const [eventSearch, setEventSearch] = useState<string>('');
  const [eventFromDate, setEventFromDate] = useState<string>('');
  const [eventToDate, setEventToDate] = useState<string>('');
  const [eventSortField, setEventSortField] = useState<'date' | 'action' | 'status'>('date');
  const [eventSortDir, setEventSortDir] = useState<SortDirection>('desc');
  const [eventPage, setEventPage] = useState<number>(1);
  const [eventPageSize, setEventPageSize] = useState<number>(25);

  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all');
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [customerFromDate, setCustomerFromDate] = useState<string>('');
  const [customerToDate, setCustomerToDate] = useState<string>('');
  const [customerSortField, setCustomerSortField] = useState<'lastSeen' | 'visits' | 'checks'>('lastSeen');
  const [customerSortDir, setCustomerSortDir] = useState<SortDirection>('desc');
  const [customerPage, setCustomerPage] = useState<number>(1);
  const [customerPageSize, setCustomerPageSize] = useState<number>(25);

  const [selectedUserSubForLogs, setSelectedUserSubForLogs] = useState<string>('all');
  const [userLogStatusFilter, setUserLogStatusFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [userLogSearch, setUserLogSearch] = useState<string>('');
  const [userLogFromDate, setUserLogFromDate] = useState<string>('');
  const [userLogToDate, setUserLogToDate] = useState<string>('');
  const [userLogSortField, setUserLogSortField] = useState<'date' | 'mode' | 'status'>('date');
  const [userLogSortDir, setUserLogSortDir] = useState<SortDirection>('desc');
  const [userLogPage, setUserLogPage] = useState<number>(1);
  const [userLogPageSize, setUserLogPageSize] = useState<number>(25);

  const [serviceOrderSearch, setServiceOrderSearch] = useState<string>('');
  const [serviceOrderSourceFilter, setServiceOrderSourceFilter] =
    useState<ServiceOrderSourceFilter>('all');
  const [serviceOrderFromDate, setServiceOrderFromDate] = useState<string>('');
  const [serviceOrderToDate, setServiceOrderToDate] = useState<string>('');
  const [serviceOrderSortField, setServiceOrderSortField] = useState<'date' | 'total'>('date');
  const [serviceOrderSortDir, setServiceOrderSortDir] = useState<SortDirection>('desc');
  const [serviceOrderPage, setServiceOrderPage] = useState<number>(1);
  const [serviceOrderPageSize, setServiceOrderPageSize] = useState<number>(25);

  const [orderSearch, setOrderSearch] = useState<string>('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'success' | 'pending' | 'failed'>('all');
  const [orderFromDate, setOrderFromDate] = useState<string>('');
  const [orderToDate, setOrderToDate] = useState<string>('');
  const [orderSortField, setOrderSortField] = useState<'date' | 'amount' | 'status'>('date');
  const [orderSortDir, setOrderSortDir] = useState<SortDirection>('desc');
  const [orderPage, setOrderPage] = useState<number>(1);
  const [orderPageSize, setOrderPageSize] = useState<number>(25);

  const [confirmTarget, setConfirmTarget] = useState<ConfirmDeleteTarget>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [testingDb, setTestingDb] = useState<boolean>(false);
  const [dbTestResult, setDbTestResult] = useState<DatabaseTestResult | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState<string>('');
  const [userStatusFilter, setUserStatusFilter] = useState<UserAccountFilter>('all');
  const [userFromDate, setUserFromDate] = useState<string>('');
  const [userToDate, setUserToDate] = useState<string>('');
  const [userSortField, setUserSortField] = useState<'updatedAt' | 'createdAt' | 'used' | 'balance'>('updatedAt');
  const [userSortDir, setUserSortDir] = useState<SortDirection>('desc');
  const [userPage, setUserPage] = useState<number>(1);
  const [userPageSize, setUserPageSize] = useState<number>(25);
  const [awardCustomCounts, setAwardCustomCounts] = useState<Record<string, string>>({});
  const [moderationBusySub, setModerationBusySub] = useState<string | null>(null);
  const [blockModalUser, setBlockModalUser] = useState<AdminUserSummary | null>(null);
  const [blockReasonChoice, setBlockReasonChoice] = useState<string>(
    'Duplicate email / multiple accounts created to abuse free checks'
  );
  const [blockCustomReason, setBlockCustomReason] = useState<string>('');
  const [exportModalConfig, setExportModalConfig] = useState<AdminExportConfig<any> | null>(null);

  useEffect(() => {
    preloadPdfBrandLogo();
  }, []);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
      writeCachedAdminOverview(res);
    } catch (err: any) {
      if (!silent) setError(err.message || 'Failed to load administrator data.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const handleRunDbTest = useCallback(async () => {
    setTestingDb(true);
    setActionBanner(null);
    try {
      const res = await testAdminDatabaseSave();
      setDbTestResult(res);
      setActionBanner({
        type: res.ok ? 'success' : 'error',
        text: res.ok
          ? `${res.details} (${res.latencyMs}ms)`
          : `${res.details}${res.error ? ` — ${res.error}` : ''}`,
      });
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Database save test failed.',
      });
    } finally {
      setTestingDb(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    void loadOverview(Boolean(initialCache));
  }, [loadOverview, initialCache]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void loadOverview(true);
    }
  }, [refreshTrigger, loadOverview]);

  const executeConfirmedAction = async () => {
    if (!confirmTarget) return;
    setBusyAction(true);
    setActionBanner(null);
    try {
      if (confirmTarget.kind === 'event') {
        await deleteAdminSystemEvent(confirmTarget.id);
        setActionBanner({ type: 'success', text: 'System event permanently deleted by Admin.' });
      } else if (confirmTarget.kind === 'userLog') {
        await deleteAdminUserLog(confirmTarget.sub, confirmTarget.id);
        setActionBanner({ type: 'success', text: 'User check log permanently deleted by Admin.' });
      } else if (confirmTarget.kind === 'serviceOrder') {
        await deleteAdminServiceOrder(confirmTarget.id);
        setActionBanner({
          type: 'success',
          text: `Service order "${confirmTarget.label}" permanently deleted by Admin.`,
        });
      } else if (confirmTarget.kind === 'apiKey') {
        await revokeAdminApiKey(confirmTarget.id);
        setActionBanner({ type: 'success', text: `Revoked Developer API Key "${confirmTarget.label}".` });
      } else if (confirmTarget.kind === 'clear') {
        await clearAdminLogsApi(confirmTarget.scope);
        const scopeLabel =
          confirmTarget.scope === 'all'
            ? 'all permanent logs and visitor records'
            : confirmTarget.scope === 'events'
            ? 'all live system activity events'
            : confirmTarget.scope === 'userLogs'
            ? 'all user check logs'
            : confirmTarget.scope === 'serviceOrders'
            ? 'all WhatsApp KRA service orders'
            : 'all visitor records';
        setActionBanner({ type: 'success', text: `Admin deleted ${scopeLabel}.` });
      }
      setConfirmTarget(null);
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({ type: 'error', text: err.message || 'Admin delete operation failed.' });
    } finally {
      setBusyAction(false);
    }
  };

  const stats = data?.overview.stats;
  const setup = data?.setupStatus;

  const filteredVisitors = useMemo(() => {
    const list = data?.overview.visitors ?? [];
    const query = customerSearch.trim().toLowerCase();
    const filtered = list.filter((v) => {
      if (customerFilter !== 'all' && v.accountType !== customerFilter) {
        return false;
      }
      if (customerFromDate || customerToDate) {
        const tsMs = parseAuditTimestamp(v.lastSeenAt, v.firstSeenAt);
        if (!matchesAuditDateRange(tsMs, customerFromDate, customerToDate)) return false;
      }
      if (!query) return true;
      return (
        (v.name || '').toLowerCase().includes(query) ||
        (v.email || '').toLowerCase().includes(query) ||
        (v.ip || '').toLowerCase().includes(query) ||
        (v.visitorId || '').toLowerCase().includes(query) ||
        (v.lastAction || '').toLowerCase().includes(query) ||
        (v.userAgent || '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (customerSortField === 'lastSeen') {
        cmp =
          parseAuditTimestamp(a.lastSeenAt, a.firstSeenAt) -
          parseAuditTimestamp(b.lastSeenAt, b.firstSeenAt);
      } else if (customerSortField === 'visits') {
        cmp = (a.visitCount || 0) - (b.visitCount || 0);
      } else if (customerSortField === 'checks') {
        cmp = (a.checksCompleted || 0) - (b.checksCompleted || 0);
      }
      return customerSortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    data?.overview.visitors,
    customerFilter,
    customerSearch,
    customerFromDate,
    customerToDate,
    customerSortField,
    customerSortDir,
  ]);

  const paginatedVisitors = useMemo(
    () => paginateSlice(filteredVisitors, customerPage, customerPageSize),
    [filteredVisitors, customerPage, customerPageSize]
  );

  useEffect(() => {
    setCustomerPage(1);
  }, [customerFilter, customerSearch, customerFromDate, customerToDate, customerSortField, customerSortDir]);

  const allUserLogs = useMemo(() => data?.overview.userActivityLogs ?? [], [data?.overview.userActivityLogs]);

  const userLogCountsBySub = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const log of allUserLogs) {
      counts[log.userSub] = (counts[log.userSub] || 0) + 1;
    }
    return counts;
  }, [allUserLogs]);

  const filteredUserLogs = useMemo(() => {
    const query = userLogSearch.trim().toLowerCase();
    const filtered = allUserLogs.filter((l) => {
      if (selectedUserSubForLogs !== 'all' && l.userSub !== selectedUserSubForLogs) {
        return false;
      }
      if (userLogStatusFilter === 'success' && !l.success) return false;
      if (userLogStatusFilter === 'failed' && l.success) return false;
      if (userLogFromDate || userLogToDate) {
        const tsMs = parseAuditTimestamp(l.createdAt, l.timestamp);
        if (!matchesAuditDateRange(tsMs, userLogFromDate, userLogToDate)) return false;
      }
      if (!query) return true;
      return (
        (l.userEmail || '').toLowerCase().includes(query) ||
        (l.userName || '').toLowerCase().includes(query) ||
        (l.input || '').toLowerCase().includes(query) ||
        (l.pin || '').toLowerCase().includes(query) ||
        (l.taxpayerName || '').toLowerCase().includes(query) ||
        (l.resultDetail || '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (userLogSortField === 'date') {
        cmp =
          parseAuditTimestamp(a.createdAt, a.timestamp) -
          parseAuditTimestamp(b.createdAt, b.timestamp);
      } else if (userLogSortField === 'mode') {
        cmp = (a.mode || '').localeCompare(b.mode || '');
      } else if (userLogSortField === 'status') {
        cmp = Number(a.success) - Number(b.success);
      }
      return userLogSortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    allUserLogs,
    selectedUserSubForLogs,
    userLogStatusFilter,
    userLogSearch,
    userLogFromDate,
    userLogToDate,
    userLogSortField,
    userLogSortDir,
  ]);

  const paginatedUserLogs = useMemo(
    () => paginateSlice(filteredUserLogs, userLogPage, userLogPageSize),
    [filteredUserLogs, userLogPage, userLogPageSize]
  );

  useEffect(() => {
    setUserLogPage(1);
  }, [
    selectedUserSubForLogs,
    userLogStatusFilter,
    userLogSearch,
    userLogFromDate,
    userLogToDate,
    userLogSortField,
    userLogSortDir,
  ]);

  const allServiceOrders = useMemo(
    () => data?.overview.serviceOrders ?? [],
    [data?.overview.serviceOrders]
  );

  const filteredServiceOrders = useMemo(() => {
    const query = serviceOrderSearch.trim().toLowerCase();
    const filtered = allServiceOrders.filter((o) => {
      if (serviceOrderSourceFilter !== 'all' && o.source !== serviceOrderSourceFilter) {
        return false;
      }
      if (serviceOrderFromDate || serviceOrderToDate) {
        const tsMs = parseAuditTimestamp(o.createdAt);
        if (!matchesAuditDateRange(tsMs, serviceOrderFromDate, serviceOrderToDate)) return false;
      }
      if (!query) return true;
      const serviceNames = (o.services || [])
        .map((s) => `${s.shortLabel || ''} ${s.title || ''}`)
        .join(' ')
        .toLowerCase();
      return (
        (o.customerName || '').toLowerCase().includes(query) ||
        (o.customerEmail || '').toLowerCase().includes(query) ||
        (o.customerPhone || '').toLowerCase().includes(query) ||
        (o.orderChannel || '').toLowerCase().includes(query) ||
        (o.pin || '').toLowerCase().includes(query) ||
        (o.idNumber || '').toLowerCase().includes(query) ||
        (o.taxpayerName || '').toLowerCase().includes(query) ||
        (o.note || '').toLowerCase().includes(query) ||
        serviceNames.includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (serviceOrderSortField === 'date') {
        cmp = parseAuditTimestamp(a.createdAt) - parseAuditTimestamp(b.createdAt);
      } else if (serviceOrderSortField === 'total') {
        cmp = (a.totalKes || 0) - (b.totalKes || 0);
      }
      return serviceOrderSortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    allServiceOrders,
    serviceOrderSourceFilter,
    serviceOrderSearch,
    serviceOrderFromDate,
    serviceOrderToDate,
    serviceOrderSortField,
    serviceOrderSortDir,
  ]);

  const paginatedServiceOrders = useMemo(
    () => paginateSlice(filteredServiceOrders, serviceOrderPage, serviceOrderPageSize),
    [filteredServiceOrders, serviceOrderPage, serviceOrderPageSize]
  );

  useEffect(() => {
    setServiceOrderPage(1);
  }, [
    serviceOrderSourceFilter,
    serviceOrderSearch,
    serviceOrderFromDate,
    serviceOrderToDate,
    serviceOrderSortField,
    serviceOrderSortDir,
  ]);

  const filteredSystemEvents = useMemo(() => {
    const events = data?.overview.systemEvents ?? [];
    const query = eventSearch.trim().toLowerCase();
    const filtered = events.filter((ev) => {
      if (eventFilter === 'checks') {
        if (
          ![
            'id',
            'pin',
            'obligations',
            'vat_exemption',
            'import_certificate',
            'tax_station',
            'bulk',
            'pocket',
            'api_check',
          ].includes(ev.action)
        ) {
          return false;
        }
      } else if (eventFilter === 'orders') {
        if (ev.action !== 'service_order') {
          return false;
        }
      } else if (eventFilter === 'auth') {
        if (!['login', 'logout', 'auth_prompt'].includes(ev.action)) {
          return false;
        }
      } else if (eventFilter === 'payments') {
        if (!['payment', 'api_key', 'payment_prompt'].includes(ev.action)) {
          return false;
        }
      } else if (eventFilter === 'visits') {
        if (ev.action !== 'visit') {
          return false;
        }
      }

      if (eventFromDate || eventToDate) {
        const tsMs = parseAuditTimestamp(ev.createdAt, ev.timestamp);
        if (!matchesAuditDateRange(tsMs, eventFromDate, eventToDate)) return false;
      }

      if (!query) return true;
      return (
        (ev.email || '').toLowerCase().includes(query) ||
        (ev.name || '').toLowerCase().includes(query) ||
        (ev.action || '').toLowerCase().includes(query) ||
        (ev.input || '').toLowerCase().includes(query) ||
        (ev.detail || '').toLowerCase().includes(query) ||
        (ev.ip || '').toLowerCase().includes(query) ||
        (ev.status || '').toLowerCase().includes(query) ||
        (ev.visitorId || '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (eventSortField === 'date') {
        cmp =
          parseAuditTimestamp(a.createdAt, a.timestamp) -
          parseAuditTimestamp(b.createdAt, b.timestamp);
      } else if (eventSortField === 'action') {
        cmp = (a.action || '').localeCompare(b.action || '');
      } else if (eventSortField === 'status') {
        cmp = (a.status || '').localeCompare(b.status || '');
      }
      return eventSortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    data?.overview.systemEvents,
    eventFilter,
    eventSearch,
    eventFromDate,
    eventToDate,
    eventSortField,
    eventSortDir,
  ]);

  const paginatedSystemEvents = useMemo(
    () => paginateSlice(filteredSystemEvents, eventPage, eventPageSize),
    [filteredSystemEvents, eventPage, eventPageSize]
  );

  useEffect(() => {
    setEventPage(1);
  }, [eventFilter, eventSearch, eventFromDate, eventToDate, eventSortField, eventSortDir]);

  const filteredOrders = useMemo(() => {
    const orders = data?.overview.orders ?? [];
    const query = orderSearch.trim().toLowerCase();
    const filtered = orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) {
        return false;
      }
      if (orderFromDate || orderToDate) {
        const tsMs = parseAuditTimestamp(o.createdAt, o.verifiedAt);
        if (!matchesAuditDateRange(tsMs, orderFromDate, orderToDate)) return false;
      }
      if (!query) return true;
      return (
        (o.reference || '').toLowerCase().includes(query) ||
        (o.email || '').toLowerCase().includes(query) ||
        (o.purchaseType || '').toLowerCase().includes(query) ||
        (o.channel || '').toLowerCase().includes(query) ||
        (o.targetDomain || '').toLowerCase().includes(query) ||
        (o.apiKeyLabel || '').toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (orderSortField === 'date') {
        cmp =
          parseAuditTimestamp(a.createdAt, a.verifiedAt) -
          parseAuditTimestamp(b.createdAt, b.verifiedAt);
      } else if (orderSortField === 'amount') {
        cmp = (a.amountKes || 0) - (b.amountKes || 0);
      } else if (orderSortField === 'status') {
        cmp = (a.status || '').localeCompare(b.status || '');
      }
      return orderSortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    data?.overview.orders,
    orderStatusFilter,
    orderSearch,
    orderFromDate,
    orderToDate,
    orderSortField,
    orderSortDir,
  ]);

  const paginatedOrders = useMemo(
    () => paginateSlice(filteredOrders, orderPage, orderPageSize),
    [filteredOrders, orderPage, orderPageSize]
  );

  useEffect(() => {
    setOrderPage(1);
  }, [orderStatusFilter, orderSearch, orderFromDate, orderToDate, orderSortField, orderSortDir]);

  const allUsers = useMemo(() => data?.overview.users ?? [], [data?.overview.users]);

  const userModerationCounts = useMemo(() => {
    let blocked = 0;
    let revoked = 0;
    let duplicates = 0;
    let active = 0;
    for (const u of allUsers) {
      if (u.blocked) blocked++;
      else active++;
      if (u.freeChecksRevoked) revoked++;
      if (u.duplicateSuspected || (u.sharedIpEmails && u.sharedIpEmails.length > 0)) duplicates++;
    }
    return {
      all: allUsers.length,
      active,
      blocked,
      revoked,
      duplicates,
    };
  }, [allUsers]);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    const filtered = allUsers.filter((u) => {
      if (userStatusFilter === 'active' && u.blocked) return false;
      if (userStatusFilter === 'blocked' && !u.blocked) return false;
      if (userStatusFilter === 'revoked' && !u.freeChecksRevoked) return false;
      if (
        userStatusFilter === 'duplicates' &&
        !u.duplicateSuspected &&
        !(u.sharedIpEmails && u.sharedIpEmails.length > 0)
      ) {
        return false;
      }
      if (userFromDate || userToDate) {
        const tsMs = parseAuditTimestamp(u.updatedAt, u.createdAt);
        if (!matchesAuditDateRange(tsMs, userFromDate, userToDate)) return false;
      }
      if (!query) return true;
      return (
        (u.name || '').toLowerCase().includes(query) ||
        (u.email || '').toLowerCase().includes(query) ||
        (u.sub || '').toLowerCase().includes(query) ||
        (u.lastIp || '').toLowerCase().includes(query) ||
        (u.sharedIpEmails || []).some((e) => e.toLowerCase().includes(query))
      );
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (userSortField === 'updatedAt') {
        cmp =
          parseAuditTimestamp(a.updatedAt, a.createdAt) -
          parseAuditTimestamp(b.updatedAt, b.createdAt);
      } else if (userSortField === 'createdAt') {
        cmp = parseAuditTimestamp(a.createdAt) - parseAuditTimestamp(b.createdAt);
      } else if (userSortField === 'used') {
        cmp = (a.totalChecksUsed || 0) - (b.totalChecksUsed || 0);
      } else if (userSortField === 'balance') {
        cmp =
          (a.freeChecksRemaining + a.paidChecksRemaining) -
          (b.freeChecksRemaining + b.paidChecksRemaining);
      }
      return userSortDir === 'desc' ? -cmp : cmp;
    });
  }, [allUsers, userSearch, userStatusFilter, userFromDate, userToDate, userSortField, userSortDir]);

  const paginatedUsers = useMemo(
    () => paginateSlice(filteredUsers, userPage, userPageSize),
    [filteredUsers, userPage, userPageSize]
  );

  useEffect(() => {
    setUserPage(1);
  }, [userSearch, userStatusFilter, userFromDate, userToDate, userSortField, userSortDir]);

  const BLOCK_REASON_OPTIONS = [
    'Duplicate email / multiple accounts created to abuse free checks',
    'Abuse of 10 free checks / automated scraping or bot activity',
    'Suspicious or fraudulent payment activity',
    'Terms of service violation / unauthorized commercial resale',
    'Abusive or spam service requests',
    'Other (specify custom reason)',
  ];

  const openBlockModalForUser = (u: AdminUserSummary) => {
    const looksDuplicate = Boolean(
      u.duplicateSuspected || (u.sharedIpEmails && u.sharedIpEmails.length > 0)
    );
    setBlockReasonChoice(
      looksDuplicate
        ? BLOCK_REASON_OPTIONS[0]
        : BLOCK_REASON_OPTIONS[1]
    );
    setBlockCustomReason('');
    setBlockModalUser(u);
  };

  const handleConfirmBlockUser = async () => {
    if (!blockModalUser) return;
    const isOther = blockReasonChoice === 'Other (specify custom reason)';
    const finalReason = isOther ? blockCustomReason.trim() : blockReasonChoice;
    if (!finalReason) {
      setActionBanner({
        type: 'error',
        text: 'Please select or enter a reason before blocking this user.',
      });
      return;
    }

    const target = blockModalUser;
    setModerationBusySub(target.sub);
    setActionBanner(null);
    try {
      await adminSetUserBlocked(target.sub, true, finalReason);
      const message = `Blocked ${target.email} (${finalReason}). Access across all checking tools and billing is suspended.`;
      setActionBanner({ type: 'success', text: message });
      onNotify?.({
        type: 'warning',
        title: 'Account Blocked',
        message,
      });
      setBlockModalUser(null);
      setBlockCustomReason('');
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to block user account.',
      });
    } finally {
      setModerationBusySub(null);
    }
  };

  const handleToggleBlockUser = async (u: AdminUserSummary) => {
    if (!u.blocked) {
      openBlockModalForUser(u);
      return;
    }

    setModerationBusySub(u.sub);
    setActionBanner(null);
    try {
      await adminSetUserBlocked(u.sub, false, undefined);
      const message = `Unblocked ${u.email}. Account access restored.`;
      setActionBanner({ type: 'success', text: message });
      onNotify?.({
        type: 'success',
        title: 'Account Unblocked',
        message,
      });
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to unblock user account.',
      });
    } finally {
      setModerationBusySub(null);
    }
  };

  const handleRevokeFreeChecks = async (u: AdminUserSummary) => {
    setModerationBusySub(u.sub);
    setActionBanner(null);
    try {
      await adminRevokeUserFreeChecks(u.sub, {
        duplicateSuspected: true,
        reason: 'Free checks removed due to suspected duplicate account.',
      });
      const message = `Removed the 10 free checks for ${u.email} (flagged as suspected duplicate account).`;
      setActionBanner({ type: 'success', text: message });
      onNotify?.({
        type: 'warning',
        title: '10 Free Checks Removed',
        message,
      });
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to remove free checks.',
      });
    } finally {
      setModerationBusySub(null);
    }
  };

  const handleAwardFreeChecks = async (u: AdminUserSummary, rawCount: number) => {
    const count = Math.floor(Number(rawCount));
    if (!Number.isFinite(count) || count < 1 || count > 10000) {
      setActionBanner({
        type: 'error',
        text: 'Enter a valid number of checks to award (between 1 and 10,000).',
      });
      return;
    }
    setModerationBusySub(u.sub);
    setActionBanner(null);
    try {
      const res = await adminAwardUserFreeChecks(u.sub, count, 'add');
      setAwardCustomCounts((prev) => {
        const next = { ...prev };
        delete next[u.sub];
        return next;
      });
      const updatedRemaining = res.freeChecksRemaining ?? u.freeChecksRemaining + count;
      const message = `Awarded +${count} free check(s) to ${u.email}. Free balance is now ${updatedRemaining} (valid across all checking types).`;
      setActionBanner({ type: 'success', text: message });
      onNotify?.({
        type: 'success',
        title: 'Free Checks Awarded',
        message,
      });
      await loadOverview(true);
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err.message || 'Failed to award free checks.',
      });
    } finally {
      setModerationBusySub(null);
    }
  };

  const openLogsForUser = (userSub: string) => {
    setSelectedUserSubForLogs(userSub);
    setSubTab('userLogs');
  };

  const openOrdersExportModal = (initialPresetId = 'table') => {
    const allOrders = data?.overview.orders ?? [];
    setExportModalConfig({
      datasetLabel: 'Orders & Paystack Payments',
      defaultTitle: 'Paystack Payment Orders Audit Report',
      filenamePrefix: 'KRA_Payment_Orders',
      sheetName: 'Payment Orders',
      allRows: allOrders,
      tableFilteredRows: filteredOrders,
      currentPageRows: paginatedOrders.pageItems,
      initialPresetId,
      initialFormat: 'pdf',
      initialFromDate: orderFromDate,
      initialToDate: orderToDate,
      initialSearch: orderSearch,
      getRowTimestampMs: (o) => parseAuditTimestamp(o.createdAt, o.verifiedAt),
      getRowSearchText: (o) =>
        [o.reference, o.email, o.purchaseType, o.channel, o.targetDomain, o.apiKeyLabel, o.status]
          .filter(Boolean)
          .join(' '),
      getRowAmountKes: (o) => o.amountKes || 0,
      presets: [
        {
          id: 'table',
          label: 'Current Table View',
          description: `Uses the active table filters (${filteredOrders.length} order(s)).`,
          source: 'tableFiltered',
          suggestedTitle: 'Paystack Payment Orders Audit Report',
        },
        {
          id: 'paid_only',
          label: 'Completed / Paid Only',
          description: 'Exports only verified completed payments (status = SUCCESS).',
          source: 'all',
          predicate: (o) => o.status === 'success',
          suggestedTitle: 'Completed Paystack Payments Audit Report',
        },
        {
          id: 'pending_only',
          label: 'Pending Payments Only',
          description: 'Exports only awaiting/pending Paystack checkouts.',
          source: 'all',
          predicate: (o) => o.status === 'pending',
          suggestedTitle: 'Pending Paystack Payments Report',
        },
        {
          id: 'failed_only',
          label: 'Failed Payments Only',
          description: 'Exports only failed or abandoned payments.',
          source: 'all',
          predicate: (o) => o.status === 'failed',
          suggestedTitle: 'Failed Paystack Payments Report',
        },
        {
          id: 'check_packs',
          label: 'Paid Check Packs Only',
          description: 'Completed single & bulk check purchases only.',
          source: 'all',
          predicate: (o) =>
            o.status === 'success' &&
            (o.purchaseType === 'checks' || o.purchaseType === 'bulk_tier'),
          suggestedTitle: 'Paid Check Packs Revenue Report',
        },
        {
          id: 'keys_licenses',
          label: 'API Keys & Licenses Only',
          description: 'Paid Developer API Keys and Clone Licenses only.',
          source: 'all',
          predicate: (o) =>
            o.status === 'success' &&
            (o.purchaseType === 'api_key' || o.purchaseType === 'site_license'),
          suggestedTitle: 'Paid API Keys & Clone Licenses Report',
        },
        {
          id: 'current_page',
          label: 'Current Page Only',
          description: `Exports the ${paginatedOrders.pageItems.length} rows on this page.`,
          source: 'currentPage',
          suggestedTitle: 'Paystack Payment Orders (Page Selection)',
        },
        {
          id: 'all_records',
          label: 'All Payment Records',
          description: `All ${allOrders.length} recorded transactions.`,
          source: 'all',
          suggestedTitle: 'All Paystack Payment Transactions Report',
        },
      ],
      columns: [
        { key: 'reference', header: 'Reference', weight: 1.45, getValue: (o) => o.reference },
        { key: 'email', header: 'Customer Email', weight: 1.8, getValue: (o) => o.email },
        {
          key: 'type',
          header: 'Purchase Type',
          weight: 1.45,
          getValue: (o) =>
            o.purchaseType === 'site_license'
              ? `Clone License (${o.targetDomain || 'custom'})`
              : o.purchaseType === 'api_key'
              ? `API Key (${o.apiKeyLabel || '1 Yr'})`
              : `${o.checksCount} Check(s)`,
        },
        {
          key: 'checks',
          header: 'Checks Granted',
          weight: 0.85,
          defaultSelected: false,
          getValue: (o) => o.checksCount,
        },
        {
          key: 'amount',
          header: 'Amount (KES)',
          weight: 0.95,
          getValue: (o) => o.amountKes,
          getPdfValue: (o) => `KES ${o.amountKes.toLocaleString()}`,
        },
        { key: 'status', header: 'Status', weight: 0.85, getValue: (o) => o.status.toUpperCase() },
        { key: 'channel', header: 'Channel', weight: 0.85, getValue: (o) => o.channel || '-' },
        {
          key: 'createdAt',
          header: 'Date',
          weight: 1.35,
          getValue: (o) => formatAuditDateTime(o.createdAt),
        },
        {
          key: 'verifiedAt',
          header: 'Verified At',
          weight: 1.3,
          defaultSelected: false,
          getValue: (o) => formatAuditDateTime(o.verifiedAt),
        },
      ],
      buildSummaryMetrics: (rows) => {
        const paid = rows.filter((r) => r.status === 'success');
        const pending = rows.filter((r) => r.status === 'pending').length;
        const paidRev = paid.reduce((s, r) => s + (r.amountKes || 0), 0);
        const totalRev = rows.reduce((s, r) => s + (r.amountKes || 0), 0);
        const checksGranted = paid.reduce((s, r) => s + (r.checksCount || 0), 0);
        return [
          { label: 'Exported Orders', value: `${rows.length}`, accent: 'slate' },
          {
            label: 'Completed Revenue',
            value: `KES ${(paid.length ? paidRev : totalRev).toLocaleString()}`,
            accent: 'emerald',
          },
          { label: 'Paid / Pending', value: `${paid.length} paid / ${pending} pend`, accent: 'orange' },
          { label: 'Checks Granted', value: `${checksGranted.toLocaleString()}`, accent: 'sky' },
        ];
      },
    });
  };

  const openServiceOrdersExportModal = () => {
    setExportModalConfig({
      datasetLabel: 'KRA Service Orders',
      defaultTitle: 'KRA Service Orders Audit Report',
      filenamePrefix: 'KRA_Service_Orders',
      sheetName: 'Service Orders',
      allRows: allServiceOrders,
      tableFilteredRows: filteredServiceOrders,
      currentPageRows: paginatedServiceOrders.pageItems,
      initialPresetId: 'table',
      initialFormat: 'pdf',
      initialFromDate: serviceOrderFromDate,
      initialToDate: serviceOrderToDate,
      initialSearch: serviceOrderSearch,
      getRowTimestampMs: (o) => parseAuditTimestamp(o.createdAt),
      getRowSearchText: (o) =>
        [
          o.customerName,
          o.customerEmail,
          o.customerPhone,
          o.orderChannel,
          o.pin,
          o.idNumber,
          o.taxpayerName,
          o.note,
          ...(o.services || []).map((s) => `${s.shortLabel || ''} ${s.title || ''}`),
        ]
          .filter(Boolean)
          .join(' '),
      getRowAmountKes: (o) => o.totalKes || 0,
      presets: [
        {
          id: 'table',
          label: 'Current Table View',
          description: `Matches active filters (${filteredServiceOrders.length} orders).`,
          source: 'tableFiltered',
        },
        {
          id: 'online_only',
          label: 'Online Orders Only',
          description: 'Orders submitted directly inside the online portal.',
          source: 'all',
          predicate: (o) => o.orderChannel === 'online' || o.status === 'online_submitted',
          suggestedTitle: 'Online KRA Service Orders Report',
        },
        {
          id: 'whatsapp_only',
          label: 'WhatsApp Orders Only',
          description: 'Orders forwarded via WhatsApp.',
          source: 'all',
          predicate: (o) =>
            o.orderChannel === 'whatsapp' || (!o.orderChannel && o.status !== 'online_submitted'),
          suggestedTitle: 'WhatsApp KRA Service Orders Report',
        },
        {
          id: 'post_verify',
          label: 'After PIN Verify Only',
          source: 'all',
          predicate: (o) => o.source === 'post_verify',
          suggestedTitle: 'Post-Verification KRA Service Orders',
        },
        {
          id: 'invalid_pin',
          label: 'Invalid PIN Prompts Only',
          source: 'all',
          predicate: (o) => o.source === 'invalid_pin_prompt',
          suggestedTitle: 'New PIN Assistance Orders Report',
        },
        {
          id: 'portal',
          label: 'Services Portal Only',
          source: 'all',
          predicate: (o) => o.source === 'services_portal',
          suggestedTitle: 'Services Portal Orders Report',
        },
        { id: 'current_page', label: 'Current Page Only', source: 'currentPage' },
        { id: 'all_records', label: 'All Service Orders', source: 'all' },
      ],
      columns: [
        {
          key: 'time',
          header: 'Time',
          weight: 1.2,
          getValue: (o) => formatAuditDateTime(o.createdAt),
        },
        {
          key: 'customer',
          header: 'Customer',
          weight: 1.4,
          getValue: (o) =>
            `${o.customerName || 'Customer'}${o.customerEmail ? ` (${o.customerEmail})` : ''}`,
        },
        {
          key: 'phone',
          header: 'Phone',
          weight: 1.0,
          getValue: (o) => o.customerPhone || '-',
        },
        { key: 'pin', header: 'PIN / ID', weight: 1.05, getValue: (o) => o.pin || o.idNumber || '-' },
        {
          key: 'services',
          header: 'Ordered Services',
          weight: 2.0,
          getValue: (o) =>
            (o.services || []).map((s) => `${s.shortLabel || s.title} (${s.priceAmount})`).join(', ') ||
            'General KRA Assistance',
        },
        {
          key: 'total',
          header: 'Total (KES)',
          weight: 0.85,
          getValue: (o) => o.totalKes,
          getPdfValue: (o) => `KES ${o.totalKes.toLocaleString()}`,
        },
        {
          key: 'channel',
          header: 'Channel',
          weight: 0.8,
          getValue: (o) =>
            (o.orderChannel || (o.status === 'online_submitted' ? 'online' : 'whatsapp')).toUpperCase(),
        },
        { key: 'source', header: 'Source', weight: 0.85, getValue: (o) => o.source },
        { key: 'note', header: 'Note', weight: 1.25, getValue: (o) => o.note || '-' },
        { key: 'ip', header: 'IP Address', weight: 0.95, defaultSelected: false, getValue: (o) => o.ip || '-' },
      ],
      buildSummaryMetrics: (rows) => {
        const totalKes = rows.reduce((s, o) => s + (o.totalKes || 0), 0);
        return [
          { label: 'Exported Orders', value: `${rows.length}`, accent: 'slate' },
          { label: 'Total Service Value', value: `KES ${totalKes.toLocaleString()}`, accent: 'emerald' },
        ];
      },
    });
  };

  const openUserLogsExportModal = () => {
    setExportModalConfig({
      datasetLabel: 'User Check Findings',
      defaultTitle: 'Admin User Check Findings Audit Report',
      filenamePrefix: 'KRA_User_Check_Findings',
      sheetName: 'Check Findings',
      allRows: allUserLogs,
      tableFilteredRows: filteredUserLogs,
      currentPageRows: paginatedUserLogs.pageItems,
      initialPresetId: 'table',
      initialFormat: 'pdf',
      initialFromDate: userLogFromDate,
      initialToDate: userLogToDate,
      initialSearch: userLogSearch,
      getRowTimestampMs: (l) => parseAuditTimestamp(l.createdAt, l.timestamp),
      getRowSearchText: (l) =>
        [l.userName, l.userEmail, l.input, l.pin, l.taxpayerName, l.resultTitle, l.resultDetail, l.mode]
          .filter(Boolean)
          .join(' '),
      presets: [
        { id: 'table', label: 'Current Table View', source: 'tableFiltered' },
        {
          id: 'success_only',
          label: 'Verified / Success Only',
          source: 'all',
          predicate: (l) => Boolean(l.success),
          suggestedTitle: 'Verified KRA Check Findings Report',
        },
        {
          id: 'failed_only',
          label: 'Failed / Invalid Only',
          source: 'all',
          predicate: (l) => !l.success,
          suggestedTitle: 'Failed KRA Check Findings Report',
        },
        {
          id: 'id_lookups',
          label: 'ID Lookups Only',
          source: 'all',
          predicate: (l) => l.mode === 'id' || l.mode === 'pocket',
          suggestedTitle: 'ID-to-PIN Check Findings Report',
        },
        {
          id: 'pin_checks',
          label: 'PIN & Obligations Only',
          source: 'all',
          predicate: (l) => l.mode === 'pin' || l.mode === 'obligations',
          suggestedTitle: 'PIN & Obligations Check Findings Report',
        },
        { id: 'current_page', label: 'Current Page Only', source: 'currentPage' },
        { id: 'all_records', label: 'All Findings', source: 'all' },
      ],
      columns: [
        {
          key: 'time',
          header: 'Timestamp',
          weight: 1.3,
          getValue: (l) => formatAuditDateTime(l.createdAt, l.timestamp),
        },
        {
          key: 'user',
          header: 'User / Email',
          weight: 1.7,
          getValue: (l) => `${l.userName || ''} (${l.userEmail || ''})`,
        },
        { key: 'tool', header: 'Tool', weight: 0.85, getValue: (l) => (l.mode || '').toUpperCase() },
        { key: 'input', header: 'Input', weight: 1.05, getValue: (l) => l.input || '-' },
        {
          key: 'pinTaxpayer',
          header: 'KRA PIN & Taxpayer',
          weight: 1.75,
          getValue: (l) => [l.pin, l.taxpayerName || l.resultTitle].filter(Boolean).join(' - ') || '-',
        },
        {
          key: 'status',
          header: 'Status',
          weight: 0.85,
          getValue: (l) => (l.success ? l.status || 'SUCCESS' : 'FAILED'),
        },
        {
          key: 'detail',
          header: 'Details',
          weight: 1.75,
          getValue: (l) => l.resultDetail || (l.obligations || []).join(', ') || '-',
        },
      ],
      buildSummaryMetrics: (rows) => {
        const ok = rows.filter((r) => r.success).length;
        return [
          { label: 'Exported Findings', value: `${rows.length}`, accent: 'slate' },
          { label: 'Successful', value: `${ok}`, accent: 'emerald' },
          { label: 'Failed', value: `${rows.length - ok}`, accent: 'orange' },
        ];
      },
    });
  };

  const openVisitorsExportModal = () => {
    const allVisitors = data?.overview.visitors ?? [];
    setExportModalConfig({
      datasetLabel: 'All Customers & Visitors',
      defaultTitle: 'Customers & Visitors Audit Report',
      filenamePrefix: 'KRA_All_Customers',
      sheetName: 'Customers & Visitors',
      allRows: allVisitors,
      tableFilteredRows: filteredVisitors,
      currentPageRows: paginatedVisitors.pageItems,
      initialPresetId: 'table',
      initialFormat: 'pdf',
      initialFromDate: customerFromDate,
      initialToDate: customerToDate,
      initialSearch: customerSearch,
      getRowTimestampMs: (v) => parseAuditTimestamp(v.lastSeenAt, v.firstSeenAt),
      getRowSearchText: (v) =>
        [v.name, v.email, v.ip, v.visitorId, v.lastAction, v.userAgent].filter(Boolean).join(' '),
      presets: [
        { id: 'table', label: 'Current Table View', source: 'tableFiltered' },
        {
          id: 'registered',
          label: 'Signed-In Users Only',
          source: 'all',
          predicate: (v) => v.accountType === 'registered',
          suggestedTitle: 'Signed-In Customers Report',
        },
        {
          id: 'guest_paid',
          label: 'Guest Paid Passes Only',
          source: 'all',
          predicate: (v) => v.accountType === 'guest_paid',
          suggestedTitle: 'Guest Paid Customers Report',
        },
        {
          id: 'active_checkers',
          label: 'With Completed Checks',
          source: 'all',
          predicate: (v) => (v.checksCompleted || 0) > 0,
          suggestedTitle: 'Customers With Completed Checks',
        },
        { id: 'current_page', label: 'Current Page Only', source: 'currentPage' },
        { id: 'all_records', label: 'All Visitors', source: 'all' },
      ],
      columns: [
        { key: 'name', header: 'Customer', weight: 1.4, getValue: (v) => v.name || 'Anonymous Visitor' },
        { key: 'email', header: 'Email', weight: 1.8, getValue: (v) => v.email || '-' },
        { key: 'type', header: 'Type', weight: 0.9, getValue: (v) => v.accountType },
        {
          key: 'ipDevice',
          header: 'IP / Device',
          weight: 1.35,
          getValue: (v) => `${v.ip || '-'} (${v.deviceType || 'web'})`,
        },
        {
          key: 'visitsChecks',
          header: 'Visits / Checks',
          weight: 1.05,
          getValue: (v) => `${v.visitCount}v / ${v.checksCompleted}/${v.checksAttempted}c`,
        },
        { key: 'lastAction', header: 'Last Action', weight: 1.2, getValue: (v) => v.lastAction || 'visit' },
        {
          key: 'lastSeen',
          header: 'Last Seen',
          weight: 1.35,
          getValue: (v) => formatAuditDateTime(v.lastSeenAt),
        },
      ],
      buildSummaryMetrics: (rows) => [
        { label: 'Exported Customers', value: `${rows.length}`, accent: 'slate' },
        {
          label: 'Signed-In',
          value: `${rows.filter((r) => r.accountType === 'registered').length}`,
          accent: 'emerald',
        },
        {
          label: 'Checks Completed',
          value: `${rows.reduce((s, r) => s + (r.checksCompleted || 0), 0)}`,
          accent: 'orange',
        },
      ],
    });
  };

  const openSystemEventsExportModal = () => {
    const allEvents = data?.overview.systemEvents ?? [];
    setExportModalConfig({
      datasetLabel: 'System Audit Logs',
      defaultTitle: 'Admin System Events Audit Report',
      filenamePrefix: 'KRA_System_Events_Audit',
      sheetName: 'System Audit Logs',
      allRows: allEvents,
      tableFilteredRows: filteredSystemEvents,
      currentPageRows: paginatedSystemEvents.pageItems,
      initialPresetId: 'table',
      initialFormat: 'pdf',
      initialFromDate: eventFromDate,
      initialToDate: eventToDate,
      initialSearch: eventSearch,
      getRowTimestampMs: (ev) => parseAuditTimestamp(ev.createdAt, ev.timestamp),
      getRowSearchText: (ev) =>
        [ev.email, ev.name, ev.action, ev.input, ev.detail, ev.ip, ev.status, ev.visitorId]
          .filter(Boolean)
          .join(' '),
      presets: [
        { id: 'table', label: 'Current Table View', source: 'tableFiltered' },
        {
          id: 'payments_only',
          label: 'Payments & API Keys Only',
          source: 'all',
          predicate: (ev) => ['payment', 'api_key', 'payment_prompt'].includes(ev.action),
          suggestedTitle: 'Payment & API Key Events Audit Report',
        },
        {
          id: 'checks_only',
          label: 'KRA Checks Only',
          source: 'all',
          predicate: (ev) =>
            [
              'id',
              'pin',
              'obligations',
              'vat_exemption',
              'import_certificate',
              'tax_station',
              'bulk',
              'pocket',
              'api_check',
            ].includes(ev.action),
          suggestedTitle: 'KRA Check Activity Audit Report',
        },
        {
          id: 'auth_only',
          label: 'Logins & Logouts Only',
          source: 'all',
          predicate: (ev) => ['login', 'logout', 'auth_prompt'].includes(ev.action),
          suggestedTitle: 'Authentication Events Audit Report',
        },
        { id: 'current_page', label: 'Current Page Only', source: 'currentPage' },
        { id: 'all_records', label: 'All System Events', source: 'all' },
      ],
      columns: [
        {
          key: 'timestamp',
          header: 'Timestamp',
          weight: 1.3,
          getValue: (ev) => formatAuditDateTime(ev.createdAt, ev.timestamp),
        },
        {
          key: 'customer',
          header: 'Customer / Email',
          weight: 1.7,
          getValue: (ev) => ev.email || ev.name || 'Anonymous Visitor',
        },
        { key: 'action', header: 'Action', weight: 0.95, getValue: (ev) => ev.action.toUpperCase() },
        { key: 'input', header: 'Input', weight: 1.05, getValue: (ev) => ev.input || '-' },
        { key: 'status', header: 'Status', weight: 0.8, getValue: (ev) => ev.status || 'logged' },
        {
          key: 'deviceIp',
          header: 'Device / IP',
          weight: 1.25,
          getValue: (ev) => `${ev.deviceType || 'web'} / ${ev.ip || '-'}`,
        },
        { key: 'detail', header: 'Detail', weight: 2.0, getValue: (ev) => ev.detail || '-' },
      ],
      buildSummaryMetrics: (rows) => [
        { label: 'Exported Events', value: `${rows.length}`, accent: 'slate' },
        {
          label: 'Success Status',
          value: `${rows.filter((r) => (r.status || '').toLowerCase() === 'success').length}`,
          accent: 'emerald',
        },
        {
          label: 'Failed / Blocked',
          value: `${
            rows.filter((r) => ['failed', 'blocked', 'error'].includes((r.status || '').toLowerCase())).length
          }`,
          accent: 'orange',
        },
      ],
    });
  };

  const openUsersExportModal = () => {
    setExportModalConfig({
      datasetLabel: 'User Accounts & Moderation',
      defaultTitle: 'User Accounts & Moderation Audit Report',
      filenamePrefix: 'KRA_User_Accounts_Audit',
      sheetName: 'User Accounts',
      allRows: allUsers,
      tableFilteredRows: filteredUsers,
      currentPageRows: paginatedUsers.pageItems,
      initialPresetId: 'table',
      initialFormat: 'pdf',
      initialFromDate: userFromDate,
      initialToDate: userToDate,
      initialSearch: userSearch,
      getRowTimestampMs: (u) => parseAuditTimestamp(u.updatedAt, u.createdAt),
      getRowSearchText: (u) =>
        [u.name, u.email, u.sub, u.lastIp, u.blockedReason, ...(u.sharedIpEmails || [])]
          .filter(Boolean)
          .join(' '),
      presets: [
        { id: 'table', label: 'Current Table View', source: 'tableFiltered' },
        {
          id: 'paid_credit_holders',
          label: 'Paid Credit Holders Only',
          source: 'all',
          predicate: (u) => (u.paidChecksRemaining || 0) > 0,
          suggestedTitle: 'Paid Credit Holder Accounts Report',
        },
        {
          id: 'blocked_only',
          label: 'Blocked Accounts Only',
          source: 'all',
          predicate: (u) => Boolean(u.blocked),
          suggestedTitle: 'Blocked User Accounts Report',
        },
        {
          id: 'duplicates_revoked',
          label: 'Duplicates / Revoked Only',
          source: 'all',
          predicate: (u) =>
            Boolean(u.freeChecksRevoked || u.duplicateSuspected || (u.sharedIpEmails && u.sharedIpEmails.length)),
          suggestedTitle: 'Duplicate & Revoked Free Checks Audit',
        },
        { id: 'current_page', label: 'Current Page Only', source: 'currentPage' },
        { id: 'all_records', label: 'All Accounts', source: 'all' },
      ],
      columns: [
        {
          key: 'user',
          header: 'Name & Email',
          weight: 2.2,
          getValue: (u) => `${u.name} (${u.email})`,
        },
        {
          key: 'status',
          header: 'Type / Status',
          weight: 1.6,
          getValue: (u) =>
            [
              u.isGuest ? 'Guest' : 'Google',
              u.blocked ? `BLOCKED: ${u.blockedReason || ''}` : 'Active',
              u.freeChecksRevoked ? 'Free Revoked' : '',
            ]
              .filter(Boolean)
              .join(' | '),
        },
        { key: 'freeRem', header: 'Free Rem.', weight: 0.75, getValue: (u) => u.freeChecksRemaining },
        { key: 'paidRem', header: 'Paid Rem.', weight: 0.75, getValue: (u) => u.paidChecksRemaining },
        { key: 'used', header: 'Used', weight: 0.65, getValue: (u) => u.totalChecksUsed },
        { key: 'lastIp', header: 'Last IP', weight: 1.25, getValue: (u) => u.lastIp || '-' },
        {
          key: 'updated',
          header: 'Last Active',
          weight: 1.35,
          getValue: (u) => formatAuditDateTime(u.updatedAt),
        },
      ],
      buildSummaryMetrics: (rows) => [
        { label: 'Exported Accounts', value: `${rows.length}`, accent: 'slate' },
        { label: 'Active', value: `${rows.filter((r) => !r.blocked).length}`, accent: 'emerald' },
        { label: 'Blocked', value: `${rows.filter((r) => r.blocked).length}`, accent: 'orange' },
        {
          label: 'Paid Credits Balance',
          value: `${rows.reduce((s, r) => s + (r.paidChecksRemaining || 0), 0).toLocaleString()}`,
          accent: 'sky',
        },
      ],
    });
  };

  const getCustomerBadge = (accountType: 'registered' | 'guest_paid' | 'anonymous') => {
    if (accountType === 'registered') {
      return {
        label: 'Logged In',
        className: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
      };
    }
    if (accountType === 'guest_paid') {
      return {
        label: 'Guest Paid',
        className: 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
      };
    }
    return {
      label: 'Visitor',
      className: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
    };
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
      {/* Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-0.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Administrator Console ({data?.adminEmail || 'martin.mbuco@gmail.com'})</span>
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            All Customers, Live Activity, Payments &amp; Setup
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold cursor-pointer border border-slate-700"
          >
            <Settings className="w-3.5 h-3.5 text-[#F6821F]" />
            <span>API &amp; Mode Setup</span>
          </button>

          <button
            type="button"
            onClick={onOpenClone}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold cursor-pointer"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Clone License (KSh {licensePriceKes.toLocaleString()})</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && !data.overview.cloudPersistenceEnabled && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <strong>
                {data.overview.databaseBackend?.label ||
                  (data.runtime === 'vercel-serverless'
                    ? 'Temporary Vercel Storage (/tmp) Active:'
                    : 'Local File Storage Active:')}
              </strong>{' '}
              {data.runtime === 'vercel-serverless'
                ? 'No connected Vercel database environment variables were detected on this deployment yet. Connect PostgreSQL (Neon / Supabase / Prisma / Vercel Postgres), Upstash / Vercel KV, Redis (REDIS_URL), or Vercel Blob in Vercel → Storage / Environment Variables and redeploy so all customer records and logs stay permanent forever.'
                : 'To sync records permanently across Vercel deployments and restarts, connect PostgreSQL (POSTGRES_URL / DATABASE_URL), Upstash / Vercel KV (KV_REST_API_URL), Redis (REDIS_URL), or Vercel Blob.'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('setup')}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
          >
            Check Setup
          </button>
        </div>
      )}

      {data &&
        data.overview.cloudPersistenceEnabled &&
        (data.overview.databaseSyncStatus?.lastWriteOk === false ||
          data.overview.databaseSyncStatus?.lastLoadOk === false) && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <div>
                <strong>
                  Cloud Database Sync Error ({data.overview.databaseBackend?.label || 'Database'}):
                </strong>{' '}
                {data.overview.databaseSyncStatus?.lastError ||
                  'Last read/write to the installed cloud database failed.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRunDbTest()}
              disabled={testingDb}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
            >
              {testingDb ? 'Testing...' : 'Test DB Save'}
            </button>
          </div>
        )}

      {/* Summary KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Users className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>All Customers &amp; Visitors</span>
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {stats.totalVisitors}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {stats.registeredUsers} logged in • {stats.guestPasses} guest • {stats.anonymousVisitors} visitor
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <ShoppingBag className="w-3.5 h-3.5 text-[#0BA4DB]" />
              <span>Total Orders</span>
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
              {stats.totalOrders}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.paidOrders} paid • {stats.pendingOrders} pending •{' '}
              {stats.totalServiceOrders ?? allServiceOrders.length} WhatsApp orders
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Paystack Revenue</span>
            </div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">
              KSh {stats.totalRevenueKes.toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400">
              {stats.totalLicenses} clone license(s)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Total Checks Used</span>
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {stats.totalChecksUsed}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {stats.totalSystemEvents ?? 0} system events •{' '}
              {data?.overview.databaseBackend?.label || data?.runtime || 'node'}
            </div>
          </div>
        </div>
      )}

      {/* Permanent Retention & ODPC Assurance Strip */}
      <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
          <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            <strong>Permanent Audit Policy:</strong> Logins, KRA PIN lookups, and visitor logs survive logouts and server restarts permanently under the Kenya Data Protection Act, 2019 unless deleted here by Admin.
          </span>
        </div>
        {onOpenPrivacyNotice && (
          <button
            type="button"
            onClick={onOpenPrivacyNotice}
            className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer text-left sm:text-right"
          >
            Kenya Data Notice &rarr;
          </button>
        )}
      </div>

      {/* Inline Admin Delete Confirmation Bar */}
      {confirmTarget?.kind === 'clear' && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-red-800 dark:text-red-200">
            <strong>Confirm Permanent Deletion:</strong>{' '}
            {confirmTarget.scope === 'all'
              ? 'This will permanently delete all live events, all user check logs, all service orders, and all visitor records.'
              : confirmTarget.scope === 'events'
              ? 'This will permanently delete all live system events.'
              : confirmTarget.scope === 'userLogs'
              ? 'This will permanently delete all user KRA check logs.'
              : confirmTarget.scope === 'serviceOrders'
              ? 'This will permanently delete all recorded WhatsApp KRA service orders.'
              : 'This will permanently delete all customer & visitor analytics records.'}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction}
              onClick={executeConfirmedAction}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {busyAction ? 'Deleting...' : 'Confirm Delete'}
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setConfirmTarget(null)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {actionBanner && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
            actionBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[11px] font-bold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Admin Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
        {(
          [
            { id: 'activity', label: `All Logs & Records (${data?.overview.systemEvents?.length ?? 0})` },
            { id: 'serviceOrders', label: `Service Orders (${allServiceOrders.length})` },
            { id: 'userLogs', label: `Check Findings (${allUserLogs.length})` },
            { id: 'customers', label: `All Customers (${data?.overview.visitors?.length ?? 0})` },
            {
              id: 'vatTest',
              label:
                (vatExemptionLive ?? data?.overview.features?.vatExemptionLive)
                  ? 'VAT Exemption (LIVE)'
                  : 'VAT Pre-Live Test',
            },
            {
              id: 'importTest',
              label:
                (importCertificateLive ?? data?.overview.features?.importCertificateLive)
                  ? 'Import Cert (LIVE)'
                  : 'Import Cert Pre-Live Test',
            },
            {
              id: 'stationTest',
              label:
                (taxStationLive ?? data?.overview.features?.taxStationLive)
                  ? 'Tax Station (LIVE)'
                  : 'Tax Station Pre-Live Test',
            },
            { id: 'apiKeys', label: `API Keys (${data?.overview.developerApiKeys?.length ?? 0})` },
            { id: 'financials', label: 'Statements & Financials' },
            { id: 'orders', label: `Orders & Payments (${data?.overview.orders.length ?? 0})` },
            { id: 'users', label: `Accounts (${data?.overview.users.length ?? 0})` },
            { id: 'licenses', label: `Licenses (${data?.overview.licenses.length ?? 0})` },
            { id: 'setup', label: 'Setup & Keys' },
          ] as { id: AdminSubTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              subTab === t.id
                ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Admin Pre-Live VAT Exemption Checker Testbench */}
      {subTab === 'vatTest' && (
        <VatExemptionChecker
          apiSettings={apiSettings}
          isAdmin
          vatExemptionLive={Boolean(vatExemptionLive ?? data?.overview.features?.vatExemptionLive)}
          onVatExemptionLiveChange={(live) => {
            onVatExemptionLiveChange?.(live);
            void loadOverview(true);
          }}
          onLogActivity={(entry) => {
            onLogActivity?.(entry);
            void loadOverview(true);
          }}
          onSelectPinForVerify={onSelectPinForVerify}
          onSelectPinForObligations={onSelectPinForObligations}
          onSaveToPocket={onSaveToPocket}
          onCreditsUpdated={(c) => onCreditsUpdated?.(c)}
          onRequireAuth={() => onRequireAuth?.()}
          onRequirePayment={(c) => onRequirePayment?.(c)}
          onNotify={(toast) => onNotify?.(toast)}
          onOpenServices={onOpenServices}
        />
      )}

      {/* Admin Pre-Live Import Certificate Checker Testbench */}
      {subTab === 'importTest' && (
        <ImportCertificateChecker
          apiSettings={apiSettings}
          isAdmin
          importCertificateLive={Boolean(
            importCertificateLive ?? data?.overview.features?.importCertificateLive
          )}
          onImportCertificateLiveChange={(live) => {
            onImportCertificateLiveChange?.(live);
            void loadOverview(true);
          }}
          onLogActivity={(entry) => {
            onLogActivity?.(entry);
            void loadOverview(true);
          }}
          onSelectPinForVerify={onSelectPinForVerify}
          onSelectPinForObligations={onSelectPinForObligations}
          onSaveToPocket={onSaveToPocket}
          onCreditsUpdated={(c) => onCreditsUpdated?.(c)}
          onRequireAuth={() => onRequireAuth?.()}
          onRequirePayment={(c) => onRequirePayment?.(c)}
          onNotify={(toast) => onNotify?.(toast)}
          onOpenServices={onOpenServices}
        />
      )}

      {/* Admin Pre-Live Tax Station Checker Testbench */}
      {subTab === 'stationTest' && (
        <TaxStationChecker
          apiSettings={apiSettings}
          isAdmin
          taxStationLive={Boolean(taxStationLive ?? data?.overview.features?.taxStationLive)}
          onTaxStationLiveChange={(live) => {
            onTaxStationLiveChange?.(live);
            void loadOverview(true);
          }}
          onLogActivity={(entry) => {
            onLogActivity?.(entry);
            void loadOverview(true);
          }}
          onSelectPinForVerify={onSelectPinForVerify}
          onSelectPinForObligations={onSelectPinForObligations}
          onSaveToPocket={onSaveToPocket}
          onCreditsUpdated={(c) => onCreditsUpdated?.(c)}
          onRequireAuth={() => onRequireAuth?.()}
          onRequirePayment={(c) => onRequirePayment?.(c)}
          onNotify={(toast) => onNotify?.(toast)}
          onOpenServices={onOpenServices}
        />
      )}

      {/* WhatsApp KRA Service Orders Table */}
      {subTab === 'serviceOrders' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Orders' },
                  { id: 'post_verify', label: 'After PIN Verify' },
                  { id: 'invalid_pin_prompt', label: 'Invalid PIN Prompt' },
                  { id: 'services_portal', label: 'Services Portal' },
                ] as { id: ServiceOrderSourceFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setServiceOrderSourceFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    serviceOrderSourceFilter === f.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[190px] md:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={serviceOrderSearch}
                  onChange={(e) => setServiceOrderSearch(e.target.value)}
                  placeholder="Search customer, PIN, ID, service..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={openServiceOrdersExportModal}
                disabled={!allServiceOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminServiceOrdersToExcel(filteredServiceOrders)}
                disabled={!filteredServiceOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminServiceOrdersToPdf(filteredServiceOrders)}
                disabled={!filteredServiceOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminServiceOrdersToCsv(filteredServiceOrders)}
                disabled={!filteredServiceOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmTarget({ kind: 'clear', scope: 'serviceOrders' })}
                disabled={!allServiceOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-900/50 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={serviceOrderFromDate}
            toDate={serviceOrderToDate}
            onFromDateChange={setServiceOrderFromDate}
            onToDateChange={setServiceOrderToDate}
            sortDirection={serviceOrderSortDir}
            onSortDirectionChange={setServiceOrderSortDir}
            sortField={serviceOrderSortField}
            onSortFieldChange={(f) => setServiceOrderSortField(f as 'date' | 'total')}
            sortOptions={[
              { value: 'date', label: 'Order Date' },
              { value: 'total', label: 'Total Amount' },
            ]}
            compact
          />

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredServiceOrders.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No WhatsApp KRA service orders match this filter yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Time"
                        active={serviceOrderSortField === 'date'}
                        direction={serviceOrderSortDir}
                        onClick={() => {
                          if (serviceOrderSortField === 'date') {
                            setServiceOrderSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setServiceOrderSortField('date');
                            setServiceOrderSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Customer</th>
                    <th className="p-3">PIN / ID</th>
                    <th className="p-3">Ordered Services</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Total"
                        active={serviceOrderSortField === 'total'}
                        direction={serviceOrderSortDir}
                        onClick={() => {
                          if (serviceOrderSortField === 'total') {
                            setServiceOrderSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setServiceOrderSortField('total');
                            setServiceOrderSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Source</th>
                    <th className="p-3">Instructions / Note</th>
                    <th className="p-3 text-right">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedServiceOrders.pageItems.map((order) => {
                    const isConfirming =
                      confirmTarget?.kind === 'serviceOrder' && confirmTarget.id === order.id;
                    const sourceLabel =
                      order.source === 'invalid_pin_prompt'
                        ? 'Invalid PIN'
                        : order.source === 'post_verify'
                        ? 'After Verify'
                        : 'Portal';
                    const orderLabel =
                      order.pin || order.idNumber || order.customerEmail || order.customerName;
                    return (
                      <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatAuditDateTime(order.createdAt)}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {order.customerName || 'Customer'}
                          </div>
                          {order.customerPhone && (
                            <div className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              {order.customerPhone}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {order.customerEmail || order.visitorId.slice(0, 16)}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#F6821F] whitespace-nowrap">
                            {order.pin || order.idNumber || '—'}
                          </div>
                          {order.taxpayerName && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[160px] truncate">
                              {order.taxpayerName}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          {order.services && order.services.length > 0 ? (
                            <div className="space-y-0.5">
                              {order.services.map((svc, idx) => (
                                <div key={`${order.id}-svc-${idx}`} className="text-slate-800 dark:text-slate-200">
                                  <span className="font-semibold">{svc.shortLabel || svc.title}</span>{' '}
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    (KES {svc.priceAmount})
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">General KRA Assistance</span>
                          )}
                        </td>
                        <td className="p-3 font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                          KES {order.totalKes.toLocaleString()}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                order.orderChannel === 'online' || order.status === 'online_submitted'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {order.orderChannel === 'online' || order.status === 'online_submitted'
                                ? 'Online'
                                : 'WhatsApp'}
                            </span>
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                order.source === 'invalid_pin_prompt'
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                  : order.source === 'post_verify'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {sourceLabel}
                            </span>
                          </div>
                        </td>
                        <td
                          className="p-3 text-slate-700 dark:text-slate-300 max-w-[220px] truncate"
                          title={order.note || ''}
                        >
                          {order.note || '—'}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={executeConfirmedAction}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {busyAction ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(null)}
                                className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTarget({
                                  kind: 'serviceOrder',
                                  id: order.id,
                                  label: orderLabel,
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              title="Delete service order permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredServiceOrders.length}
            page={paginatedServiceOrders.currentPage}
            pageSize={serviceOrderPageSize}
            onPageChange={setServiceOrderPage}
            onPageSizeChange={setServiceOrderPageSize}
            itemLabel="service orders"
          />
        </div>
      )}

      {/* Per-User Check Logs Table */}
      {subTab === 'userLogs' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedUserSubForLogs}
                onChange={(e) => setSelectedUserSubForLogs(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
              >
                <option value="all">All Users ({allUserLogs.length} logs)</option>
                {(data?.overview.users ?? []).map((u) => (
                  <option key={u.sub} value={u.sub}>
                    {u.email || u.name} ({userLogCountsBySub[u.sub] || 0})
                  </option>
                ))}
              </select>

              {selectedUserSubForLogs !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedUserSubForLogs('all')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                >
                  Show All
                </button>
              )}
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'success', label: 'Success' },
                  { id: 'failed', label: 'Failed' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setUserLogStatusFilter(st.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    userLogStatusFilter === st.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] md:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userLogSearch}
                  onChange={(e) => setUserLogSearch(e.target.value)}
                  placeholder="Search email, PIN, ID, name..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={openUserLogsExportModal}
                disabled={!allUserLogs.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminUserLogsToExcel(filteredUserLogs)}
                disabled={!filteredUserLogs.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminUserLogsToPdf(filteredUserLogs)}
                disabled={!filteredUserLogs.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminUserLogsToCsv(filteredUserLogs)}
                disabled={!filteredUserLogs.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmTarget({ kind: 'clear', scope: 'userLogs' })}
                disabled={!allUserLogs.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-900/50 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={userLogFromDate}
            toDate={userLogToDate}
            onFromDateChange={setUserLogFromDate}
            onToDateChange={setUserLogToDate}
            sortDirection={userLogSortDir}
            onSortDirectionChange={setUserLogSortDir}
            sortField={userLogSortField}
            onSortFieldChange={(f) => setUserLogSortField(f as 'date' | 'mode' | 'status')}
            sortOptions={[
              { value: 'date', label: 'Check Date' },
              { value: 'mode', label: 'Tool Type' },
              { value: 'status', label: 'Result Status' },
            ]}
            compact
          />

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredUserLogs.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No user check logs match this filter yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Time"
                        active={userLogSortField === 'date'}
                        direction={userLogSortDir}
                        onClick={() => {
                          if (userLogSortField === 'date') {
                            setUserLogSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setUserLogSortField('date');
                            setUserLogSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">User</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Tool"
                        active={userLogSortField === 'mode'}
                        direction={userLogSortDir}
                        onClick={() => {
                          if (userLogSortField === 'mode') {
                            setUserLogSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setUserLogSortField('mode');
                            setUserLogSortDir('asc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Input</th>
                    <th className="p-3">Result / Taxpayer</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Status"
                        active={userLogSortField === 'status'}
                        direction={userLogSortDir}
                        onClick={() => {
                          if (userLogSortField === 'status') {
                            setUserLogSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setUserLogSortField('status');
                            setUserLogSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3 text-right">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedUserLogs.pageItems.map((log) => {
                    const isConfirming =
                      confirmTarget?.kind === 'userLog' &&
                      confirmTarget.sub === log.userSub &&
                      confirmTarget.id === log.id;
                    return (
                      <tr key={`${log.userSub}-${log.id}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatAuditDateTime(log.createdAt, log.timestamp)}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{log.userName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{log.userEmail}</div>
                        </td>
                        <td className="p-3">
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold uppercase text-[10px]">
                            {log.mode}
                          </span>
                        </td>
                        <td className="p-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {log.input}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {log.pin ? `${log.pin} · ` : ''}
                            {log.taxpayerName || log.resultTitle || '—'}
                          </div>
                          {log.resultDetail && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[260px] truncate">
                              {log.resultDetail}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              log.success
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {log.success ? log.status || 'SUCCESS' : 'FAILED'}
                          </span>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={executeConfirmedAction}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {busyAction ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(null)}
                                className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ kind: 'userLog', sub: log.userSub, id: log.id })}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              title="Delete log permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredUserLogs.length}
            page={paginatedUserLogs.currentPage}
            pageSize={userLogPageSize}
            onPageChange={setUserLogPage}
            onPageSizeChange={setUserLogPageSize}
            itemLabel="check logs"
          />
        </div>
      )}

      {/* All Customers & Visitors Table */}
      {subTab === 'customers' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'registered', label: 'Logged In' },
                  { id: 'guest_paid', label: 'Guest Paid' },
                  { id: 'anonymous', label: 'Visitors' },
                ] as { id: CustomerFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCustomerFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    customerFilter === f.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] md:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search name, email, IP, ID..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={openVisitorsExportModal}
                disabled={!(data?.overview.visitors?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminVisitorsToExcel(filteredVisitors)}
                disabled={!filteredVisitors.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminVisitorsToPdf(filteredVisitors)}
                disabled={!filteredVisitors.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminVisitorsToCsv(filteredVisitors)}
                disabled={!filteredVisitors.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmTarget({ kind: 'clear', scope: 'visitors' })}
                disabled={!(data?.overview.visitors?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-900/50 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Visitors</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={customerFromDate}
            toDate={customerToDate}
            onFromDateChange={setCustomerFromDate}
            onToDateChange={setCustomerToDate}
            sortDirection={customerSortDir}
            onSortDirectionChange={setCustomerSortDir}
            sortField={customerSortField}
            onSortFieldChange={(f) => setCustomerSortField(f as 'lastSeen' | 'visits' | 'checks')}
            sortOptions={[
              { value: 'lastSeen', label: 'Last Seen Date' },
              { value: 'visits', label: 'Visit Count' },
              { value: 'checks', label: 'Checks Completed' },
            ]}
            compact
          />

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredVisitors.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No customers or visitors match this filter yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">Customer / ID</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Device &amp; IP</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Visits / Checks"
                        active={customerSortField === 'visits' || customerSortField === 'checks'}
                        direction={customerSortDir}
                        onClick={() => {
                          if (customerSortField === 'visits') {
                            setCustomerSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setCustomerSortField('visits');
                            setCustomerSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Last Action</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Last Seen"
                        active={customerSortField === 'lastSeen'}
                        direction={customerSortDir}
                        onClick={() => {
                          if (customerSortField === 'lastSeen') {
                            setCustomerSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setCustomerSortField('lastSeen');
                            setCustomerSortDir('desc');
                          }
                        }}
                      />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedVisitors.pageItems.map((v) => {
                    const badge = getCustomerBadge(v.accountType);
                    return (
                      <tr key={v.visitorId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {v.name || 'Anonymous Visitor'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {v.visitorId.slice(0, 18)}
                          </div>
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-300">
                          {v.email || '—'}
                        </td>
                        <td className="p-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.className}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                            <Globe className="w-3 h-3 text-slate-400" />
                            <span className="uppercase text-[10px] font-bold">{v.deviceType || 'web'}</span>
                            <span>• {v.userAgent || 'Browser'}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {v.ip || '—'}
                          </div>
                        </td>
                        <td className="p-3 font-mono tabular-nums">
                          <span className="font-bold text-slate-900 dark:text-white">{v.visitCount}</span> visits •{' '}
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {v.checksCompleted}
                          </span>
                          /{v.checksAttempted} checks
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
                          {v.lastAction || 'visit'}
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatAuditDateTime(v.lastSeenAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredVisitors.length}
            page={paginatedVisitors.currentPage}
            pageSize={customerPageSize}
            onPageChange={setCustomerPage}
            onPageSizeChange={setCustomerPageSize}
            itemLabel="customers"
          />
        </div>
      )}

      {/* Live System Activity Feed (All Checks, Logins, Logouts, Payments, API Keys & Visits) */}
      {subTab === 'activity' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Records' },
                  { id: 'checks', label: 'KRA Checks' },
                  { id: 'orders', label: 'Service Orders' },
                  { id: 'auth', label: 'Logins & Logouts' },
                  { id: 'payments', label: 'Payments & API Keys' },
                  { id: 'visits', label: 'Visits' },
                ] as { id: EventCategoryFilter; label: string }[]
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setEventFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    eventFilter === cat.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] md:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Search user, PIN, ID, login, IP..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={openSystemEventsExportModal}
                disabled={!(data?.overview.systemEvents?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminSystemEventsToExcel(filteredSystemEvents)}
                disabled={!filteredSystemEvents.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminSystemEventsToPdf(filteredSystemEvents)}
                disabled={!filteredSystemEvents.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminSystemEventsToCsv(filteredSystemEvents)}
                disabled={!filteredSystemEvents.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmTarget({ kind: 'clear', scope: 'events' })}
                disabled={!(data?.overview.systemEvents?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-900/50 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Live Events</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmTarget({ kind: 'clear', scope: 'all' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Purge All Logs</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={eventFromDate}
            toDate={eventToDate}
            onFromDateChange={setEventFromDate}
            onToDateChange={setEventToDate}
            sortDirection={eventSortDir}
            onSortDirectionChange={setEventSortDir}
            sortField={eventSortField}
            onSortFieldChange={(f) => setEventSortField(f as 'date' | 'action' | 'status')}
            sortOptions={[
              { value: 'date', label: 'Timestamp' },
              { value: 'action', label: 'Action Type' },
              { value: 'status', label: 'Status' },
            ]}
            compact
          />

          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Matched <strong className="tabular-nums">{filteredSystemEvents.length}</strong> of{' '}
            <strong className="tabular-nums">{data?.overview.systemEvents?.length ?? 0}</strong> permanent audit records (every login, logout, ID/PIN/Obligations/Bulk check, API call, payment, and visit).
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredSystemEvents.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No log records match this filter yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Timestamp"
                        active={eventSortField === 'date'}
                        direction={eventSortDir}
                        onClick={() => {
                          if (eventSortField === 'date') {
                            setEventSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setEventSortField('date');
                            setEventSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Customer / Visitor</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Action"
                        active={eventSortField === 'action'}
                        direction={eventSortDir}
                        onClick={() => {
                          if (eventSortField === 'action') {
                            setEventSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setEventSortField('action');
                            setEventSortDir('asc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Input</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Status"
                        active={eventSortField === 'status'}
                        direction={eventSortDir}
                        onClick={() => {
                          if (eventSortField === 'status') {
                            setEventSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setEventSortField('status');
                            setEventSortDir('asc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Device / IP</th>
                    <th className="p-3">Detail</th>
                    <th className="p-3 text-right">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedSystemEvents.pageItems.map((ev) => {
                    const isConfirming = confirmTarget?.kind === 'event' && confirmTarget.id === ev.id;
                    const lowerStatus = (ev.status || '').toLowerCase();
                    const isSuccessStatus = lowerStatus === 'success' || lowerStatus === 'ok';
                    const isErrorStatus =
                      lowerStatus === 'failed' || lowerStatus === 'blocked' || lowerStatus === 'error';
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatAuditDateTime(ev.createdAt, ev.timestamp)}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ev.email || ev.name || 'Anonymous Visitor'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {ev.visitorId.slice(0, 16)}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold uppercase text-[10px]">
                            <Activity className="w-3 h-3 text-[#F6821F]" />
                            {ev.action}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-slate-700 dark:text-slate-300">
                          {ev.input || '—'}
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              isSuccessStatus
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : isErrorStatus
                                ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {ev.status || 'logged'}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {ev.deviceType || 'web'} • {ev.ip || '—'}
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-300 max-w-[260px] truncate" title={ev.detail || ''}>
                          {ev.detail || '—'}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={executeConfirmedAction}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {busyAction ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(null)}
                                className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ kind: 'event', id: ev.id })}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              title="Delete event permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredSystemEvents.length}
            page={paginatedSystemEvents.currentPage}
            pageSize={eventPageSize}
            onPageChange={setEventPage}
            onPageSizeChange={setEventPageSize}
            itemLabel="events"
          />
        </div>
      )}

      {/* Paid Annual Developer API Keys Table */}
      {subTab === 'apiKeys' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          {!(data?.overview.developerApiKeys?.length) ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No paid annual Developer API Keys (KSh 1,000/yr) issued yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                <tr>
                  <th className="p-3">Label &amp; Developer</th>
                  <th className="p-3">Key Preview</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Requests</th>
                  <th className="p-3">Validity (1 Yr)</th>
                  <th className="p-3 text-right">Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.overview.developerApiKeys.map((k) => {
                  const isExpired = Date.now() > Date.parse(k.expiresAt);
                  const isActive = k.status === 'active' && !isExpired;
                  const isConfirming = confirmTarget?.kind === 'apiKey' && confirmTarget.id === k.id;
                  return (
                    <tr key={k.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{k.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {k.email} &middot; KSh {k.amountKes.toLocaleString()}
                        </div>
                      </td>
                      <td className="p-3 font-mono font-bold text-[#F6821F]">{k.keyPreview}</td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            isActive
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {k.status !== 'active' ? 'Revoked' : isExpired ? 'Expired' : 'Active'}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold tabular-nums">{k.requestCount || 0}</td>
                      <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>Exp {formatAuditDateTime(k.expiresAt)}</span>
                        </div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {isActive ? (
                          isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={executeConfirmedAction}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {busyAction ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(null)}
                                className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmTarget({ kind: 'apiKey', id: k.id, label: k.label })}
                              className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-[11px] font-bold cursor-pointer"
                            >
                              Revoke
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Statements & Financial Reports Tab */}
      {subTab === 'financials' && (
        <AdminFinancialReports
          orders={data?.overview.orders ?? []}
          serviceOrders={allServiceOrders}
          onExportSuccess={(msg) => setActionBanner({ type: 'success', text: msg })}
        />
      )}

      {/* Orders & Payments Table */}
      {subTab === 'orders' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Orders' },
                  { id: 'success', label: 'Paid / Success' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'failed', label: 'Failed' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    orderStatusFilter === f.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] md:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search reference, email, channel..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={() => openOrdersExportModal('paid_only')}
                disabled={!(data?.overview.orders?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
                title="Open export modal pre-filtered to completed/paid payments only"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Export Paid Only</span>
              </button>

              <button
                type="button"
                onClick={() => openOrdersExportModal('table')}
                disabled={!(data?.overview.orders?.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminOrdersToExcel(filteredOrders)}
                disabled={!filteredOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminOrdersToPdf(filteredOrders)}
                disabled={!filteredOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminOrdersToCsv(filteredOrders)}
                disabled={!filteredOrders.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={orderFromDate}
            toDate={orderToDate}
            onFromDateChange={setOrderFromDate}
            onToDateChange={setOrderToDate}
            sortDirection={orderSortDir}
            onSortDirectionChange={setOrderSortDir}
            sortField={orderSortField}
            onSortFieldChange={(f) => setOrderSortField(f as 'date' | 'amount' | 'status')}
            sortOptions={[
              { value: 'date', label: 'Payment Date' },
              { value: 'amount', label: 'Amount (KES)' },
              { value: 'status', label: 'Status' },
            ]}
            compact
          />

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredOrders.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No orders or Paystack payments match this filter yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">Reference</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Amount"
                        active={orderSortField === 'amount'}
                        direction={orderSortDir}
                        onClick={() => {
                          if (orderSortField === 'amount') {
                            setOrderSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setOrderSortField('amount');
                            setOrderSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Status"
                        active={orderSortField === 'status'}
                        direction={orderSortDir}
                        onClick={() => {
                          if (orderSortField === 'status') {
                            setOrderSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setOrderSortField('status');
                            setOrderSortDir('asc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Channel</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Date"
                        active={orderSortField === 'date'}
                        direction={orderSortDir}
                        onClick={() => {
                          if (orderSortField === 'date') {
                            setOrderSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setOrderSortField('date');
                            setOrderSortDir('desc');
                          }
                        }}
                      />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedOrders.pageItems.map((order) => (
                    <tr key={order.reference} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3 font-mono font-semibold text-slate-900 dark:text-white">
                        {order.reference}
                      </td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">{order.email}</td>
                      <td className="p-3">
                        {order.purchaseType === 'site_license'
                          ? `Clone License (${order.targetDomain || 'custom'})`
                          : order.purchaseType === 'api_key'
                          ? `Annual API Key (${order.apiKeyLabel || '1 Year'})`
                          : `${order.checksCount} Check(s)`}
                      </td>
                      <td className="p-3 font-bold text-slate-900 dark:text-white tabular-nums">
                        KSh {order.amountKes.toLocaleString()}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            order.status === 'success'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : order.status === 'failed'
                              ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {order.status}
                        </span>
                      </td>
                      <td className="p-3 text-slate-500 dark:text-slate-400">
                        {order.channel || '—'}
                      </td>
                      <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {formatAuditDateTime(order.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredOrders.length}
            page={paginatedOrders.currentPage}
            pageSize={orderPageSize}
            onPageChange={setOrderPage}
            onPageSizeChange={setOrderPageSize}
            itemLabel="orders"
          />
        </div>
      )}

      {/* Users & Account Moderation Table */}
      {subTab === 'users' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${userModerationCounts.all})` },
                  { id: 'active', label: `Active (${userModerationCounts.active})` },
                  { id: 'blocked', label: `Blocked (${userModerationCounts.blocked})` },
                  { id: 'revoked', label: `10 Free Removed (${userModerationCounts.revoked})` },
                  { id: 'duplicates', label: `Shared IP / Duplicate (${userModerationCounts.duplicates})` },
                ] as { id: UserAccountFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUserStatusFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    userStatusFilter === f.id
                      ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
              <div className="relative flex-1 min-w-[190px] md:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, email, IP, shared account..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>

              <button
                type="button"
                onClick={openUsersExportModal}
                disabled={!allUsers.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Custom Export</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminUsersToExcel(filteredUsers)}
                disabled={!filteredUsers.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportAdminUsersToPdf(filteredUsers)}
                disabled={!filteredUsers.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportAdminUsersToCsv(filteredUsers)}
                disabled={!filteredUsers.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <AuditFilterBar
            fromDate={userFromDate}
            toDate={userToDate}
            onFromDateChange={setUserFromDate}
            onToDateChange={setUserToDate}
            sortDirection={userSortDir}
            onSortDirectionChange={setUserSortDir}
            sortField={userSortField}
            onSortFieldChange={(f) =>
              setUserSortField(f as 'updatedAt' | 'createdAt' | 'used' | 'balance')
            }
            sortOptions={[
              { value: 'updatedAt', label: 'Last Active Date' },
              { value: 'createdAt', label: 'Created Date' },
              { value: 'used', label: 'Checks Used' },
              { value: 'balance', label: 'Checks Balance' },
            ]}
            compact
          />

          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Showing <strong className="tabular-nums">{filteredUsers.length}</strong> of{' '}
            <strong className="tabular-nums">{allUsers.length}</strong> account(s). Free and awarded checks apply across all checking types (ID Lookup, PIN Verify, Obligations, VAT Exemption, Import Cert, Tax Station, Bulk &amp; PIN Pocket).
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {!filteredUsers.length ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {allUsers.length
                  ? 'No user accounts match this search or filter.'
                  : 'No user accounts recorded yet.'}
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  <tr>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="User & IP Signals"
                        active={userSortField === 'updatedAt' || userSortField === 'createdAt'}
                        direction={userSortDir}
                        onClick={() => {
                          if (userSortField === 'updatedAt') {
                            setUserSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setUserSortField('updatedAt');
                            setUserSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Status</th>
                    <th className="p-3">
                      <SortableHeaderButton
                        label="Balances & Used"
                        active={userSortField === 'used' || userSortField === 'balance'}
                        direction={userSortDir}
                        onClick={() => {
                          if (userSortField === 'used') {
                            setUserSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                          } else {
                            setUserSortField('used');
                            setUserSortDir('desc');
                          }
                        }}
                      />
                    </th>
                    <th className="p-3">Award Free Checks</th>
                    <th className="p-3 text-right">Moderation &amp; Logs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paginatedUsers.pageItems.map((u) => {
                    const logCount = userLogCountsBySub[u.sub] || 0;
                    const adminEmail = (data?.adminEmail || 'martin.mbuco@gmail.com').toLowerCase();
                    const isProtectedAdmin = u.email.toLowerCase() === adminEmail;
                    const isBusy = moderationBusySub === u.sub;
                    const sharedEmails = u.sharedIpEmails || [];
                    const customInputValue = awardCustomCounts[u.sub] ?? '';

                    return (
                      <tr
                        key={u.sub}
                        className={
                          u.blocked
                            ? 'bg-red-50/40 dark:bg-red-950/15 hover:bg-red-50/70 dark:hover:bg-red-950/25'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="p-3 align-top">
                          <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">{u.email}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {u.lastIp && (
                              <span className="font-mono">IP: {u.lastIp}</span>
                            )}
                            <span className="tabular-nums">
                              Active {formatAuditDateTime(u.updatedAt)}
                            </span>
                          </div>
                          {sharedEmails.length > 0 && (
                            <div className="mt-1.5 inline-flex items-start gap-1 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] text-amber-800 dark:text-amber-300 max-w-[260px]">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                              <span>
                                Shared IP with: {sharedEmails.slice(0, 2).join(', ')}
                                {sharedEmails.length > 2 ? ` +${sharedEmails.length - 2} more` : ''}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="p-3 align-top space-y-1.5">
                          <div className="flex flex-wrap gap-1">
                            {isProtectedAdmin ? (
                              <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold whitespace-nowrap">
                                Admin
                              </span>
                            ) : u.blocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[11px] font-bold whitespace-nowrap">
                                <Ban className="w-3 h-3" />
                                Blocked
                              </span>
                            ) : (
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                                  u.isGuest
                                    ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {u.isGuest ? 'Guest Pass' : 'Active'}
                              </span>
                            )}

                            {u.freeChecksRevoked && (
                              <span className="inline-flex px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold whitespace-nowrap">
                                10 Free Removed
                              </span>
                            )}

                            {u.duplicateSuspected && !u.freeChecksRevoked && (
                              <span className="inline-flex px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold whitespace-nowrap">
                                Duplicate Flag
                              </span>
                            )}
                          </div>
                          {u.blocked && u.blockedReason && (
                            <div className="text-[11px] text-red-600 dark:text-red-400 max-w-[180px] truncate" title={u.blockedReason}>
                              {u.blockedReason}
                            </div>
                          )}
                          {u.freeChecksRevoked && u.freeChecksRevokedReason && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-300 max-w-[180px] truncate" title={u.freeChecksRevokedReason}>
                              {u.freeChecksRevokedReason}
                            </div>
                          )}
                        </td>

                        <td className="p-3 align-top whitespace-nowrap">
                          <div className="space-y-0.5 font-mono tabular-nums">
                            <div>
                              <span className="text-slate-500 dark:text-slate-400">Free: </span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {u.freeChecksRemaining}
                              </span>
                              {(u.adminAwardedChecks ?? 0) > 0 && (
                                <span className="ml-1 text-[10px] font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                                  (+{u.adminAwardedChecks} awarded)
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400">Paid: </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {u.paidChecksRemaining}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400">Used: </span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {u.totalChecksUsed}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="p-3 align-top">
                          <div className="flex flex-col gap-1.5 min-w-[205px]">
                            <div className="flex items-center gap-1">
                              {[5, 10, 25].map((amt) => (
                                <button
                                  key={amt}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAwardFreeChecks(u, amt)}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold tabular-nums cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                                  title={`Award +${amt} free checks`}
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>{amt}</span>
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={10000}
                                value={customInputValue}
                                onChange={(e) =>
                                  setAwardCustomCounts((prev) => ({
                                    ...prev,
                                    [u.sub]: e.target.value,
                                  }))
                                }
                                placeholder="Custom"
                                aria-label={`Custom free checks to award to ${u.email}`}
                                className="w-20 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !customInputValue.trim()}
                                onClick={() => void handleAwardFreeChecks(u, Number(customInputValue))}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                              >
                                <Gift className="w-3 h-3" />
                                <span>Award</span>
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="p-3 align-top text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {!isProtectedAdmin && !u.isGuest && (
                              <button
                                type="button"
                                disabled={isBusy || Boolean(u.freeChecksRevoked && u.freeChecksRemaining === 0)}
                                onClick={() => void handleRevokeFreeChecks(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 font-bold text-[11px] cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                                title="Remove the 10 free checks for suspected duplicate account"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>{u.freeChecksRevoked ? 'Free Removed' : 'Remove 10 Free'}</span>
                              </button>
                            )}

                            {!isProtectedAdmin && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleBlockUser(u)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold text-[11px] border cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
                                  u.blocked
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {u.blocked ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Unblock</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Block</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openLogsForUser(u.sub)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#F6821F]/15 text-[#F6821F] font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                            >
                              Logs ({logCount})
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <AuditPaginationBar
            totalItems={filteredUsers.length}
            page={paginatedUsers.currentPage}
            pageSize={userPageSize}
            onPageChange={setUserPage}
            onPageSizeChange={setUserPageSize}
            itemLabel="accounts"
          />
        </div>
      )}

      {/* Licenses Table */}
      {subTab === 'licenses' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          {!data?.overview.licenses.length ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No commercial clone licenses issued yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                <tr>
                  <th className="p-3">License Key</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Domain</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.overview.licenses.map((lic) => (
                  <tr key={lic.licenseKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-mono font-bold text-[#F6821F]">{lic.licenseKey}</td>
                    <td className="p-3">{lic.email}</td>
                    <td className="p-3 font-mono">{lic.targetDomain}</td>
                    <td className="p-3 font-bold">KSh {lic.amountKes.toLocaleString()}</td>
                    <td className="p-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatAuditDateTime(lic.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Setup & Env Keys Checklist */}
      {subTab === 'setup' && setup && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 space-y-2.5">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[#F6821F]" />
              <span>Environment Variables Status</span>
            </h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span>Login Service (LOGIN_DOMAIN / ID / SECRET)</span>
                {setup.loginDomain && setup.loginClientId && setup.loginClientSecret ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Missing Env
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Paystack Secret (PAYSTACK_SECRET_KEY)</span>
                {setup.paystackSecretKey ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Missing Env
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Paystack Public Key (PAYSTACK_PUBLIC_KEY)</span>
                {setup.paystackPublicKey ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
                    Optional
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>KRA ID / PIN GavaConnect Keys</span>
                {setup.kraKeysSaved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Missing Env
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>VAT Exemption Keys (KRA_VAT_EXEMPTION_PROD / _SANDBOX)</span>
                {setup.vatKeysSaved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Fallback / Missing
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>VAT Exemption Public Release</span>
                {(vatExemptionLive ?? data?.overview.features?.vatExemptionLive) ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Live for Users
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSubTab('vatTest')}
                    className="inline-flex items-center gap-1 text-amber-600 hover:underline font-bold cursor-pointer"
                  >
                    <AlertCircle className="w-3.5 h-3.5" /> Admin Test Only &rarr;
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Import Cert Keys (KRA_IMPORT_CERT_PROD / _SANDBOX)</span>
                {setup.importCertKeysSaved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Fallback / Missing
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Import Certificate Public Release</span>
                {(importCertificateLive ?? data?.overview.features?.importCertificateLive) ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Live for Users
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSubTab('importTest')}
                    className="inline-flex items-center gap-1 text-amber-600 hover:underline font-bold cursor-pointer"
                  >
                    <AlertCircle className="w-3.5 h-3.5" /> Admin Test Only &rarr;
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Tax Station Keys (KRA_TAX_STATION_PROD / _SANDBOX)</span>
                {setup.taxStationKeysSaved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                    <AlertCircle className="w-3.5 h-3.5" /> Fallback / Missing
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Tax Station Public Release</span>
                {(taxStationLive ?? data?.overview.features?.taxStationLive) ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Live for Users
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSubTab('stationTest')}
                    className="inline-flex items-center gap-1 text-amber-600 hover:underline font-bold cursor-pointer"
                  >
                    <AlertCircle className="w-3.5 h-3.5" /> Admin Test Only &rarr;
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>External API Keys (DEVELOPER_API_KEYS)</span>
                {setup.developerApiKeys ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
                    Optional
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  Permanent Cloud Database
                  {data?.overview.databaseBackend?.envHint
                    ? ` (${data.overview.databaseBackend.envHint})`
                    : ''}
                </span>
                {data?.overview.cloudPersistenceEnabled ? (
                  data?.overview.databaseSyncStatus?.lastWriteOk === false ||
                  data?.overview.databaseSyncStatus?.lastLoadOk === false ? (
                    <span className="inline-flex items-center gap-1 text-red-600 font-bold text-right">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Sync Failed — {data.overview.databaseBackend?.label}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-right">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{data?.overview.databaseBackend?.label || 'Permanent & Shared'}</span>
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-bold text-right">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {data?.overview.databaseBackend?.label ||
                        (data?.runtime === 'vercel-serverless' ? 'Ephemeral /tmp Only' : 'Local Disk Only')}
                    </span>
                  </span>
                )}
              </div>

              {data?.overview.databaseSyncStatus && (
                <div className="pt-2 mt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Last Cloud Load</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {data.overview.databaseSyncStatus.lastLoadOk === true
                        ? `OK (${data.overview.databaseSyncStatus.lastLoadAt ? formatAuditDateTime(data.overview.databaseSyncStatus.lastLoadAt) : 'synced'})`
                        : data.overview.databaseSyncStatus.lastLoadOk === false
                        ? 'Failed'
                        : 'Pending'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Last Cloud Save</span>
                    <span
                      className={`font-semibold ${
                        data.overview.databaseSyncStatus.lastWriteOk === false
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {data.overview.databaseSyncStatus.lastWriteOk === true
                        ? `OK (${data.overview.databaseSyncStatus.lastWriteAt ? formatAuditDateTime(data.overview.databaseSyncStatus.lastWriteAt) : 'saved'})`
                        : data.overview.databaseSyncStatus.lastWriteOk === false
                        ? 'Failed'
                        : 'No writes yet'}
                    </span>
                  </div>
                  {data.overview.databaseSyncStatus.lastError && (
                    <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 font-mono break-words">
                      {data.overview.databaseSyncStatus.lastError}
                    </div>
                  )}
                </div>
              )}

              {dbTestResult && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] ${
                    dbTestResult.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300'
                  }`}
                >
                  <div className="font-bold">
                    {dbTestResult.ok ? 'Roundtrip Save Verified' : 'Roundtrip Save Failed'} ({dbTestResult.latencyMs}ms)
                  </div>
                  <div>{dbTestResult.details}</div>
                  {dbTestResult.error && <div className="font-mono mt-1 break-words">{dbTestResult.error}</div>}
                </div>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 space-y-2.5">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              Per-Clone Key Management, External API &amp; Persistence
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Only <strong>{data?.adminEmail}</strong> can access this Admin Console. Cloned deployments require their own KRA, Login, Paystack, and Admin keys on initial install. Permanent storage auto-detects any installed Vercel database: <code>POSTGRES_URL</code> / <code>DATABASE_URL</code> (Neon, Supabase, Prisma, Cloud SQL), <code>KV_REST_API_URL</code> / <code>UPSTASH_REDIS_REST_URL</code>, <code>REDIS_URL</code>, or <code>BLOB_READ_WRITE_TOKEN</code>.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRunDbTest()}
                disabled={testingDb}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
              >
                <Database className={`w-3.5 h-3.5 ${testingDb ? 'animate-pulse' : ''}`} />
                <span>{testingDb ? 'Testing Save & Read...' : 'Test Database Save'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Open Env Template &amp; External API Docs</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Block User Reason Modal */}
      {blockModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-xs">
            <div className="px-5 py-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Ban className="w-4 h-4" />
                <span>Block User Account</span>
              </div>
              <button
                type="button"
                disabled={moderationBusySub === blockModalUser.sub}
                onClick={() => setBlockModalUser(null)}
                className="px-2 py-0.5 rounded-md bg-black/20 hover:bg-black/30 text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  {blockModalUser.name}
                </div>
                <div className="text-slate-600 dark:text-slate-300 font-mono">
                  {blockModalUser.email}
                </div>
                {blockModalUser.sharedIpEmails && blockModalUser.sharedIpEmails.length > 0 && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                    Shared IP detected with: {blockModalUser.sharedIpEmails.join(', ')}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="admin-block-reason-select"
                  className="block font-bold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Select Reason for Blocking
                </label>
                <select
                  id="admin-block-reason-select"
                  value={blockReasonChoice}
                  onChange={(e) => setBlockReasonChoice(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                >
                  {BLOCK_REASON_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {blockReasonChoice === 'Other (specify custom reason)' && (
                <div>
                  <label
                    htmlFor="admin-block-custom-reason"
                    className="block font-bold text-slate-800 dark:text-slate-200 mb-1.5"
                  >
                    Custom Block Reason
                  </label>
                  <input
                    id="admin-block-custom-reason"
                    type="text"
                    maxLength={240}
                    value={blockCustomReason}
                    onChange={(e) => setBlockCustomReason(e.target.value)}
                    placeholder="Enter specific reason shown to user..."
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                This reason will be stored on the account and shown to the user if they attempt to sign in or run a KRA check.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={moderationBusySub === blockModalUser.sub}
                  onClick={() => setBlockModalUser(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    moderationBusySub === blockModalUser.sub ||
                    (blockReasonChoice === 'Other (specify custom reason)' &&
                      !blockCustomReason.trim())
                  }
                  onClick={() => void handleConfirmBlockUser()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>
                    {moderationBusySub === blockModalUser.sub ? 'Blocking...' : 'Confirm Block'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AdminExportModal
        config={exportModalConfig}
        onClose={() => setExportModalConfig(null)}
        onExportSuccess={({ format, count, title }) => {
          onNotify?.({
            type: 'success',
            title: `${format.toUpperCase()} Export Downloaded`,
            badge: `${count} rows`,
            message: title,
          });
        }}
      />
    </div>
  );
};

