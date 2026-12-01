import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Layers,
  Play,
  Square,
  Trash2,
  FileSpreadsheet,
  FileText,
  Download,
  Copy,
  Check,
  Upload,
  Search,
  AlertCircle,
  CheckCircle2,
  XCircle,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import {
  TaxpayerType,
  BulkItemResult,
  ApiSettings,
  CreditsSummary,
  BulkPricingTier,
} from '../types';
import {
  lookupIdToPin,
  verifyKraPin,
  KraAuthRequiredError,
  KraPaymentRequiredError,
  KraBlockedError,
} from '../services/kraApi';
import { DEFAULT_BULK_TIERS } from '../services/authAndBilling';
import { exportBulkToCsv, exportBulkToExcel, exportBulkToPdf } from '../utils/exportUtils';
import { KraBrandLoader } from './KraBrandLoader';
import { SmartToastItem } from './SmartToast';

interface BulkProcessorProps {
  apiSettings: ApiSettings;
  credits: CreditsSummary | null;
  bulkTiers?: BulkPricingTier[];
  onLogActivity: (entry: {
    mode: 'bulk';
    input: string;
    taxpayerType?: TaxpayerType;
    success: boolean;
    resultTitle?: string;
    resultDetail?: string;
  }) => void;
  onUpdateBulkCount: (count: number) => void;
  onCreditsUpdated: (credits: CreditsSummary) => void;
  onRequireAuth: () => void;
  onRequirePayment: (
    credits?: CreditsSummary,
    bulkTierId?: BulkPricingTier['id'],
    recommendedSingleChecks?: number
  ) => void;
  onNotify: (toast: Omit<SmartToastItem, 'id'>) => void;
}

const KRA_PIN_PATTERN = /^[AP]\d{9}[A-Z]$/i;

function splitCsvRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseUploadedBulkFile(content: string): { entries: string[]; detectedPinCount: number } {
  const cleanContent = content.replace(/^\uFEFF/, '');
  const rawLines = cleanContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    return { entries: [], detectedPinCount: 0 };
  }

  // Detect delimiter from first few lines
  const sample = rawLines.slice(0, 5).join('\n');
  const delimiter = sample.includes('\t')
    ? '\t'
    : sample.includes(';')
    ? ';'
    : sample.includes(',')
    ? ','
    : '';

  const rows = rawLines.map((line) =>
    delimiter ? splitCsvRow(line, delimiter) : [line.replace(/^["']|["']$/g, '').trim()]
  );

  // Detect header column if present
  const headerRegex =
    /^(id|id[\s_-]*no|id[\s_-]*number|national[\s_-]*id|alien[\s_-]*id|passport|reg[\s_-]*no|registration|taxpayer[\s_-]*id|kra[\s_-]*pin|pin|document)$/i;
  let targetCol = 0;
  let startRow = 0;

  if (rows[0].length >= 1) {
    const matchedCol = rows[0].findIndex((cell) => headerRegex.test(cell.replace(/["']/g, '').trim()));
    if (matchedCol !== -1) {
      targetCol = matchedCol;
      startRow = 1;
    } else {
      // Skip generic non-data header row like "Name,Number"
      const firstCell = rows[0][0].replace(/["']/g, '').trim().toLowerCase();
      if (/^(name|taxpayer|customer|serial|no\.?|#)$/.test(firstCell)) {
        startRow = 1;
        if (rows[0].length > 1 && rows[1]) {
          targetCol = 1;
        }
      } else if (
        rows[0].length > 1 &&
        /^\d{1,3}$/.test(rows[0][0]) &&
        rows[0][1] &&
        rows[0][1].length >= 5
      ) {
        // Likely "1, 28941052" serial index in col 0
        targetCol = 1;
      }
    }
  }

  const seen = new Set<string>();
  const entries: string[] = [];
  let detectedPinCount = 0;

  for (let r = startRow; r < rows.length; r++) {
    const rawVal = (rows[r][targetCol] ?? rows[r][0] ?? '').replace(/["']/g, '').trim();
    if (!rawVal) continue;
    // Skip accidental repeated header strings
    if (headerRegex.test(rawVal)) continue;

    const normalized = KRA_PIN_PATTERN.test(rawVal) ? rawVal.toUpperCase() : rawVal;
    const dedupKey = normalized.toUpperCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    entries.push(normalized);
    if (KRA_PIN_PATTERN.test(normalized)) {
      detectedPinCount++;
    }
  }

  return { entries, detectedPinCount };
}

export const BulkProcessor: React.FC<BulkProcessorProps> = ({
  apiSettings,
  credits,
  bulkTiers,
  onLogActivity,
  onUpdateBulkCount,
  onCreditsUpdated,
  onRequireAuth,
  onRequirePayment,
  onNotify,
}) => {
  const tiers = bulkTiers && bulkTiers.length > 0 ? bulkTiers : DEFAULT_BULK_TIERS;

  const [bulkMode, setBulkMode] = useState<'id' | 'pin'>('id');
  const [inputText, setInputText] = useState<string>('');
  const [taxpayerType, setTaxpayerType] = useState<TaxpayerType>('KE');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isStopping, setIsStopping] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number; currentId: string }>({
    current: 0,
    total: 0,
    currentId: '',
  });
  const [results, setResults] = useState<BulkItemResult[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'success' | 'failed'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedAll, setCopiedAll] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  const isCancelledRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const hasAutoScrolledRef = useRef<boolean>(false);

  const { uniqueIds, duplicateCount, pinLikeCount } = useMemo(() => {
    const rawTokens = inputText
      .split(/[\r\n,;]+/)
      .map((l) => l.replace(/^["']|["']$/g, '').trim())
      .filter(Boolean);

    const seen = new Set<string>();
    const unique: string[] = [];
    let dupes = 0;
    let pins = 0;

    for (const token of rawTokens) {
      const normalized = bulkMode === 'pin' || KRA_PIN_PATTERN.test(token) ? token.toUpperCase() : token;
      const key = normalized.toUpperCase();
      if (seen.has(key)) {
        dupes++;
        continue;
      }
      seen.add(key);
      unique.push(normalized);
      if (KRA_PIN_PATTERN.test(normalized)) {
        pins++;
      }
    }
    return { uniqueIds: unique, duplicateCount: dupes, pinLikeCount: pins };
  }, [inputText, bulkMode]);

  const completedMap = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      if ((r.mode || 'id') === bulkMode && (bulkMode === 'pin' || r.taxpayerType === taxpayerType)) {
        set.add(r.id.toUpperCase());
      }
    }
    return set;
  }, [results, bulkMode, taxpayerType]);

  const pendingIds = useMemo(
    () => uniqueIds.filter((id) => !completedMap.has(id.toUpperCase())),
    [uniqueIds, completedMap]
  );

  const canResume = results.length > 0 && pendingIds.length > 0 && pendingIds.length < uniqueIds.length;
  const checksNeeded = canResume ? pendingIds.length : uniqueIds.length;

  const matchingTier =
    tiers.find((t) => checksNeeded >= t.minIds && checksNeeded <= t.maxIds) ||
    (checksNeeded > 1000 ? tiers[tiers.length - 1] : null);

  // Recommend 15-check Cyber Pack (KSh 100) for 10-15 items instead of forcing 50-check tier (KSh 250)
  const cyberPackRecommended = checksNeeded >= 10 && checksNeeded <= 15;

  useEffect(() => {
    if (results.length > 0 && !hasAutoScrolledRef.current && resultsRef.current) {
      hasAutoScrolledRef.current = true;
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (results.length === 0) {
      hasAutoScrolledRef.current = false;
    }
  }, [results.length]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const runBatch = async (itemsToRun: string[], appendToExisting: boolean) => {
    setNotice(null);
    if (uniqueIds.length === 0) {
      setNotice(
        bulkMode === 'pin'
          ? 'Please enter at least one KRA PIN (one per line or comma-separated).'
          : 'Please enter at least one ID or document number (one per line or comma-separated).'
      );
      return;
    }

    if (uniqueIds.length > 1000) {
      setNotice('Maximum 1,000 unique items per batch.');
      return;
    }

    if (!credits) {
      if (checksNeeded > 15 && matchingTier) {
        setNotice(
          `You have ${checksNeeded} items queued. Buy the ${matchingTier.label} pack (KSh ${matchingTier.amountKes.toLocaleString()}) — new accounts also unlock +10 free checks on first purchase from KSh 50.`
        );
        onRequirePayment(undefined, matchingTier.id);
      } else if (cyberPackRecommended) {
        setNotice(
          `You have ${checksNeeded} items queued. Buy the 15-Check Cyber Pack (KSh 100) — new accounts also unlock +10 free checks on first purchase from KSh 50.`
        );
        onRequirePayment(undefined, undefined, 15);
      } else {
        setNotice(
          'Please login or top up from KSh 20 via M-Pesa (first purchase from KSh 50 unlocks +10 free checks for new accounts).'
        );
        onRequireAuth();
      }
      return;
    }

    if (!credits.isUnlimited && credits.totalRemaining <= 0) {
      setNotice('Your check balance is 0. Choose a package below to pay via Paystack.');
      if (cyberPackRecommended) {
        onRequirePayment(credits, undefined, 15);
      } else if (matchingTier) {
        onRequirePayment(credits, matchingTier.id);
      } else {
        onRequirePayment(credits, undefined, checksNeeded <= 6 ? 6 : 2);
      }
      return;
    }

    const baseResults: BulkItemResult[] = appendToExisting ? [...results] : [];
    if (!appendToExisting) {
      setResults([]);
    }

    setIsProcessing(true);
    setIsStopping(false);
    isCancelledRef.current = false;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setProgress({
      current: 0,
      total: itemsToRun.length,
      currentId: itemsToRun[0] || '',
    });

    const workingResults: BulkItemResult[] = [...baseResults];
    let runProcessedCount = 0;
    let runSuccessCount = 0;
    let stoppedEarly = false;

    for (let i = 0; i < itemsToRun.length; i++) {
      if (isCancelledRef.current || controller.signal.aborted) {
        stoppedEarly = true;
        break;
      }

      const entry = itemsToRun[i];
      setProgress({ current: i + 1, total: itemsToRun.length, currentId: entry });

      try {
        if (bulkMode === 'pin') {
          const res = await verifyKraPin(entry, apiSettings, controller.signal);
          if (res._credits) {
            onCreditsUpdated(res._credits);
          }

          const isInvalid = Boolean(
            res.ErrorCode ||
              (res.StatusOfPIN && res.StatusOfPIN.toLowerCase().includes('invalid')) ||
              !res.Name
          );

          if (!isInvalid) {
            runSuccessCount++;
            workingResults.push({
              id: entry,
              mode: 'pin',
              taxpayerType: 'KE',
              success: true,
              pin: res.KRAPIN || entry,
              name: res.Name || 'Verified Taxpayer',
              status: res.StatusOfPIN || 'Active',
              obligations: res.Obligations || [],
              timestamp: new Date().toLocaleString('en-GB', {
                year: 'numeric',
                month: 'short',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              }),
            });
          } else {
            workingResults.push({
              id: entry,
              mode: 'pin',
              taxpayerType: 'KE',
              success: false,
              pin: entry,
              name: '',
              status: res.StatusOfPIN || 'Invalid',
              error: res.Message || 'Invalid or unregistered KRA PIN',
              timestamp: new Date().toLocaleString('en-GB', {
                year: 'numeric',
                month: 'short',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              }),
            });
          }
        } else {
          const res = await lookupIdToPin(entry, taxpayerType, apiSettings, controller.signal);
          if (res._credits) {
            onCreditsUpdated(res._credits);
          }

          if (res.TaxpayerPIN) {
            runSuccessCount++;
            workingResults.push({
              id: entry,
              mode: 'id',
              taxpayerType,
              success: true,
              pin: res.TaxpayerPIN,
              name: res.TaxpayerName || 'Verified Taxpayer',
              status: res.Status || 'Active',
              timestamp: new Date().toLocaleString('en-GB', {
                year: 'numeric',
                month: 'short',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              }),
            });
          } else {
            workingResults.push({
              id: entry,
              mode: 'id',
              taxpayerType,
              success: false,
              pin: '',
              name: '',
              status: 'Not Found',
              error: res.ErrorMessage || 'ID record not found',
              timestamp: new Date().toLocaleString('en-GB', {
                year: 'numeric',
                month: 'short',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              }),
            });
          }
        }
        runProcessedCount++;
      } catch (err: any) {
        if (err?.name === 'AbortError' || isCancelledRef.current) {
          stoppedEarly = true;
          break;
        }
        if (err instanceof KraBlockedError || err?.code === 'USER_BLOCKED' || err?.status === 403) {
          setNotice(err.message);
          onNotify({ type: 'error', title: 'Account Suspended', message: err.message });
          stoppedEarly = true;
          break;
        }
        if (err instanceof KraAuthRequiredError) {
          setNotice(err.message);
          onRequireAuth();
          stoppedEarly = true;
          break;
        }
        if (err instanceof KraPaymentRequiredError) {
          const remainingCount = itemsToRun.length - i;
          setNotice(
            `Batch paused with ${remainingCount} item(s) remaining. Top up via Paystack, then click "Resume Remaining" so you aren't re-charged for completed checks.`
          );
          if (remainingCount >= 10 && remainingCount <= 15) {
            onRequirePayment(err.credits, undefined, 15);
          } else {
            const remTier =
              tiers.find((t) => remainingCount >= t.minIds && remainingCount <= t.maxIds) ||
              matchingTier;
            onRequirePayment(err.credits, remTier?.id, remainingCount <= 6 ? 6 : 2);
          }
          stoppedEarly = true;
          break;
        }

        runProcessedCount++;
        workingResults.push({
          id: entry,
          mode: bulkMode,
          taxpayerType,
          success: false,
          pin: bulkMode === 'pin' ? entry : '',
          name: '',
          error: err.message || 'Network lookup error',
          timestamp: new Date().toLocaleString('en-GB', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }),
        });
      }

      setResults([...workingResults]);
      onUpdateBulkCount(workingResults.length);

      if (!isCancelledRef.current) {
        await new Promise((r) => setTimeout(r, 25));
      }
    }

    abortControllerRef.current = null;
    setIsProcessing(false);
    setIsStopping(false);

    if (runProcessedCount > 0) {
      const totalSuccess = workingResults.filter((r) => r.success).length;
      const totalFail = workingResults.length - totalSuccess;
      const samplePins = workingResults
        .filter((r) => r.success && r.pin)
        .slice(0, 3)
        .map((r) => `${r.name} (${r.pin})`)
        .join(', ');

      onLogActivity({
        mode: 'bulk',
        input: `${runProcessedCount} ${bulkMode === 'pin' ? 'PINs' : `IDs (${taxpayerType})`}`,
        taxpayerType,
        success: runSuccessCount > 0,
        resultTitle: `Bulk ${bulkMode === 'pin' ? 'PIN Verify' : 'Check'}: ${totalSuccess} Found, ${totalFail} Failed`,
        resultDetail: samplePins
          ? `${samplePins}${totalSuccess > 3 ? ` +${totalSuccess - 3} more` : ''}`
          : 'No valid records matched',
      });

      onNotify({
        type: stoppedEarly ? 'info' : runSuccessCount > 0 ? 'success' : 'error',
        title: stoppedEarly ? 'Bulk Batch Paused' : 'Bulk Verification Complete',
        badge: `${totalSuccess}/${workingResults.length} Verified`,
        message: stoppedEarly
          ? `Saved ${workingResults.length} processed result(s). Click Resume Remaining to continue.`
          : `${totalSuccess} verified, ${totalFail} failed. View results below or export CSV.`,
      });
    }
  };

  const handleStopBulk = () => {
    isCancelledRef.current = true;
    setIsStopping(true);
    abortControllerRef.current?.abort();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      const { entries, detectedPinCount } = parseUploadedBulkFile(content);
      if (entries.length === 0) {
        setNotice('No valid IDs or KRA PINs found in the uploaded file.');
        return;
      }

      setNotice(null);
      setInputText(entries.join('\n'));
      if (detectedPinCount > entries.length / 2 && bulkMode !== 'pin') {
        setBulkMode('pin');
        onNotify({
          type: 'info',
          title: 'Switched to Bulk PIN Verify',
          message: `Loaded ${entries.length} unique KRA PIN(s) from ${file.name}.`,
        });
      } else {
        onNotify({
          type: 'success',
          title: 'File Loaded',
          message: `Loaded ${entries.length} unique item(s) from ${file.name}.`,
        });
      }
    };
    reader.readAsText(file);
  };

  const handleClear = () => {
    setInputText('');
    setResults([]);
    setNotice(null);
    onUpdateBulkCount(0);
    setProgress({ current: 0, total: 0, currentId: '' });
  };

  const handleExportExcel = () => {
    if (results.length === 0) return;
    exportBulkToExcel(results);
  };

  const handleExportCsv = () => {
    if (results.length === 0) return;
    exportBulkToCsv(results);
  };

  const handleExportPdf = () => {
    if (results.length === 0) return;
    void exportBulkToPdf(results);
  };

  const handleCopyAllPins = () => {
    const validPins = results
      .filter((r) => r.success && r.pin)
      .map((r) =>
        r.obligations?.length
          ? `${r.id}\t${r.pin}\t${r.name}\t${r.status || 'Active'}\t${r.obligations.join(', ')}`
          : `${r.id}\t${r.pin}\t${r.name}\t${r.status || 'Active'}`
      )
      .join('\n');
    if (!validPins) return;
    navigator.clipboard.writeText(validPins);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
    onNotify({
      type: 'info',
      title: 'Bulk Results Copied',
      message: 'Verified KRA PINs copied to clipboard.',
    });
  };

  const indexedResults = results.map((item, originalIndex) => ({ item, originalIndex }));

  const filteredResults = indexedResults.filter(({ item: r }) => {
    if (filterMode === 'success' && !r.success) return false;
    if (filterMode === 'failed' && r.success) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        r.id.toLowerCase().includes(q) ||
        r.pin.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.obligations && r.obligations.some((o) => o.toLowerCase().includes(q))) ||
        (r.error && r.error.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const successCount = results.filter((r) => r.success).length;
  const failCount = results.length - successCount;
  const percentage = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
  const needsMoreCredits =
    checksNeeded > 0 && !credits?.isUnlimited && (!credits || credits.totalRemaining < checksNeeded);

  return (
    <div className="space-y-4">
      <KraBrandLoader
        open={isProcessing}
        statusText={
          isStopping
            ? 'Stopping batch cleanly...'
            : `Querying KRA for ${bulkMode === 'pin' ? 'PIN' : 'ID'} ${progress.currentId || '...'} (${progress.current} of ${progress.total}) · ${successCount} verified, ${failCount} failed`
        }
        progressPercent={percentage}
        onCancel={handleStopBulk}
        cancelLabel={isStopping ? 'Stopping...' : 'Stop Batch'}
      />

      {/* Bulk Setup & Pricing Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#F6821F]" />
              <span>Bulk KRA PIN &amp; ID Processor</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Lookup up to 1,000 IDs or verify KRA PINs in bulk — resume paused batches without re-charging and export to CSV.
            </p>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-bold px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV / TXT</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>

        {/* Bulk Processing Pricing Tiers */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Bulk Processing Packages (Tap to Buy)
            </span>
            {cyberPackRecommended ? (
              <span className="text-[11px] font-bold text-[#0BA4DB]">
                Tip: 15-Check Cyber Pack (KSh 100) covers {checksNeeded} IDs, or pick 50 checks (KSh 250)
              </span>
            ) : (
              matchingTier && (
                <span className="text-[11px] font-bold text-[#F6821F]">
                  Batch matches: {matchingTier.checksGranted.toLocaleString()} Checks (KSh {matchingTier.amountKes.toLocaleString()})
                </span>
              )
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {tiers.map((tier) => {
              const isMatched = !cyberPackRecommended && matchingTier?.id === tier.id;
              const perCheck = (tier.amountKes / tier.checksGranted)
                .toFixed(2)
                .replace(/\.00$/, '');
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => onRequirePayment(credits || undefined, tier.id)}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    isMatched
                      ? 'border-[#F6821F] bg-orange-50/70 dark:bg-orange-950/30 ring-1 ring-[#F6821F]/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 hover:border-[#F6821F]/60'
                  }`}
                >
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {tier.checksGranted.toLocaleString()} Checks &middot; {tier.label}
                  </div>
                  <div className="text-sm font-black text-[#F6821F] tabular-nums">
                    KSh {tier.amountKes.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    KSh {perCheck}/check
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bulk Mode, Taxpayer Category & Counter */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Bulk Action Mode
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setBulkMode('id')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  bulkMode === 'id'
                    ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                ID to KRA PIN
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setBulkMode('pin')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  bulkMode === 'pin'
                    ? 'bg-white dark:bg-slate-900 text-[#F6821F] shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Verify KRA PINs
              </button>
            </div>
          </div>

          {bulkMode === 'id' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Batch Taxpayer Category
              </label>
              <select
                value={taxpayerType}
                disabled={isProcessing}
                onChange={(e) => setTaxpayerType(e.target.value as TaxpayerType)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              >
                <option value="KE">Kenyan Resident (KE)</option>
                <option value="NKE">Non-Kenyan Resident (NKE)</option>
                <option value="NKENR">Non-Resident Alien (NKENR)</option>
                <option value="COMP">Company / Corporation (COMP)</option>
              </select>
            </div>
          ) : (
            <div className="flex items-end">
              <div className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Verifies active status, taxpayer name &amp; iTax obligations.
              </div>
            </div>
          )}

          <div className="flex items-end justify-between sm:justify-end">
            <div className="text-right text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              <div>
                {uniqueIds.length} unique {bulkMode === 'pin' ? 'PIN' : 'ID'}
                {uniqueIds.length === 1 ? '' : 's'}
                {credits
                  ? credits.isUnlimited
                    ? ' · Unlimited Admin'
                    : ` · ${credits.totalRemaining} balance`
                  : ''}
              </div>
              {duplicateCount > 0 && (
                <div className="text-[11px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                  {duplicateCount} duplicate{duplicateCount === 1 ? '' : 's'} auto-skipped
                </div>
              )}
            </div>
          </div>
        </div>

        {bulkMode === 'id' && pinLikeCount > 0 && pinLikeCount >= Math.ceil(uniqueIds.length / 2) && (
          <div className="px-3.5 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-sky-900 dark:text-sky-200 font-medium">
              Detected {pinLikeCount} KRA PIN format{pinLikeCount === 1 ? '' : 's'} (e.g. A012345678Z).
            </span>
            <button
              type="button"
              onClick={() => setBulkMode('pin')}
              className="px-3 py-1 rounded-lg bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold text-[11px] cursor-pointer"
            >
              Switch to Verify KRA PINs Mode
            </button>
          </div>
        )}

        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isProcessing}
          rows={5}
          placeholder={
            bulkMode === 'pin'
              ? `A012345678Z\nP051234567X\nA009876543B`
              : taxpayerType === 'COMP'
              ? `CPR/2021/12345\nPVT-XY12345\nC.98765`
              : `28941052\n31478905\n24890123\n33902145`
          }
          className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
        />

        {isProcessing && (
          <div className="p-3.5 rounded-xl bg-orange-50/70 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/50">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
              <span className="text-[#F6821F]">
                Checking {bulkMode === 'pin' ? 'PIN' : 'ID'}:{' '}
                <strong className="font-mono">{progress.currentId}</strong>
              </span>
              <span className="tabular-nums">
                {progress.current} / {progress.total} ({percentage}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#F6821F] transition-all duration-200 rounded-full"
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {!isProcessing ? (
            <>
              {canResume ? (
                <>
                  <button
                    type="button"
                    onClick={() => runBatch(pendingIds, true)}
                    id="resume-bulk-check-btn"
                    className="flex-1 sm:flex-initial min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Resume Remaining ({pendingIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runBatch(uniqueIds, false)}
                    className="min-h-[46px] py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Re-run All ({uniqueIds.length})</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => runBatch(uniqueIds, false)}
                  disabled={uniqueIds.length === 0}
                  id="start-bulk-check-btn"
                  className="flex-1 sm:flex-initial min-h-[46px] py-3 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    Start Bulk {bulkMode === 'pin' ? 'PIN Verify' : 'Check'}
                    {uniqueIds.length > 0 ? ` (${uniqueIds.length})` : ''}
                  </span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={handleStopBulk}
              disabled={isStopping}
              className="flex-1 sm:flex-initial min-h-[46px] py-3 px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>{isStopping ? 'Stopping...' : 'Stop'}</span>
            </button>
          )}

          {needsMoreCredits && (
            <button
              type="button"
              onClick={() => {
                if (cyberPackRecommended) {
                  onRequirePayment(credits || undefined, undefined, 15);
                } else if (matchingTier) {
                  onRequirePayment(credits || undefined, matchingTier.id);
                } else {
                  onRequirePayment(credits || undefined, undefined, checksNeeded <= 6 ? 6 : 2);
                }
              }}
              className="min-h-[46px] py-2.5 px-4 rounded-xl bg-[#0BA4DB] hover:bg-[#098EC0] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {cyberPackRecommended
                  ? 'Buy 15 Checks (KSh 100)'
                  : matchingTier
                  ? `Pay KSh ${matchingTier.amountKes.toLocaleString()} (${matchingTier.checksGranted} Checks)`
                  : checksNeeded <= 2
                  ? 'Buy 2 Checks (KSh 20)'
                  : 'Buy 6 Checks (KSh 50)'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleClear}
            disabled={isProcessing}
            className="min-h-[46px] py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear</span>
          </button>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-200 flex items-start gap-2 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div>{notice}</div>
          </div>
        )}
      </div>

      {/* Results List & CSV Export */}
      {results.length > 0 && (
        <div
          ref={resultsRef}
          className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums">
              <span className="text-slate-700 dark:text-slate-200">Total: {results.length}</span>
              <span className="text-slate-300 dark:text-slate-700">&middot;</span>
              <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified: {successCount}
              </span>
              <span className="text-slate-300 dark:text-slate-700">&middot;</span>
              <span className="text-red-600 dark:text-red-400 inline-flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5" />
                Failed: {failCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAllPins}
                className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedAll ? 'Copied' : 'Copy All'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                id="export-bulk-excel-btn"
                className="py-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                id="export-bulk-pdf-btn"
                className="py-2 px-3.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Export PDF</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                id="export-bulk-csv-btn"
                className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by ID, PIN, name, or obligation..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#F6821F]"
              />
            </div>

            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold w-fit">
              {(['all', 'success', 'failed'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`px-3 py-1 rounded-md capitalize cursor-pointer ${
                    filterMode === mode
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2 max-h-[440px] overflow-y-auto">
            {filteredResults.map(({ item, originalIndex }) => (
              <div
                key={`${item.id}-${originalIndex}`}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    #{originalIndex + 1} · {item.mode === 'pin' ? 'PIN' : 'ID'} {item.id}
                  </span>
                  <span
                    className={`font-bold ${
                      item.success
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {item.success ? item.status || 'Active' : 'Failed'}
                  </span>
                </div>
                {item.success ? (
                  <>
                    <div className="font-mono font-black text-sm text-[#F6821F]">{item.pin}</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{item.name}</div>
                    {item.obligations && item.obligations.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Obligations: {item.obligations.join(', ')}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-red-600 dark:text-red-400">{item.error || 'Not found'}</div>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-[460px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold sticky top-0 z-10">
                <tr>
                  <th className="p-3">#</th>
                  <th className="p-3">Input ID / PIN</th>
                  <th className="p-3">KRA PIN</th>
                  <th className="p-3">PIN Status</th>
                  <th className="p-3">Taxpayer Name</th>
                  <th className="p-3">Obligations / Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium">
                {filteredResults.map(({ item, originalIndex }) => (
                  <tr
                    key={`${item.id}-${originalIndex}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="p-3 text-slate-400 font-mono tabular-nums">{originalIndex + 1}</td>
                    <td className="p-3 font-mono font-bold text-slate-900 dark:text-white">
                      {item.id}
                    </td>
                    <td className="p-3 font-mono font-bold text-[#F6821F]">
                      {item.pin || '—'}
                    </td>
                    <td className="p-3">
                      {item.success ? (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {item.status || 'Active'}
                        </span>
                      ) : (
                        <span className="font-bold text-red-600 dark:text-red-400">Failed</span>
                      )}
                    </td>
                    <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">
                      {item.name || '—'}
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-400">
                      {item.error ? (
                        <span className="text-red-600 dark:text-red-400">{item.error}</span>
                      ) : item.obligations?.length ? (
                        item.obligations.join(', ')
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
