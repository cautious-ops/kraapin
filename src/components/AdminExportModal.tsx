import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ExportColumnDef,
  ExportFormat,
  PdfSummaryMetric,
  exportCustomDataset,
} from '../utils/exportUtils';
import { matchesAuditDateRange, toLocalDateInputValue } from './AuditControls';

export interface ExportPresetOption<T> {
  id: string;
  label: string;
  description?: string;
  suggestedTitle?: string;
  source?: 'all' | 'tableFiltered' | 'currentPage';
  predicate?: (row: T) => boolean;
}

export interface AdminExportConfig<T> {
  datasetLabel: string;
  defaultTitle: string;
  filenamePrefix: string;
  sheetName: string;
  allRows: T[];
  tableFilteredRows: T[];
  currentPageRows: T[];
  presets: ExportPresetOption<T>[];
  initialPresetId?: string;
  initialFormat?: ExportFormat;
  initialFromDate?: string;
  initialToDate?: string;
  initialSearch?: string;
  getRowTimestampMs: (row: T) => number;
  getRowSearchText: (row: T) => string;
  getRowAmountKes?: (row: T) => number;
  columns: ExportColumnDef<T>[];
  buildSummaryMetrics: (rows: T[]) => PdfSummaryMetric[];
}

interface AdminExportModalProps<T> {
  config: AdminExportConfig<T> | null;
  onClose: () => void;
  onExportSuccess?: (info: { format: ExportFormat; count: number; title: string }) => void;
}

