import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  CheckCircle2,
  XCircle,
  Trash2,
  Download,
  FileSpreadsheet,
  FileText,
  CreditCard,
  Layers,
  ShieldCheck,
  FileCheck2,
  FileBadge2,
  PackageCheck,
  MapPin,
  Wallet,
  Search,
} from 'lucide-react';
import { ActivityCheckLog } from '../types';
import {
  exportActivityLogsToCsv,
  exportActivityLogsToExcel,
  exportActivityLogsToPdf,
} from '../utils/exportUtils';
import {
  AuditFilterBar,
  AuditPaginationBar,
  SortDirection,
  matchesAuditDateRange,
  paginateSlice,
  parseAuditTimestamp,
} from './AuditControls';
import { SharePinButton } from './SharePinButton';
import type { SmartToastItem } from './SmartToast';

interface ActivityHistoryProps {
  logs: ActivityCheckLog[];
  userEmail?: string | null;
  isAdmin?: boolean;
  onClearLogs: () => void;
  onOpenPrivacyNotice?: () => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
  highlightedLogId?: string | null;
  highlightedPin?: string | null;
}

type StatusFilter = 'all' | 'success' | 'failed';
type SortField = 'date' | 'status' | 'mode';

export const ActivityHistory: React.FC<ActivityHistoryProps> = ({
  logs,
  userEmail,
  isAdmin = false,
  onClearLogs,
  onOpenPrivacyNotice,
  onNotify,
  highlightedLogId = null,
  highlightedPin = null,
}) => {
  const highlightedRef = useRef<HTMLDivElement | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  const matchedLogId = useMemo(() => {
    if (highlightedLogId && logs.some((l) => l.id === highlightedLogId)) {
      return highlightedLogId;
    }
    if (highlightedPin) {
      const upperPin = highlightedPin.trim().toUpperCase();
      const found = logs.find(
        (l) => (l.pin || '').toUpperCase() === upperPin || (l.input || '').toUpperCase() === upperPin
      );
      if (found) return found.id;
    }
    if (highlightedLogId === '__latest__' && logs.length > 0) {
      return logs[0].id;
    }
    return null;
  }, [logs, highlightedLogId, highlightedPin]);

  const filteredAndSortedLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = logs.filter((item) => {
      if (statusFilter === 'success' && !item.success) return false;
      if (statusFilter === 'failed' && item.success) return false;
      if (modeFilter !== 'all' && item.mode !== modeFilter) return false;

      if (fromDate || toDate) {
        const tsMs = parseAuditTimestamp(item.createdAt, item.timestamp);
        if (!matchesAuditDateRange(tsMs, fromDate, toDate)) return false;
      }

      if (!q) return true;
      return (
        (item.input || '').toLowerCase().includes(q) ||
        (item.pin || '').toLowerCase().includes(q) ||
        (item.taxpayerName || '').toLowerCase().includes(q) ||
        (item.resultTitle || '').toLowerCase().includes(q) ||
        (item.resultDetail || '').toLowerCase().includes(q) ||
        (item.status || '').toLowerCase().includes(q) ||
        (item.obligations || []).some((o) => o.toLowerCase().includes(q))
      );
    });

    const indexed = filtered.map((item, idx) => ({ item, idx }));
    indexed.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') {
        const tA = parseAuditTimestamp(a.item.createdAt, a.item.timestamp);
        const tB = parseAuditTimestamp(b.item.createdAt, b.item.timestamp);
        if (tA !== tB) {
          cmp = tA - tB;
        } else {
          // Preserve relative chronological array order (logs are newest-first by default)
          cmp = b.idx - a.idx;
        }
      } else if (sortField === 'status') {
        cmp = Number(a.item.success) - Number(b.item.success);
      } else if (sortField === 'mode') {
        cmp = (a.item.mode || '').localeCompare(b.item.mode || '');
      }

      if (cmp === 0) {
        return a.idx - b.idx;
      }
      return sortDirection === 'desc' ? -cmp : cmp;
    });

    return indexed.map((entry) => entry.item);
  }, [logs, searchQuery, statusFilter, modeFilter, fromDate, toDate, sortField, sortDirection]);

  // Reset to page 1 when filters or sort change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, modeFilter, fromDate, toDate, sortField, sortDirection]);

  // If a highlighted log exists, jump to the page containing it
  useEffect(() => {
    if (!matchedLogId) return;
    const matchIndex = filteredAndSortedLogs.findIndex((l) => l.id === matchedLogId);
    if (matchIndex >= 0) {
      const targetPage = Math.floor(matchIndex / pageSize) + 1;
      setPage(targetPage);
    }
  }, [matchedLogId, filteredAndSortedLogs, pageSize]);

  const { pageItems, currentPage } = useMemo(
    () => paginateSlice(filteredAndSortedLogs, page, pageSize),
    [filteredAndSortedLogs, page, pageSize]
  );

  useEffect(() => {
    if (matchedLogId && highlightedRef.current) {
      highlightedRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [matchedLogId, currentPage]);

  const total = logs.length;
  const successful = logs.filter((l) => l.success).length;
  const successRate = total > 0 ? Math.round((successful / total) * 100) : 0;

  const idLookupsCount = logs.filter((l) => l.mode === 'id' || l.mode === 'pocket').length;
  const pinAndObligationsCount = logs.filter(
    (l) =>
      l.mode === 'pin' ||
      l.mode === 'obligations' ||
      l.mode === 'vat-exemption' ||
      l.mode === 'import-certificate' ||
      l.mode === 'tax-station'
  ).length;
  const bulkChecksCount = logs.filter((l) => l.mode === 'bulk').length;

  const getModeMeta = (mode: string) => {
    switch (mode) {
      case 'id':
        return { label: 'ID Lookup', icon: <CreditCard className="w-4 h-4 text-[#F6821F]" /> };
      case 'pin':
        return { label: 'PIN Verify', icon: <ShieldCheck className="w-4 h-4 text-emerald-500" /> };
      case 'obligations':
        return { label: 'Obligations', icon: <FileCheck2 className="w-4 h-4 text-[#0BA4DB]" /> };
      case 'vat-exemption':
        return { label: 'VAT Exemption', icon: <FileBadge2 className="w-4 h-4 text-emerald-600" /> };
      case 'import-certificate':
        return { label: 'Import Certificate', icon: <PackageCheck className="w-4 h-4 text-[#F6821F]" /> };
      case 'tax-station':
        return { label: 'Tax Station', icon: <MapPin className="w-4 h-4 text-[#0BA4DB]" /> };
      case 'pocket':
        return { label: 'PIN Pocket', icon: <Wallet className="w-4 h-4 text-amber-500" /> };
      case 'bulk':
        return { label: 'Bulk Batch', icon: <Layers className="w-4 h-4 text-purple-500" /> };
      default:
        return { label: 'Check', icon: <History className="w-4 h-4 text-slate-400" /> };
    }
  };

  return (
    <div className="space-y-4">
      {/* Metrics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">
            Account Queries
          </span>
          <span className="text-2xl font-black text-slate-900 dark:text-white mt-1 block tabular-nums">
            {total}
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block truncate">
            {userEmail ? userEmail : 'Sign in to sync across devices'}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">
            Success Rate
          </span>
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 block tabular-nums">
            {successRate}%
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            {successful} verified record{successful === 1 ? '' : 's'}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">
            ID Lookups
          </span>
          <span className="text-2xl font-black text-[#F6821F] mt-1 block tabular-nums">
            {idLookupsCount}
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">National ID queries</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">
            PIN / Obligations / Bulk
          </span>
          <span className="text-2xl font-black text-[#0BA4DB] mt-1 block tabular-nums">
            {pinAndObligationsCount + bulkChecksCount}
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            {pinAndObligationsCount} PIN &middot; {bulkChecksCount} Bulk
          </span>
        </div>
      </div>

      {/* Kenya Data Protection Assurance Banner */}
      <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            <strong>Kenya Data Protection (ODPC):</strong> Your verification history is encrypted in transit, kept private to your account, and never sold to third parties.
          </span>
        </div>
        {onOpenPrivacyNotice && (
          <button
            type="button"
            onClick={onOpenPrivacyNotice}
            className="text-emerald-700 dark:text-emerald-300 font-bold hover:underline shrink-0 cursor-pointer text-left sm:text-right"
          >
            Read Privacy Notice &rarr;
          </button>
        )}
      </div>

      {/* Account-Synced Activity Log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#F6821F]" />
              <span>Account Activity &amp; Findings Log</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Synced to your account across devices — filter by date, sort, paginate, or export to Excel / CSV for auditing.
            </p>
          </div>

          {logs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => exportActivityLogsToExcel(filteredAndSortedLogs)}
                disabled={!filteredAndSortedLogs.length}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => void exportActivityLogsToPdf(filteredAndSortedLogs)}
                disabled={!filteredAndSortedLogs.length}
                className="px-3 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-xs font-bold text-white transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={() => exportActivityLogsToCsv(filteredAndSortedLogs)}
                disabled={!filteredAndSortedLogs.length}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Admin Clear</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Search, Tool, Status, Date & Sort Controls */}
        {logs.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'success', label: 'Verified' },
                    { id: 'failed', label: 'Failed' },
                  ] as { id: StatusFilter; label: string }[]
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === st.id
                        ? 'bg-[#F6821F]/10 border-[#F6821F] text-[#F6821F]'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}

                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  aria-label="Filter by check tool"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                >
                  <option value="all">All Tools</option>
                  <option value="id">ID Lookup</option>
                  <option value="pin">PIN Verify</option>
                  <option value="obligations">Obligations</option>
                  <option value="vat-exemption">VAT Exemption</option>
                  <option value="import-certificate">Import Certificate</option>
                  <option value="tax-station">Tax Station</option>
                  <option value="pocket">PIN Pocket</option>
                  <option value="bulk">Bulk Batch</option>
                </select>
              </div>

              <div className="relative flex-1 min-w-[200px] md:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, PIN, taxpayer name..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </div>
            </div>

            <AuditFilterBar
              fromDate={fromDate}
              toDate={toDate}
              onFromDateChange={setFromDate}
              onToDateChange={setToDate}
              sortDirection={sortDirection}
              onSortDirectionChange={setSortDirection}
              sortField={sortField}
              onSortFieldChange={(f) => setSortField(f as SortField)}
              sortOptions={[
                { value: 'date', label: 'Date / Time' },
                { value: 'status', label: 'Result Status' },
                { value: 'mode', label: 'Tool Type' },
              ]}
              compact
            />
          </div>
        )}

        {logs.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              No account activity recorded yet
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Look up an ID, check tax obligations, or run a bulk batch to record findings under your account.
            </div>
          </div>
        ) : filteredAndSortedLogs.length === 0 ? (
          <div className="text-center py-10 text-slate-500 dark:text-slate-400 text-xs">
            No activity logs match your current search or audit date filter.
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              {pageItems.map((item) => {
                const meta = getModeMeta(item.mode);
                const isHighlighted = Boolean(matchedLogId && item.id === matchedLogId);
                return (
                  <div
                    key={item.id}
                    ref={isHighlighted ? highlightedRef : undefined}
                    className={`p-3.5 rounded-xl border text-xs space-y-1.5 transition-all ${
                      isHighlighted
                        ? 'bg-orange-50/90 dark:bg-orange-950/35 border-[#F6821F] ring-2 ring-[#F6821F]/40'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 shrink-0 mt-0.5">
                          {meta.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-[11px] font-bold text-[#F6821F]">{meta.label}</span>
                            <span className="text-slate-300 dark:text-slate-600">&middot;</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {item.input}
                            </span>
                            {item.pin && item.pin !== item.input && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600">&rarr;</span>
                                <span className="font-mono font-black text-[#F6821F]">{item.pin}</span>
                              </>
                            )}
                          </div>

                          {item.taxpayerName && (
                            <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                              {item.taxpayerName}
                            </div>
                          )}

                          {!item.taxpayerName && item.resultTitle && (
                            <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {item.resultTitle}
                            </div>
                          )}

                          {item.resultDetail && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                              {item.resultDetail}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5">
                        {item.success ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{item.status || 'Verified'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-bold">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Failed</span>
                          </span>
                        )}
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {item.createdAt
                            ? new Date(item.createdAt).toLocaleString('en-GB', {
                                year: 'numeric',
                                month: 'short',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                                hour12: false,
                              })
                            : item.timestamp}
                        </div>
                      </div>
                    </div>

                    {/* Additional Findings & Share Card Strip */}
                    {((item.obligations && item.obligations.length > 0) ||
                      (item.success && item.pin && /^[AP]\d{9}[A-Z]$/i.test(item.pin.trim()))) && (
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.obligations && item.obligations.length > 0 ? (
                          <span>
                            Obligations:{' '}
                            <strong className="text-emerald-700 dark:text-emerald-300">
                              {item.obligations.join(', ')}
                            </strong>
                          </span>
                        ) : (
                          <span />
                        )}

                        {item.success && item.pin && /^[AP]\d{9}[A-Z]$/i.test(item.pin.trim()) && (
                          <SharePinButton
                            variant="prominent"
                            label="Share"
                            data={{
                              pin: item.pin.trim().toUpperCase(),
                              taxpayerName: item.taxpayerName,
                              idNumber:
                                item.mode === 'id' || item.mode === 'pocket'
                                  ? item.input
                                  : undefined,
                              taxpayerType: item.taxpayerType,
                              status: item.status || 'Active',
                              obligations: item.obligations,
                              verifiedAt: item.timestamp,
                            }}
                            onNotify={onNotify}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <AuditPaginationBar
              totalItems={filteredAndSortedLogs.length}
              page={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="logs"
            />
          </>
        )}
      </div>
    </div>
  );
};
