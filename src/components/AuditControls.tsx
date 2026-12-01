import React from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react';

export type SortDirection = 'desc' | 'asc';

export function parseAuditTimestamp(primary?: string | null, fallback?: string | null): number {
  if (primary) {
    const ms = Date.parse(primary);
    if (Number.isFinite(ms)) return ms;
  }
  if (fallback) {
    const ms = Date.parse(fallback);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

export function matchesAuditDateRange(tsMs: number, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!tsMs) return false;
  if (fromDate) {
    const startMs = new Date(`${fromDate}T00:00:00`).getTime();
    if (Number.isFinite(startMs) && tsMs < startMs) return false;
  }
  if (toDate) {
    const endMs = new Date(`${toDate}T23:59:59.999`).getTime();
    if (Number.isFinite(endMs) && tsMs > endMs) return false;
  }
  return true;
}

export function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function paginateSlice<T>(items: T[], page: number, pageSize: number): {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const total = items.length;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * safeSize;
  const endIndex = Math.min(total, startIndex + safeSize);
  return {
    pageItems: items.slice(startIndex, endIndex),
    currentPage,
    totalPages,
    startIndex,
    endIndex,
  };
}

export interface SortOption {
  value: string;
  label: string;
}

interface AuditFilterBarProps {
  fromDate: string;
  toDate: string;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  sortDirection: SortDirection;
  onSortDirectionChange: (dir: SortDirection) => void;
  sortField?: string;
  sortOptions?: SortOption[];
  onSortFieldChange?: (field: string) => void;
  compact?: boolean;
}

export const AuditFilterBar: React.FC<AuditFilterBarProps> = ({
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  sortDirection,
  onSortDirectionChange,
  sortField,
  sortOptions,
  onSortFieldChange,
  compact = false,
}) => {
  const hasDateFilter = Boolean(fromDate || toDate);

  const applyPresetDays = (daysBack: number) => {
    const today = new Date();
    const start = new Date();
    start.setDate(today.getDate() - daysBack);
    onFromDateChange(toLocalDateInputValue(start));
    onToDateChange(toLocalDateInputValue(today));
  };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 ${
        compact ? 'p-2.5' : 'px-3 py-2.5'
      }`}
    >
      {/* Date Range Filter */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-300">
          <Calendar className="w-3.5 h-3.5 text-[#F6821F]" />
          <span>Audit Date:</span>
        </span>

        <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>From</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => onFromDateChange(e.target.value)}
            aria-label="Filter from date"
            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
          />
        </label>

        <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>To</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => onToDateChange(e.target.value)}
            aria-label="Filter to date"
            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
          />
        </label>

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => applyPresetDays(0)}
            className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPresetDays(6)}
            className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            7D
          </button>
          <button
            type="button"
            onClick={() => applyPresetDays(29)}
            className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            30D
          </button>
          {hasDateFilter && (
            <button
              type="button"
              onClick={() => {
                onFromDateChange('');
                onToDateChange('');
              }}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
              title="Clear date filter"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Sort Field & Date Order Toggle */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {sortOptions && sortOptions.length > 0 && sortField && onSortFieldChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>Sort by</span>
            <select
              value={sortField}
              onChange={(e) => onSortFieldChange(e.target.value)}
              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
            >
              {sortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          type="button"
          onClick={() => onSortDirectionChange(sortDirection === 'desc' ? 'asc' : 'desc')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          title="Toggle ascending / descending order"
        >
          {sortDirection === 'desc' ? (
            <>
              <ArrowDownWideNarrow className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>{sortField && sortField !== 'date' ? 'Descending (Z-A / High)' : 'Newest First'}</span>
            </>
          ) : (
            <>
              <ArrowUpNarrowWide className="w-3.5 h-3.5 text-[#0BA4DB]" />
              <span>{sortField && sortField !== 'date' ? 'Ascending (A-Z / Low)' : 'Oldest First'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

interface SortableHeaderProps {
  label: string;
  active: boolean;
  direction: SortDirection;
  onClick: () => void;
  alignRight?: boolean;
}

export const SortableHeaderButton: React.FC<SortableHeaderProps> = ({
  label,
  active,
  direction,
  onClick,
  alignRight = false,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1 font-bold hover:text-[#F6821F] transition-colors cursor-pointer ${
      alignRight ? 'justify-end' : ''
    } ${active ? 'text-[#F6821F]' : ''}`}
  >
    <span>{label}</span>
    {active ? (
      direction === 'desc' ? (
        <ArrowDown className="w-3 h-3 shrink-0" />
      ) : (
        <ArrowUp className="w-3 h-3 shrink-0" />
      )
    ) : (
      <ArrowUpDown className="w-3 h-3 opacity-50 shrink-0" />
    )}
  </button>
);

interface AuditPaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
}

export const AuditPaginationBar: React.FC<AuditPaginationBarProps> = ({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'records',
  pageSizeOptions = [15, 25, 50, 100],
}) => {
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const pageTokens: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [];
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) pageTokens.push(p);
  } else {
    pageTokens.push(1);
    const windowStart = Math.max(2, safePage - 1);
    const windowEnd = Math.min(totalPages - 1, safePage + 1);
    if (windowStart > 2) pageTokens.push('ellipsis-left');
    for (let p = windowStart; p <= windowEnd; p++) pageTokens.push(p);
    if (windowEnd < totalPages - 1) pageTokens.push('ellipsis-right');
    pageTokens.push(totalPages);
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 text-xs text-slate-600 dark:text-slate-300">
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          Showing <strong className="text-slate-900 dark:text-white">{start}–{end}</strong> of{' '}
          <strong className="text-slate-900 dark:text-white">{totalItems}</strong> {itemLabel}
        </span>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Rows:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            aria-label="Rows per page"
            className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40 tabular-nums"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1 self-start sm:self-auto">
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={safePage <= 1}
          aria-label="First page"
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="Previous page"
          className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        <div className="flex items-center gap-1 px-0.5">
          {pageTokens.map((token) =>
            typeof token === 'number' ? (
              <button
                key={token}
                type="button"
                onClick={() => onPageChange(token)}
                className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-bold tabular-nums border cursor-pointer transition-colors ${
                  token === safePage
                    ? 'bg-[#F6821F] border-[#F6821F] text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {token}
              </button>
            ) : (
              <span key={token} className="px-1 text-slate-400 select-none">
                &hellip;
              </span>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="Next page"
          className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold disabled:opacity-40 cursor-pointer"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={safePage >= totalPages}
          aria-label="Last page"
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
