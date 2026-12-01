import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  FileText,
  FileSpreadsheet,
  Download,
  TrendingUp,
  CheckCircle2,
  Clock,
  Layers,
  Briefcase,
  CreditCard,
} from 'lucide-react';
import { PaymentTransaction, ServiceOrderRecord } from '../types';
import { exportCustomDataset, exportAdminOrdersToPdf } from '../utils/exportUtils';

interface AdminFinancialReportsProps {
  orders: PaymentTransaction[];
  serviceOrders: ServiceOrderRecord[];
  onExportSuccess?: (message: string) => void;
}

type PeriodPreset = '7d' | '30d' | 'month' | 'all' | 'custom';
type GroupingMode = 'daily' | 'monthly';
type CategoryFilter = 'all' | 'checks' | 'bulk_tier' | 'api_key' | 'site_license';

interface PeriodStatementRow {
  key: string;
  label: string;
  totalOrders: number;
  paidOrders: number;
  pendingOrders: number;
  failedOrders: number;
  paidRevenueKes: number;
  pendingKes: number;
  creditsSold: number;
  serviceOrdersCount: number;
  serviceOrdersKes: number;
}

function getBucketKeyAndLabel(isoDate: string, grouping: GroupingMode): { key: string; label: string } {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return { key: 'unknown', label: 'Unknown' };
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (grouping === 'monthly') {
    const label = d.toLocaleDateString('en-KE', { year: 'numeric', month: 'short' });
    return { key: `${year}-${month}`, label };
  }
  const label = d.toLocaleDateString('en-KE', { month: 'short', day: 'numeric' });
  return { key: `${year}-${month}-${day}`, label };
}