export function AdminExportModal<T>({
  config,
  onClose,
  onExportSuccess,
}: AdminExportModalProps<T>) {
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [presetId, setPresetId] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [minAmount, setMinAmount] = useState<string>('');
  const [maxAmount, setMaxAmount] = useState<string>('');
  const [rowLimitMode, setRowLimitMode] = useState<'all' | 'custom'>('all');
  const [customLimit, setCustomLimit] = useState<string>('100');
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [auditNote, setAuditNote] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  useEffect(() => {
    if (!config) return;
    const defaultPreset =
      config.presets.find((p) => p.id === config.initialPresetId) || config.presets[0];
    setFormat(config.initialFormat || 'pdf');
    setPresetId(defaultPreset?.id || 'table');
    setFromDate(config.initialFromDate || '');
    setToDate(config.initialToDate || '');
    setKeyword(config.initialSearch || '');
    setMinAmount('');
    setMaxAmount('');
    setRowLimitMode('all');
    setCustomLimit('100');
    setSelectedColumns(
      config.columns
        .filter((c) => c.defaultSelected !== false)
        .map((c) => c.key)
    );
    setCustomTitle(defaultPreset?.suggestedTitle || config.defaultTitle);
    setAuditNote('');
  }, [config]);

  useEffect(() => {
    if (!config) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [config, onClose]);

  const activePreset = useMemo(() => {
    if (!config) return undefined;
    return config.presets.find((p) => p.id === presetId) || config.presets[0];
  }, [config, presetId]);

  const matchedRows = useMemo(() => {
    if (!config || !activePreset) return [];
    const base =
      activePreset.source === 'currentPage'
        ? config.currentPageRows
        : activePreset.source === 'tableFiltered'
        ? config.tableFilteredRows
        : config.allRows;

    const q = keyword.trim().toLowerCase();
    const minVal = minAmount.trim() !== '' ? Number(minAmount) : null;
    const maxVal = maxAmount.trim() !== '' ? Number(maxAmount) : null;

    const filtered = base.filter((row) => {
      if (activePreset.predicate && !activePreset.predicate(row)) {
        return false;
      }
      if (fromDate || toDate) {
        const tsMs = config.getRowTimestampMs(row);
        if (!matchesAuditDateRange(tsMs, fromDate, toDate)) return false;
      }
      if (q && !config.getRowSearchText(row).toLowerCase().includes(q)) {
        return false;
      }
      if (config.getRowAmountKes) {
        const amt = config.getRowAmountKes(row);
        if (minVal !== null && Number.isFinite(minVal) && amt < minVal) return false;
        if (maxVal !== null && Number.isFinite(maxVal) && amt > maxVal) return false;
      }
      return true;
    });

    if (rowLimitMode === 'custom') {
      const cap = Math.max(1, Math.floor(Number(customLimit) || 100));
      return filtered.slice(0, cap);
    }
    return filtered;
  }, [
    config,
    activePreset,
    fromDate,
    toDate,
    keyword,
    minAmount,
    maxAmount,
    rowLimitMode,
    customLimit,
  ]);

  if (!config) return null;

  const activeColumns = config.columns.filter((c) => selectedColumns.includes(c.key));
  const totalAmountKes = config.getRowAmountKes
    ? matchedRows.reduce((sum, r) => sum + (config.getRowAmountKes?.(r) || 0), 0)
    : null;

  const applyPreset = (preset: ExportPresetOption<T>) => {
    setPresetId(preset.id);
    if (preset.suggestedTitle) {
      setCustomTitle(preset.suggestedTitle);
    } else {
      setCustomTitle(config.defaultTitle);
    }
  };

  const applyQuickDays = (daysBack: number | null) => {
    if (daysBack === null) {
      setFromDate('');
      setToDate('');
      return;
    }
    const today = new Date();
    const start = new Date();
    start.setDate(today.getDate() - daysBack);
    setFromDate(toLocalDateInputValue(start));
    setToDate(toLocalDateInputValue(today));
  };

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 1) return prev; // Keep at least 1 column
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleDownload = async () => {
    if (!matchedRows.length || !activeColumns.length) return;
    setExporting(true);
    try {
      const scopeParts: string[] = [];
      if (activePreset) scopeParts.push(activePreset.label);
      if (fromDate || toDate) {
        scopeParts.push(`Date: ${fromDate || '...'} to ${toDate || '...'}`);
      }
      if (keyword.trim()) scopeParts.push(`Search: "${keyword.trim()}"`);
      if (minAmount.trim() || maxAmount.trim()) {
        scopeParts.push(`KES ${minAmount.trim() || '0'} - ${maxAmount.trim() || 'Any'}`);
      }
      if (rowLimitMode === 'custom') {
        scopeParts.push(`Limit: Top ${Math.max(1, Math.floor(Number(customLimit) || 100))}`);
      }
      if (auditNote.trim()) {
        scopeParts.push(`Note: ${auditNote.trim()}`);
      }

      const finalTitle = customTitle.trim() || config.defaultTitle;
      const slugPreset = (activePreset?.id || 'custom').replace(/[^a-z0-9_-]/gi, '_');

      await exportCustomDataset({
        format,
        filenamePrefix: `${config.filenamePrefix}_${slugPreset}`,
        sheetName: config.sheetName,
        title: finalTitle,
        subtitle: `Generated: ${new Date().toLocaleString()} | Exported Records: ${matchedRows.length} | Verified by Mwash Cyber`,
        filterSummary: scopeParts.join(' | '),
        summaryMetrics: config.buildSummaryMetrics(matchedRows),
        columns: activeColumns,
        rows: matchedRows,
      });

      onExportSuccess?.({
        format,
        count: matchedRows.length,
        title: finalTitle,
      });
      onClose();
    } finally {
      setExporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-export-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-[#F6821F] shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="admin-export-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate"
              >
                Export Options — {config.datasetLabel}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Choose a preset (e.g. completed only), custom filters, columns, and PDF / Excel / CSV format.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close export options"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {/* 1. Export Format */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Output Format
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'pdf' as ExportFormat,
                    label: 'Styled PDF',
                    sub: 'Branded with Logo',
                    icon: FileText,
                  },
                  {
                    id: 'xlsx' as ExportFormat,
                    label: 'Excel (.xlsx)',
                    sub: 'Styled Workbook',
                    icon: FileSpreadsheet,
                  },
                  {
                    id: 'csv' as ExportFormat,
                    label: 'CSV (.csv)',
                    sub: 'Raw Spreadsheet',
                    icon: Download,
                  },
                ]
              ).map((opt) => {
                const Icon = opt.icon;
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#F6821F] bg-orange-50/70 dark:bg-orange-950/30 ring-1 ring-[#F6821F]/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Icon
                        className={`w-4 h-4 ${
                          active ? 'text-[#F6821F]' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      {active && <Check className="w-3.5 h-3.5 text-[#F6821F]" />}
                    </div>
                    <div className="font-extrabold text-slate-900 dark:text-white mt-1.5">
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Export Preset / Scope */}
          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Filter className="w-3.5 h-3.5 text-[#F6821F]" />
              <span>2. Quick Filter Preset</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {config.presets.map((preset) => {
                const active = preset.id === activePreset?.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    title={preset.description}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F6821F] border-[#F6821F] text-white shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#F6821F]/60'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            {activePreset?.description && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activePreset.description}
              </p>
            )}
          </div>

          {/* 3. Custom Date Range, Search, Amount & Row Cap */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-[#F6821F]" />
                <span>3. Custom Filters (Optional)</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyQuickDays(0)}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDays(6)}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  7D
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDays(29)}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  30D
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDays(null)}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer"
                >
                  All Time
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  From Date
                </span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  To Date
                </span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Keyword / Email / PIN Filter
                </span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="Optional keyword filter..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                  />
                </div>
              </label>

              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Row Limit
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={rowLimitMode}
                    onChange={(e) => setRowLimitMode(e.target.value as 'all' | 'custom')}
                    className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
                  >
                    <option value="all">All matching rows</option>
                    <option value="custom">Limit to top N rows</option>
                  </select>
                  {rowLimitMode === 'custom' && (
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={customLimit}
                      onChange={(e) => setCustomLimit(e.target.value)}
                      className="w-24 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40 tabular-nums"
                    />
                  )}
                </div>
              </div>
            </div>

            {config.getRowAmountKes && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Min Amount (KSh)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={minAmount}
                    onChange={(e) => setMinAmount(e.target.value)}
                    placeholder="e.g. 100"
                    className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40 tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Max Amount (KSh)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={maxAmount}
                    onChange={(e) => setMaxAmount(e.target.value)}
                    placeholder="e.g. 5000"
                    className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40 tabular-nums"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 4. Columns Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                4. Columns to Include ({activeColumns.length}/{config.columns.length})
              </span>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedColumns(config.columns.map((c) => c.key))}
                  className="text-[#F6821F] hover:underline cursor-pointer"
                >
                  Select All
                </button>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedColumns(
                      config.columns
                        .filter((c) => c.defaultSelected !== false)
                        .map((c) => c.key)
                    )
                  }
                  className="text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  Default Set
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {config.columns.map((col) => {
                const checked = selectedColumns.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-orange-50/50 dark:bg-orange-950/20 border-[#F6821F]/50 text-slate-900 dark:text-white'
                        : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                      className="accent-[#F6821F] rounded cursor-pointer"
                    />
                    <span className="text-[11px] font-semibold truncate">{col.header}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 5. Custom PDF Title & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Report Title
              </span>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={config.defaultTitle}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Audit Note (Optional)
              </span>
              <input
                type="text"
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
                placeholder="e.g. Monthly Paystack reconciliation"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/40"
              />
            </label>
          </div>
        </div>

        {/* Footer Preview & Export CTA */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            Ready to export:{' '}
            <strong className="text-slate-900 dark:text-white">
              {matchedRows.length} record{matchedRows.length === 1 ? '' : 's'}
            </strong>
            {totalAmountKes !== null && (
              <span className="ml-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                · KSh {totalAmountKes.toLocaleString()}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={!matchedRows.length || !activeColumns.length || exporting}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white text-xs font-extrabold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {format === 'pdf' ? (
                <FileText className="w-4 h-4" />
              ) : format === 'xlsx' ? (
                <FileSpreadsheet className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {exporting
                  ? 'Preparing...'
                  : format === 'pdf'
                  ? 'Download Styled PDF'
                  : format === 'xlsx'
                  ? 'Download Excel (.xlsx)'
                  : 'Download CSV'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