export const AdminFinancialReports: React.FC<AdminFinancialReportsProps> = ({
  orders,
  serviceOrders,
  onExportSuccess,
}) => {
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('30d');
  const [grouping, setGrouping] = useState<GroupingMode>('daily');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  const dateBounds = useMemo(() => {
    const now = new Date();
    let startMs: number | null = null;
    let endMs: number | null = null;

    if (periodPreset === '7d') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);
      startMs = start.getTime();
    } else if (periodPreset === '30d') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 29);
      startMs = start.getTime();
    } else if (periodPreset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      startMs = start.getTime();
    } else if (periodPreset === 'custom') {
      if (customFrom) startMs = Date.parse(`${customFrom}T00:00:00`);
      if (customTo) endMs = Date.parse(`${customTo}T23:59:59.999`);
    }

    return { startMs, endMs };
  }, [periodPreset, customFrom, customTo]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (categoryFilter !== 'all' && o.purchaseType !== categoryFilter) return false;
      const ts = Date.parse(o.createdAt || '');
      if (Number.isFinite(ts)) {
        if (dateBounds.startMs && ts < dateBounds.startMs) return false;
        if (dateBounds.endMs && ts > dateBounds.endMs) return false;
      }
      return true;
    });
  }, [orders, categoryFilter, dateBounds]);

  const filteredServiceOrders = useMemo(() => {
    return serviceOrders.filter((s) => {
      const ts = Date.parse(s.createdAt || '');
      if (Number.isFinite(ts)) {
        if (dateBounds.startMs && ts < dateBounds.startMs) return false;
        if (dateBounds.endMs && ts > dateBounds.endMs) return false;
      }
      return true;
    });
  }, [serviceOrders, dateBounds]);

  const metrics = useMemo(() => {
    const paid = filteredOrders.filter((o) => o.status === 'success');
    const pending = filteredOrders.filter((o) => o.status === 'pending');
    const failed = filteredOrders.filter((o) => o.status === 'failed');

    const paidRevenueKes = paid.reduce((sum, o) => sum + (o.amountKes || 0), 0);
    const pendingKes = pending.reduce((sum, o) => sum + (o.amountKes || 0), 0);
    const creditsSold = paid.reduce((sum, o) => sum + (o.checksCount || 0), 0);
    const avgOrderKes = paid.length > 0 ? Math.round(paidRevenueKes / paid.length) : 0;
    const conversionRate =
      filteredOrders.length > 0 ? Math.round((paid.length / filteredOrders.length) * 100) : 0;

    const serviceOrdersValueKes = filteredServiceOrders.reduce(
      (sum, s) => sum + (s.totalKes || 0),
      0
    );
    const onlineServiceOrders = filteredServiceOrders.filter(
      (s) => s.orderChannel === 'online'
    ).length;

    return {
      totalOrders: filteredOrders.length,
      paidCount: paid.length,
      pendingCount: pending.length,
      failedCount: failed.length,
      paidRevenueKes,
      pendingKes,
      creditsSold,
      avgOrderKes,
      conversionRate,
      serviceOrdersCount: filteredServiceOrders.length,
      serviceOrdersValueKes,
      onlineServiceOrders,
    };
  }, [filteredOrders, filteredServiceOrders]);

  const statementRows = useMemo<PeriodStatementRow[]>(() => {
    const map = new Map<string, PeriodStatementRow>();

    const ensureBucket = (iso: string) => {
      const { key, label } = getBucketKeyAndLabel(iso, grouping);
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          label,
          totalOrders: 0,
          paidOrders: 0,
          pendingOrders: 0,
          failedOrders: 0,
          paidRevenueKes: 0,
          pendingKes: 0,
          creditsSold: 0,
          serviceOrdersCount: 0,
          serviceOrdersKes: 0,
        };
        map.set(key, row);
      }
      return row;
    };

    for (const o of filteredOrders) {
      const row = ensureBucket(o.verifiedAt || o.createdAt);
      row.totalOrders += 1;
      if (o.status === 'success') {
        row.paidOrders += 1;
        row.paidRevenueKes += o.amountKes || 0;
        row.creditsSold += o.checksCount || 0;
      } else if (o.status === 'pending') {
        row.pendingOrders += 1;
        row.pendingKes += o.amountKes || 0;
      } else {
        row.failedOrders += 1;
      }
    }

    for (const s of filteredServiceOrders) {
      const row = ensureBucket(s.createdAt);
      row.serviceOrdersCount += 1;
      row.serviceOrdersKes += s.totalKes || 0;
    }

    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [filteredOrders, filteredServiceOrders, grouping]);

  const categoryBreakdown = useMemo(() => {
    const paid = filteredOrders.filter((o) => o.status === 'success');
    const definitions: { id: PaymentTransaction['purchaseType']; label: string; color: string }[] = [
      { id: 'checks', label: 'Check Packs (2–250)', color: '#16A34A' },
      { id: 'bulk_tier', label: 'Bulk Tiers (50–1,000)', color: '#F6821F' },
      { id: 'api_key', label: 'Developer API Keys', color: '#0BA4DB' },
      { id: 'site_license', label: 'Clone Site Licenses', color: '#6366F1' },
    ];
    const total = Math.max(1, paid.reduce((s, o) => s + (o.amountKes || 0), 0));
    return definitions.map((def) => {
      const items = paid.filter((o) => o.purchaseType === def.id);
      const rev = items.reduce((s, o) => s + (o.amountKes || 0), 0);
      return {
        ...def,
        count: items.length,
        revenueKes: rev,
        sharePct: Math.round((rev / total) * 100),
      };
    });
  }, [filteredOrders]);

  const channelBreakdown = useMemo(() => {
    const paid = filteredOrders.filter((o) => o.status === 'success');
    const stk = paid.filter((o) => {
      const ch = String(o.channel || '').toLowerCase();
      return ch.includes('mpesa') || ch.includes('mobile_money') || o.reference.startsWith('KPCSTK-');
    });
    const cardWeb = paid.filter((o) => !stk.includes(o));
    const stkRev = stk.reduce((s, o) => s + (o.amountKes || 0), 0);
    const cardRev = cardWeb.reduce((s, o) => s + (o.amountKes || 0), 0);
    const total = Math.max(1, stkRev + cardRev);
    return [
      {
        label: 'M-Pesa STK / Mobile Money',
        count: stk.length,
        revenueKes: stkRev,
        sharePct: Math.round((stkRev / total) * 100),
        color: '#16A34A',
      },
      {
        label: 'Card / Paystack Web Checkout',
        count: cardWeb.length,
        revenueKes: cardRev,
        sharePct: Math.round((cardRev / total) * 100),
        color: '#0BA4DB',
      },
    ];
  }, [filteredOrders]);

  // Chart geometry (last 18 buckets so bars stay crisp and readable)
  const chartSeries = useMemo(() => statementRows.slice(-18), [statementRows]);
  const maxChartRev = useMemo(
    () =>
      Math.max(
        100,
        ...chartSeries.map((r) => Math.max(r.paidRevenueKes, r.paidRevenueKes + r.pendingKes))
      ),
    [chartSeries]
  );

  const activeHoveredBucket =
    chartSeries.find((r) => r.key === hoveredBucketKey) ||
    chartSeries[chartSeries.length - 1] ||
    null;

  const periodDescription =
    periodPreset === '7d'
      ? 'Last 7 Days'
      : periodPreset === '30d'
      ? 'Last 30 Days'
      : periodPreset === 'month'
      ? 'Current Month'
      : periodPreset === 'custom'
      ? `${customFrom || 'Start'} to ${customTo || 'Today'}`
      : 'All Time';

  const handleExportStatement = async (format: 'pdf' | 'xlsx' | 'csv') => {
    const descRows = [...statementRows].reverse();
    if (descRows.length === 0) return;
    if (format === 'pdf') setExportingPdf(true);
    try {
      await exportCustomDataset<PeriodStatementRow>({
        format,
        filenamePrefix: `KRA_Financial_Statement_${grouping}`,
        sheetName: 'Financial Statement',
        title: `Financial Statement & Revenue Report (${grouping === 'monthly' ? 'Monthly' : 'Daily'})`,
        subtitle: `Period: ${periodDescription} | Category: ${categoryFilter === 'all' ? 'All Products' : categoryFilter}`,
        filterSummary: `Paid Orders: ${metrics.paidCount} | Conversion: ${metrics.conversionRate}% | Service Orders: ${metrics.serviceOrdersCount}`,
        summaryMetrics: [
          {
            label: 'Completed Revenue',
            value: `KES ${metrics.paidRevenueKes.toLocaleString()}`,
            accent: 'emerald',
          },
          {
            label: 'Paid / Pending',
            value: `${metrics.paidCount} paid / ${metrics.pendingCount} pend`,
            accent: 'orange',
          },
          {
            label: 'Credits Sold',
            value: `${metrics.creditsSold.toLocaleString()}`,
            accent: 'sky',
          },
          {
            label: 'Service Orders Value',
            value: `KES ${metrics.serviceOrdersValueKes.toLocaleString()}`,
            accent: 'slate',
          },
        ],
        columns: [
          { key: 'label', header: 'Period', weight: 1.25, getValue: (r) => r.label },
          { key: 'total', header: 'Orders', weight: 0.75, getValue: (r) => r.totalOrders },
          { key: 'paid', header: 'Paid', weight: 0.7, getValue: (r) => r.paidOrders },
          { key: 'pending', header: 'Pending', weight: 0.75, getValue: (r) => r.pendingOrders },
          { key: 'failed', header: 'Failed', weight: 0.7, getValue: (r) => r.failedOrders },
          { key: 'credits', header: 'Credits Sold', weight: 0.9, getValue: (r) => r.creditsSold },
          {
            key: 'rev',
            header: 'Paid Revenue (KES)',
            weight: 1.2,
            getValue: (r) => r.paidRevenueKes,
            getPdfValue: (r) => `KES ${r.paidRevenueKes.toLocaleString()}`,
          },
          {
            key: 'svc',
            header: 'KRA Services (KES)',
            weight: 1.2,
            getValue: (r) => r.serviceOrdersKes,
            getPdfValue: (r) => `${r.serviceOrdersCount} (KES ${r.serviceOrdersKes.toLocaleString()})`,
          },
        ],
        rows: descRows,
      });
      onExportSuccess?.(`Financial Statement exported as ${format.toUpperCase()}.`);
    } finally {
      if (format === 'pdf') setExportingPdf(false);
    }
  };

  const handleExportPaidTransactionsPdf = async () => {
    const paid = filteredOrders.filter((o) => o.status === 'success');
    if (paid.length === 0) return;
    setExportingPdf(true);
    try {
      await exportAdminOrdersToPdf(paid);
      onExportSuccess?.(`Exported ${paid.length} completed payment(s) to PDF.`);
    } finally {
      setExportingPdf(false);
    }
  };

  const chartWidth = 680;
  const chartHeight = 230;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 36;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;

  return (
    <div className="space-y-4">
      {/* Filter & Export Bar */}
      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 border border-slate-200 dark:border-slate-700/80 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: 'month', label: 'This Month' },
                { id: 'all', label: 'All Time' },
                { id: 'custom', label: 'Custom Range' },
              ] as { id: PeriodPreset; label: string }[]
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodPreset(p.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  periodPreset === p.id
                    ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}

            <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1 hidden sm:block" />

            <select
              value={grouping}
              onChange={(e) => setGrouping(e.target.value as GroupingMode)}
              aria-label="Statement Grouping"
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="daily">Group: Daily</option>
              <option value="monthly">Group: Monthly</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
              aria-label="Product Category Filter"
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Products</option>
              <option value="checks">Check Packs (2–250)</option>
              <option value="bulk_tier">Bulk Tiers (50–1,000)</option>
              <option value="api_key">Developer API Keys</option>
              <option value="site_license">Clone Licenses</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!statementRows.length || exportingPdf}
              onClick={() => void handleExportStatement('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingPdf ? 'Generating...' : 'Statement PDF (With Logo)'}</span>
            </button>

            <button
              type="button"
              disabled={metrics.paidCount === 0 || exportingPdf}
              onClick={() => void handleExportPaidTransactionsPdf()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Paid Orders PDF</span>
            </button>

            <button
              type="button"
              disabled={!statementRows.length}
              onClick={() => void handleExportStatement('xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              disabled={!statementRows.length}
              onClick={() => void handleExportStatement('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {periodPreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
              <span>From:</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
              <span>To:</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
              />
            </label>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Completed Revenue</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            KES {metrics.paidRevenueKes.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.paidCount} paid ({metrics.conversionRate}% conv.)
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Pending Pipeline</span>
            <Clock className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            KES {metrics.pendingKes.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.pendingCount} awaiting · {metrics.failedCount} failed
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Avg Paid Order</span>
            <CreditCard className="w-3.5 h-3.5 text-[#0BA4DB]" />
          </div>
          <div className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
            KES {metrics.avgOrderKes.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Across {metrics.totalOrders} total attempts
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Check Credits Sold</span>
            <Layers className="w-3.5 h-3.5 text-[#F6821F]" />
          </div>
          <div className="text-lg font-black text-[#F6821F] tabular-nums mt-1">
            {metrics.creditsSold.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Verified paid packs &amp; bulk
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>KRA Service Orders</span>
            <Briefcase className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
            KES {metrics.serviceOrdersValueKes.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.serviceOrdersCount} orders ({metrics.onlineServiceOrders} online)
          </div>
        </div>
      </div>

      {/* Revenue Over Time SVG Graph + Category Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Main Revenue Chart */}
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#F6821F]" />
                <span>Revenue Statement Graph ({grouping === 'monthly' ? 'Monthly' : 'Daily'})</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Completed KES revenue vs pending checkout pipeline across {periodDescription.toLowerCase()}.
              </p>
            </div>

            {activeHoveredBucket && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">{activeHoveredBucket.label}:</span>{' '}
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  KES {activeHoveredBucket.paidRevenueKes.toLocaleString()} paid
                </span>{' '}
                <span className="text-slate-500 dark:text-slate-400">
                  ({activeHoveredBucket.paidOrders} orders)
                </span>
              </div>
            )}
          </div>

          {chartSeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg">
              No payment records in this period yet.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full min-w-[460px] h-56 select-none"
                role="img"
                aria-label="Revenue Statement Bar Graph"
              >
                {/* Y-axis Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padTop + innerH * (1 - ratio);
                  const val = Math.round(maxChartRev * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartWidth - padRight}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                      >
                        {val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : val}
                      </text>
                    </g>
                  );
                })}

                {/* Bars & Trend Polyline */}
                {(() => {
                  const slotW = innerW / chartSeries.length;
                  const barW = Math.max(8, Math.min(28, slotW * 0.58));
                  const points = chartSeries
                    .map((row, i) => {
                      const cx = padLeft + slotW * i + slotW / 2;
                      const cy = padTop + innerH - (row.paidRevenueKes / maxChartRev) * innerH;
                      return `${cx},${cy}`;
                    })
                    .join(' ');

                  return (
                    <>
                      {chartSeries.map((row, idx) => {
                        const x = padLeft + slotW * idx + (slotW - barW) / 2;
                        const paidH = Math.max(row.paidRevenueKes > 0 ? 3 : 0, (row.paidRevenueKes / maxChartRev) * innerH);
                        const pendH = Math.max(row.pendingKes > 0 ? 2 : 0, (row.pendingKes / maxChartRev) * innerH);
                        const paidY = padTop + innerH - paidH;
                        const pendY = paidY - pendH;
                        const isHovered = activeHoveredBucket?.key === row.key;
                        const showLabel =
                          chartSeries.length <= 10 ||
                          idx % Math.ceil(chartSeries.length / 8) === 0 ||
                          idx === chartSeries.length - 1;

                        return (
                          <g
                            key={row.key}
                            onMouseEnter={() => setHoveredBucketKey(row.key)}
                            onClick={() => setHoveredBucketKey(row.key)}
                            className="cursor-pointer"
                          >
                            <rect
                              x={padLeft + slotW * idx}
                              y={padTop}
                              width={slotW}
                              height={innerH}
                              fill={isHovered ? 'rgba(246,130,31,0.06)' : 'transparent'}
                            />
                            {pendH > 0 && (
                              <rect
                                x={x}
                                y={pendY}
                                width={barW}
                                height={pendH}
                                rx={3}
                                fill="#F59E0B"
                                opacity={0.55}
                              />
                            )}
                            {paidH > 0 && (
                              <rect
                                x={x}
                                y={paidY}
                                width={barW}
                                height={paidH}
                                rx={3}
                                fill={isHovered ? '#15803D' : '#16A34A'}
                              />
                            )}
                            {showLabel && (
                              <text
                                x={x + barW / 2}
                                y={chartHeight - 12}
                                textAnchor="middle"
                                className="fill-slate-500 dark:fill-slate-400 text-[9.5px]"
                              >
                                {row.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {chartSeries.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#F6821F"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={points}
                          pointerEvents="none"
                        />
                      )}
                    </>
                  );
                })()}
              </svg>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
              <span>Completed Paid Revenue (KES)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/70" />
              <span>Pending Pipeline (KES)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#F6821F]" />
              <span>Paid Revenue Trend</span>
            </span>
          </div>
        </div>

        {/* Category & Payment Channel Graphs */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Revenue by Package Type
            </h3>
            <div className="space-y-2.5">
              {categoryBreakdown.map((item) => (
                <div key={item.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {item.label}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      KES {item.revenueKes.toLocaleString()} ({item.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(item.revenueKes > 0 ? 4 : 0, item.sharePct)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
              Collection Channel Share
            </h4>
            <div className="space-y-2">
              {channelBreakdown.map((ch) => (
                <div key={ch.label} className="space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">{ch.label}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      KES {ch.revenueKes.toLocaleString()} ({ch.count})
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(ch.revenueKes > 0 ? 4 : 0, ch.sharePct)}%`,
                        backgroundColor: ch.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Period Financial Statement Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Period Financial Statement ({grouping === 'monthly' ? 'Monthly Breakdown' : 'Daily Breakdown'})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Auditable statement of Paystack / M-Pesa collections, credits granted, and KRA service orders.
            </p>
          </div>
          <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            {statementRows.length} period row(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          {statementRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No financial transactions or service orders recorded for this filter.
            </div>
          ) : (
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                <tr>
                  <th className="p-3">Period</th>
                  <th className="p-3 text-right">Attempts</th>
                  <th className="p-3 text-right">Paid</th>
                  <th className="p-3 text-right">Pending</th>
                  <th className="p-3 text-right">Failed</th>
                  <th className="p-3 text-right">Credits Sold</th>
                  <th className="p-3 text-right">Paid Revenue</th>
                  <th className="p-3 text-right">KRA Service Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {[...statementRows].reverse().map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="p-3 text-right text-slate-700 dark:text-slate-300">{row.totalOrders}</td>
                    <td className="p-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                      {row.paidOrders}
                    </td>
                    <td className="p-3 text-right text-amber-600 dark:text-amber-400">
                      {row.pendingOrders}
                    </td>
                    <td className="p-3 text-right text-red-600 dark:text-red-400">{row.failedOrders}</td>
                    <td className="p-3 text-right font-mono text-slate-800 dark:text-slate-200">
                      {row.creditsSold.toLocaleString()}
                    </td>
                    <td className="p-3 text-right font-mono font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      KES {row.paidRevenueKes.toLocaleString()}
                    </td>
                    <td className="p-3 text-right font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.serviceOrdersCount} (KES {row.serviceOrdersKes.toLocaleString()})
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
                <tr>
                  <td className="p-3">TOTAL ({periodDescription})</td>
                  <td className="p-3 text-right">{metrics.totalOrders}</td>
                  <td className="p-3 text-right text-emerald-600 dark:text-emerald-400">{metrics.paidCount}</td>
                  <td className="p-3 text-right text-amber-600 dark:text-amber-400">{metrics.pendingCount}</td>
                  <td className="p-3 text-right text-red-600 dark:text-red-400">{metrics.failedCount}</td>
                  <td className="p-3 text-right font-mono">{metrics.creditsSold.toLocaleString()}</td>
                  <td className="p-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                    KES {metrics.paidRevenueKes.toLocaleString()}
                  </td>
                  <td className="p-3 text-right font-mono">
                    {metrics.serviceOrdersCount} (KES {metrics.serviceOrdersValueKes.toLocaleString()})
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
