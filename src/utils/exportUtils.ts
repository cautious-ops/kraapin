import {
  ActivityCheckLog,
  AdminUserActivityLog,
  AdminUserSummary,
  BulkItemResult,
  PaymentTransaction,
  ServiceOrderRecord,
  SystemEventRecord,
  VisitorRecord,
} from '../types';

export type CellValue = string | number | boolean | null | undefined;
export type ExportFormat = 'pdf' | 'xlsx' | 'csv';

export interface PdfSummaryMetric {
  label: string;
  value: string;
  accent?: 'orange' | 'emerald' | 'sky' | 'slate';
}

export interface ExportColumnDef<T> {
  key: string;
  header: string;
  weight?: number;
  defaultSelected?: boolean;
  getValue: (row: T) => CellValue;
  getPdfValue?: (row: T) => CellValue;
}

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildFileTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function formatAuditIso(isoOrText?: string | null): string {
  if (!isoOrText) return '';
  const ms = Date.parse(isoOrText);
  if (!Number.isFinite(ms)) return isoOrText;
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatAuditDateTime(
  value?: string | number | Date | null,
  fallback = '-'
): string {
  if (value === null || value === undefined || value === '') return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function downloadCsv(headers: string[], rows: CellValue[][], filename: string): void {
  const csvContent = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerBlobDownload(blob, filename);
}

/* -------------------------------------------------------------------------- */
/* Zero-dependency pure-TypeScript OOXML (.xlsx) workbook generator           */
/* Uses PKZIP STORE (method 0) + CRC-32 + standard OpenXML worksheet styling  */
/* -------------------------------------------------------------------------- */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function encodeXmlText(value: unknown): string {
  // Strip XML 1.0 disallowed control characters except \t, \n, \r
  // eslint-disable-next-line no-control-regex
  const cleaned = String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toExcelColName(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function sanitizeSheetName(name: string): string {
  const stripped = name.replace(/[\\/*?:[\]]/g, ' ').trim() || 'Audit Logs';
  return stripped.slice(0, 31);
}

function buildZipBytes(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const checksum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of localChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  output.set(eocd, cursor);
  return output;
}

function downloadWorkbookAsXlsx(params: {
  filename: string;
  sheetName: string;
  headers: string[];
  rows: CellValue[][];
}): void {
  const { filename, sheetName, headers, rows } = params;
  const safeSheet = sanitizeSheetName(sheetName);
  const colCount = Math.max(1, headers.length);
  const totalRows = 1 + rows.length;
  const lastCol = toExcelColName(colCount - 1);
  const fullRange = `A1:${lastCol}${totalRows}`;

  const colWidths = headers.map((h, colIdx) => {
    let maxLen = h.length + 4;
    const sampleLimit = Math.min(rows.length, 500);
    for (let r = 0; r < sampleLimit; r++) {
      const val = rows[r]?.[colIdx];
      const len = String(val ?? '').length;
      if (len + 3 > maxLen) maxLen = len + 3;
    }
    return Math.min(48, Math.max(12, maxLen));
  });

  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w.toFixed(1)}" customWidth="1"/>`
    )
    .join('');

  const headerCellsXml = headers
    .map((h, colIdx) => {
      const ref = `${toExcelColName(colIdx)}1`;
      return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${encodeXmlText(h)}</t></is></c>`;
    })
    .join('');

  const bodyRowsXml = rows
    .map((row, rowIdx) => {
      const excelRowNum = rowIdx + 2;
      const cellsXml = headers
        .map((_, colIdx) => {
          const ref = `${toExcelColName(colIdx)}${excelRowNum}`;
          const raw = row[colIdx];
          if (typeof raw === 'number' && Number.isFinite(raw)) {
            return `<c r="${ref}" t="n" s="2"><v>${raw}</v></c>`;
          }
          if (typeof raw === 'boolean') {
            return `<c r="${ref}" t="inlineStr" s="0"><is><t>${raw ? 'YES' : 'NO'}</t></is></c>`;
          }
          const text = raw == null ? '' : String(raw);
          return `<c r="${ref}" t="inlineStr" s="0"><is><t xml:space="preserve">${encodeXmlText(text)}</t></is></c>`;
        })
        .join('');
      return `<row r="${excelRowNum}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${encodeXmlText(safeSheet)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="${fullRange}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${colsXml}</cols>
  <sheetData>
    <row r="1" ht="24" customHeight="1">${headerCellsXml}</row>
    ${bodyRowsXml}
  </sheetData>
  <autoFilter ref="${fullRange}"/>
</worksheet>`;

  const encoder = new TextEncoder();
  const zipBytes = buildZipBytes([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ]);

  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
}

/* -------------------------------------------------------------------------- */
/* Domain Exporters (CSV + Excel .xlsx)                                       */
/* -------------------------------------------------------------------------- */

function buildBulkTable(results: BulkItemResult[]): { headers: string[]; rows: CellValue[][] } {
  return {
    headers: [
      'ID / Input',
      'Check Type',
      'Taxpayer Type',
      'Lookup Status',
      'KRA PIN',
      'KRA PIN Status',
      'Taxpayer Name',
      'Tax Obligations',
      'Error Message',
      'Timestamp',
    ],
    rows: results.map((r) => [
      r.id,
      r.mode === 'pin' ? 'PIN Verify' : 'ID Lookup',
      r.mode === 'pin' ? 'PIN' : r.taxpayerType,
      r.success ? 'SUCCESS' : 'FAILED',
      r.pin || '',
      r.status || (r.success ? 'Active' : ''),
      r.name || '',
      (r.obligations || []).join('; '),
      r.error || '',
      r.timestamp,
    ]),
  };
}

export function exportBulkToCsv(results: BulkItemResult[], filename?: string): void {
  const { headers, rows } = buildBulkTable(results);
  downloadCsv(headers, rows, filename || `KRA_Bulk_PIN_Export_${buildFileTimestamp()}.csv`);
}

export function exportBulkToExcel(results: BulkItemResult[], filename?: string): void {
  const { headers, rows } = buildBulkTable(results);
  downloadWorkbookAsXlsx({
    filename: filename || `KRA_Bulk_PIN_Export_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Bulk KRA Results',
    headers,
    rows,
  });
}

function buildActivityLogsTable(logs: ActivityCheckLog[]): { headers: string[]; rows: CellValue[][] } {
  return {
    headers: [
      'Date (ISO / UTC)',
      'Display Time',
      'Tool / Mode',
      'Input Value',
      'Result Status',
      'KRA PIN',
      'Taxpayer Name',
      'PIN Status',
      'Tax Obligations',
      'Details',
      'Log ID',
    ],
    rows: logs.map((l) => [
      formatAuditIso(l.createdAt) || l.timestamp,
      l.timestamp,
      l.mode.toUpperCase(),
      l.input,
      l.success ? 'SUCCESS' : 'FAILED',
      l.pin || '',
      l.taxpayerName || '',
      l.status || '',
      (l.obligations || []).join('; '),
      l.resultDetail || l.resultTitle || '',
      l.id,
    ]),
  };
}

export function exportActivityLogsToCsv(logs: ActivityCheckLog[]): void {
  const { headers, rows } = buildActivityLogsTable(logs);
  downloadCsv(headers, rows, `KRA_Activity_Logs_${buildFileTimestamp()}.csv`);
}

export function exportActivityLogsToExcel(logs: ActivityCheckLog[]): void {
  const { headers, rows } = buildActivityLogsTable(logs);
  downloadWorkbookAsXlsx({
    filename: `KRA_Activity_Logs_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Activity Logs',
    headers,
    rows,
  });
}

function buildSystemEventsTable(events: SystemEventRecord[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Date (UTC)',
      'Local Display Time',
      'Event ID',
      'Customer / Email',
      'Customer Name',
      'Account Type',
      'Visitor ID',
      'Action',
      'Input',
      'Status',
      'Device',
      'IP Address',
      'Detail',
    ],
    rows: events.map((ev) => [
      formatAuditIso(ev.createdAt),
      formatAuditDateTime(ev.createdAt, ev.timestamp),
      ev.id,
      ev.email || '',
      ev.name || 'Anonymous Visitor',
      ev.accountType,
      ev.visitorId,
      ev.action.toUpperCase(),
      ev.input || '',
      ev.status || 'logged',
      ev.deviceType || 'web',
      ev.ip || '',
      ev.detail || '',
    ]),
  };
}

export function exportAdminSystemEventsToCsv(events: SystemEventRecord[]): void {
  const { headers, rows } = buildSystemEventsTable(events);
  downloadCsv(headers, rows, `KRA_System_Events_Audit_${buildFileTimestamp()}.csv`);
}

export function exportAdminSystemEventsToExcel(events: SystemEventRecord[]): void {
  const { headers, rows } = buildSystemEventsTable(events);
  downloadWorkbookAsXlsx({
    filename: `KRA_System_Events_Audit_${buildFileTimestamp()}.xlsx`,
    sheetName: 'System Audit Logs',
    headers,
    rows,
  });
}

function buildAdminVisitorsTable(visitors: VisitorRecord[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Visitor / Account ID',
      'Customer Type',
      'Name',
      'Email',
      'IP Address',
      'Device',
      'Browser / OS',
      'Visits',
      'Checks Attempted',
      'Checks Completed',
      'Last Action',
      'First Seen (UTC)',
      'Last Seen (UTC)',
    ],
    rows: visitors.map((v) => [
      v.visitorId,
      v.accountType,
      v.name || 'Anonymous Visitor',
      v.email || '',
      v.ip || '',
      v.deviceType || '',
      v.userAgent || '',
      v.visitCount,
      v.checksAttempted,
      v.checksCompleted,
      v.lastAction || '',
      formatAuditIso(v.firstSeenAt),
      formatAuditIso(v.lastSeenAt),
    ]),
  };
}

export function exportAdminVisitorsToCsv(visitors: VisitorRecord[]): void {
  const { headers, rows } = buildAdminVisitorsTable(visitors);
  downloadCsv(headers, rows, `KRA_All_Customers_${buildFileTimestamp()}.csv`);
}

export function exportAdminVisitorsToExcel(visitors: VisitorRecord[]): void {
  const { headers, rows } = buildAdminVisitorsTable(visitors);
  downloadWorkbookAsXlsx({
    filename: `KRA_All_Customers_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Customers & Visitors',
    headers,
    rows,
  });
}

function buildAdminUserLogsTable(logs: AdminUserActivityLog[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Date (UTC)',
      'Local Display Time',
      'Log ID',
      'User Name',
      'Email',
      'Account Type',
      'Tool',
      'Input',
      'Result Status',
      'KRA PIN',
      'Taxpayer Name',
      'PIN Status',
      'Obligations',
      'Details',
    ],
    rows: logs.map((l) => [
      formatAuditIso(l.createdAt) || l.timestamp,
      formatAuditDateTime(l.createdAt, l.timestamp),
      l.id,
      l.userName || '',
      l.userEmail || '',
      l.isGuest ? 'Guest Paid' : 'Logged In',
      (l.mode || '').toUpperCase(),
      l.input || '',
      l.success ? 'SUCCESS' : 'FAILED',
      l.pin || '',
      l.taxpayerName || '',
      l.status || '',
      (l.obligations || []).join('; '),
      l.resultDetail || l.resultTitle || '',
    ]),
  };
}

export function exportAdminUserLogsToCsv(logs: AdminUserActivityLog[]): void {
  const { headers, rows } = buildAdminUserLogsTable(logs);
  downloadCsv(headers, rows, `KRA_User_Check_Findings_${buildFileTimestamp()}.csv`);
}

export function exportAdminUserLogsToExcel(logs: AdminUserActivityLog[]): void {
  const { headers, rows } = buildAdminUserLogsTable(logs);
  downloadWorkbookAsXlsx({
    filename: `KRA_User_Check_Findings_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Check Findings',
    headers,
    rows,
  });
}

function buildAdminServiceOrdersTable(orders: ServiceOrderRecord[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Order ID',
      'Date (UTC)',
      'Local Display Time',
      'Customer Name',
      'Phone',
      'Customer Email',
      'KRA PIN',
      'Taxpayer Name',
      'ID / Reg No',
      'Ordered Services',
      'Total (KES)',
      'Instructions / Note',
      'Channel',
      'Source',
      'Status',
      'Device',
      'IP Address',
    ],
    rows: orders.map((o) => [
      o.id,
      formatAuditIso(o.createdAt),
      formatAuditDateTime(o.createdAt),
      o.customerName || 'Customer',
      o.customerPhone || '',
      o.customerEmail || '',
      o.pin || '',
      o.taxpayerName || '',
      o.idNumber || '',
      (o.services || []).map((s) => `${s.shortLabel || s.title} (KES ${s.priceAmount})`).join('; '),
      o.totalKes,
      o.note || '',
      o.orderChannel || 'whatsapp',
      o.source,
      o.status,
      o.deviceType || '',
      o.ip || '',
    ]),
  };
}

export function exportAdminServiceOrdersToCsv(orders: ServiceOrderRecord[]): void {
  const { headers, rows } = buildAdminServiceOrdersTable(orders);
  downloadCsv(headers, rows, `KRA_Service_Orders_${buildFileTimestamp()}.csv`);
}

export function exportAdminServiceOrdersToExcel(orders: ServiceOrderRecord[]): void {
  const { headers, rows } = buildAdminServiceOrdersTable(orders);
  downloadWorkbookAsXlsx({
    filename: `KRA_Service_Orders_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Service Orders',
    headers,
    rows,
  });
}

function buildAdminOrdersTable(orders: PaymentTransaction[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Reference',
      'Date (UTC)',
      'Verified Date (UTC)',
      'Customer Email',
      'Purchase Type',
      'Checks Granted',
      'Amount (KES)',
      'Status',
      'Paystack Status',
      'Channel',
      'Target Domain / Label',
    ],
    rows: orders.map((o) => [
      o.reference,
      formatAuditIso(o.createdAt),
      formatAuditIso(o.verifiedAt),
      o.email,
      o.purchaseType,
      o.checksCount,
      o.amountKes,
      o.status.toUpperCase(),
      o.paystackStatus || '',
      o.channel || '',
      o.targetDomain || o.apiKeyLabel || o.bulkTierId || '',
    ]),
  };
}

export function exportAdminOrdersToCsv(orders: PaymentTransaction[]): void {
  const { headers, rows } = buildAdminOrdersTable(orders);
  downloadCsv(headers, rows, `KRA_Payment_Orders_${buildFileTimestamp()}.csv`);
}

export function exportAdminOrdersToExcel(orders: PaymentTransaction[]): void {
  const { headers, rows } = buildAdminOrdersTable(orders);
  downloadWorkbookAsXlsx({
    filename: `KRA_Payment_Orders_${buildFileTimestamp()}.xlsx`,
    sheetName: 'Payment Orders',
    headers,
    rows,
  });
}

function buildAdminUsersTable(users: AdminUserSummary[]): {
  headers: string[];
  rows: CellValue[][];
} {
  return {
    headers: [
      'Email',
      'Name',
      'Account Type',
      'Blocked',
      'Blocked Reason',
      'Free Checks Revoked',
      'Revoked Reason',
      'Duplicate Flag',
      'Free Remaining',
      'Admin Awarded',
      'Paid Remaining',
      'Total Checks Used',
      'Last IP',
      'Shared IP Accounts',
      'Created At (UTC)',
      'Last Active (UTC)',
    ],
    rows: users.map((u) => [
      u.email,
      u.name,
      u.isGuest ? 'Guest Pass' : 'Google Account',
      Boolean(u.blocked),
      u.blockedReason || '',
      Boolean(u.freeChecksRevoked),
      u.freeChecksRevokedReason || '',
      Boolean(u.duplicateSuspected),
      u.freeChecksRemaining,
      u.adminAwardedChecks ?? 0,
      u.paidChecksRemaining,
      u.totalChecksUsed,
      u.lastIp || '',
      (u.sharedIpEmails || []).join('; '),
      formatAuditIso(u.createdAt),
      formatAuditIso(u.updatedAt),
    ]),
  };
}

export function exportAdminUsersToCsv(users: AdminUserSummary[]): void {
  const { headers, rows } = buildAdminUsersTable(users);
  downloadCsv(headers, rows, `KRA_User_Accounts_Audit_${buildFileTimestamp()}.csv`);
}

export function exportAdminUsersToExcel(users: AdminUserSummary[]): void {
  const { headers, rows } = buildAdminUsersTable(users);
  downloadWorkbookAsXlsx({
    filename: `KRA_User_Accounts_Audit_${buildFileTimestamp()}.xlsx`,
    sheetName: 'User Accounts',
    headers,
    rows,
  });
}

/* -------------------------------------------------------------------------- */
/* Brand Logo Loader for Embedded PDF Header Graphics                         */
/* -------------------------------------------------------------------------- */

const PDF_LOGO_CANDIDATES = [
  '/assets/aistudio/WhatsApp_Image_2026-11-23_at_22.37.36_0bfa32ff.jpeg',
  '/mwash-logo.png',
  '/kra-icon-192-v2.png',
  '/kra-icon-512-v2.png',
];

interface EmbeddedPdfLogo {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

let cachedLogoPromise: Promise<EmbeddedPdfLogo | null> | null = null;

function loadImageElement(src: string, timeoutMs = 1800): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          resolve(null);
        }
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = src;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function resolveBrandLogoJpeg(): Promise<EmbeddedPdfLogo | null> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return null;
  }

  for (const src of PDF_LOGO_CANDIDATES) {
    const img = await loadImageElement(src);
    if (!img) continue;

    try {
      const size = 220;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      // Crisp white backing so transparent PNGs or edge borders stay pristine inside dark header badge
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      const pad = 10;
      const box = size - pad * 2;
      const ratio = img.naturalWidth / img.naturalHeight;
      let drawW = box;
      let drawH = box;
      if (ratio > 1) {
        drawH = box / ratio;
      } else {
        drawW = box * ratio;
      }
      const drawX = (size - drawW) / 2;
      const drawY = (size - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
      if (jpegBytes && jpegBytes.length > 0) {
        return { jpegBytes, width: size, height: size };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function preloadPdfBrandLogo(): void {
  if (!cachedLogoPromise) {
    cachedLogoPromise = resolveBrandLogoJpeg().catch(() => null);
  }
}

async function getCachedBrandLogo(): Promise<EmbeddedPdfLogo | null> {
  if (!cachedLogoPromise) {
    cachedLogoPromise = resolveBrandLogoJpeg().catch(() => null);
  }
  return cachedLogoPromise;
}

/* -------------------------------------------------------------------------- */
/* Zero-dependency pure-TypeScript styled multi-page A4 Landscape PDF builder */
/* Supports embedded JPEG brand logo, executive masthead, KPI cards & badges  */
/* -------------------------------------------------------------------------- */

function toPdfSafeAscii(value: unknown): string {
  return String(value ?? '')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022|\u00B7/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\r?\n|\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapPdfCellText(text: CellValue, maxCharsPerLine: number, maxLines = 3): string[] {
  const safe = toPdfSafeAscii(text);
  if (!safe) return ['-'];
  const cap = Math.max(4, maxCharsPerLine);
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (lines.length >= maxLines) break;
    if (!current) {
      if (word.length <= cap) {
        current = word;
      } else {
        let pos = 0;
        while (pos < word.length && lines.length < maxLines) {
          const chunk = word.slice(pos, pos + cap);
          pos += cap;
          if (pos < word.length) {
            lines.push(chunk);
          } else {
            current = chunk;
          }
        }
      }
    } else if (current.length + 1 + word.length <= cap) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      if (word.length <= cap) {
        current = word;
      } else {
        current = word.slice(0, cap);
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const joinedLen = lines.join(' ').length;
  if (safe.length > joinedLen + 2 && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > 3 ? `${last.slice(0, Math.max(1, cap - 3))}...` : '...';
  }

  return lines.length > 0 ? lines : ['-'];
}

function getSemanticCellColorRgb(text: string): string {
  const upper = text.trim().toUpperCase();
  if (
    upper === 'SUCCESS' ||
    upper === 'PAID' ||
    upper === 'ACTIVE' ||
    upper === 'VERIFIED' ||
    upper === 'OK' ||
    upper === 'APPROVED' ||
    upper.startsWith('ACTIVE |')
  ) {
    return '0.016 0.471 0.341'; // Emerald-700
  }
  if (
    upper === 'FAILED' ||
    upper === 'ERROR' ||
    upper === 'BLOCKED' ||
    upper.startsWith('BLOCKED:')
  ) {
    return '0.725 0.110 0.110'; // Red-700
  }
  if (upper === 'PENDING' || upper.includes('REVOKED') || upper === 'SUSPENDED') {
    return '0.706 0.325 0.035'; // Amber-700
  }
  return '0.118 0.161 0.231'; // Slate-800
}

function getKpiAccentRgb(accent?: PdfSummaryMetric['accent']): string {
  switch (accent) {
    case 'emerald':
      return '0.063 0.725 0.506'; // Emerald-500
    case 'sky':
      return '0.043 0.643 0.859'; // Sky-500
    case 'orange':
      return '0.965 0.510 0.122'; // KRA Orange
    default:
      return '0.278 0.333 0.412'; // Slate-600
  }
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function downloadAuditReportAsPdf(params: {
  filename: string;
  title: string;
  subtitle?: string;
  filterSummary?: string;
  summaryMetrics?: PdfSummaryMetric[];
  headers: string[];
  rows: CellValue[][];
  columnWeights?: number[];
}): Promise<void> {
  const {
    filename,
    title,
    subtitle,
    filterSummary,
    summaryMetrics,
    headers,
    rows,
    columnWeights,
  } = params;

  const logo = await getCachedBrandLogo();

  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const marginX = 28;
  const topMargin = 24;
  const bottomMargin = 34;
  const contentWidth = pageWidth - marginX * 2; // 785.89 pt

  const weights =
    columnWeights && columnWeights.length === headers.length
      ? columnWeights
      : headers.map(() => 1);
  const weightSum = weights.reduce((s, w) => s + w, 0) || 1;
  const colWidths = weights.map((w) => (w / weightSum) * contentWidth);

  const fontSizeBody = 7.5;
  const avgCharWidth = 4.25;
  const lineHeight = 9.8;
  const headerHeight = 23;

  const headerLines = headers.map((h, idx) => {
    const maxChars = Math.floor((colWidths[idx] - 10) / avgCharWidth);
    return wrapPdfCellText(h, maxChars, 2);
  });

  const preparedRows = rows.map((row) => {
    const cellLines = headers.map((_, idx) => {
      const maxChars = Math.floor((colWidths[idx] - 10) / avgCharWidth);
      return wrapPdfCellText(row[idx], maxChars, 3);
    });
    const rawStrings = headers.map((_, idx) => toPdfSafeAscii(row[idx]));
    const maxLineCount = Math.max(1, ...cellLines.map((l) => l.length));
    const rowHeight = Math.max(19, maxLineCount * lineHeight + 7);
    return { cellLines, rawStrings, rowHeight };
  });

  const hasMetrics = Boolean(summaryMetrics && summaryMetrics.length > 0);
  const mastheadHeight = 62;
  const titleStripHeight = filterSummary ? 40 : 28;
  const metricsStripHeight = hasMetrics ? 42 : 0;

  const firstPageTableTop =
    pageHeight - topMargin - mastheadHeight - titleStripHeight - metricsStripHeight - 10;
  const contPageTableTop = pageHeight - topMargin - 38;
  const minBottomY = bottomMargin + 8;

  const pages: Array<typeof preparedRows> = [];
  let currentPageRows: typeof preparedRows = [];
  let cursorY = firstPageTableTop - headerHeight;

  for (const pRow of preparedRows) {
    if (cursorY - pRow.rowHeight < minBottomY && currentPageRows.length > 0) {
      pages.push(currentPageRows);
      currentPageRows = [];
      cursorY = contPageTableTop - headerHeight;
    }
    currentPageRows.push(pRow);
    cursorY -= pRow.rowHeight;
  }
  if (currentPageRows.length > 0 || pages.length === 0) {
    pages.push(currentPageRows);
  }

  const generatedAt = toPdfSafeAscii(formatAuditDateTime(new Date()));
  const safeTitle = toPdfSafeAscii(title);
  const safeFilter = toPdfSafeAscii(filterSummary || '');
  const safeSubtitle = toPdfSafeAscii(
    subtitle || `Generated: ${generatedAt} | Records: ${rows.length} | Verified by Mwash Cyber`
  );

  const pageStreams: string[] = pages.map((pageRows, pageIndex) => {
    const ops: string[] = [];
    const isFirstPage = pageIndex === 0;
    const tableTopY = isFirstPage ? firstPageTableTop : contPageTableTop;

    if (isFirstPage) {
      const mastTopY = pageHeight - topMargin;
      const mastBottomY = mastTopY - mastheadHeight;

      // Top dark slate masthead card
      ops.push(
        `0.059 0.090 0.165 rg ${marginX} ${mastBottomY.toFixed(2)} ${contentWidth.toFixed(
          2
        )} ${mastheadHeight} re f`
      );
      // Top & bottom KRA orange accent bars
      ops.push(
        `0.965 0.510 0.122 rg ${marginX} ${(mastTopY - 3.5).toFixed(2)} ${contentWidth.toFixed(
          2
        )} 3.5 re f`
      );
      ops.push(
        `0.965 0.510 0.122 rg ${marginX} ${mastBottomY.toFixed(2)} ${contentWidth.toFixed(
          2
        )} 2 re f`
      );

      // White rounded/crisp logo frame on the left inside masthead
      const logoBoxSize = 42;
      const logoBoxX = marginX + 12;
      const logoBoxY = mastBottomY + (mastheadHeight - logoBoxSize) / 2;
      ops.push(
        `1 1 1 rg ${logoBoxX.toFixed(2)} ${logoBoxY.toFixed(2)} ${logoBoxSize} ${logoBoxSize} re f`
      );
      ops.push(
        `0.965 0.510 0.122 RG 1.0 w ${logoBoxX.toFixed(2)} ${logoBoxY.toFixed(
          2
        )} ${logoBoxSize} ${logoBoxSize} re S`
      );

      if (logo) {
        const innerPad = 2;
        const drawSize = logoBoxSize - innerPad * 2;
        ops.push(
          `q ${drawSize} 0 0 ${drawSize} ${(logoBoxX + innerPad).toFixed(2)} ${(
            logoBoxY + innerPad
          ).toFixed(2)} cm /Im1 Do Q`
        );
      } else {
        // Clean vector shield fallback
        ops.push(
          `0.965 0.510 0.122 rg ${(logoBoxX + 7).toFixed(2)} ${(logoBoxY + 7).toFixed(2)} ${(
            logoBoxSize - 14
          ).toFixed(2)} ${(logoBoxSize - 14).toFixed(2)} re f`
        );
        ops.push(
          `BT /F2 11 Tf 1 1 1 rg ${(logoBoxX + 12).toFixed(2)} ${(logoBoxY + 17).toFixed(
            2
          )} Td (KRA) Tj ET`
        );
      }

      // Brand wordmark & tagline next to logo
      const brandTextX = logoBoxX + logoBoxSize + 12;
      ops.push(
        `BT /F2 13.5 Tf 1 1 1 rg ${brandTextX.toFixed(2)} ${(mastTopY - 24).toFixed(
          2
        )} Td (${escapePdfLiteral('KRA PIN CHECKER')}) Tj ET`
      );
      ops.push(
        `BT /F2 7.5 Tf 0.965 0.510 0.122 rg ${brandTextX.toFixed(2)} ${(mastTopY - 36).toFixed(
          2
        )} Td (${escapePdfLiteral('MWASH CYBER AUDIT & COMPLIANCE REPORT')}) Tj ET`
      );
      ops.push(
        `BT /F1 7.2 Tf 0.796 0.835 0.882 rg ${brandTextX.toFixed(2)} ${(mastTopY - 48).toFixed(
          2
        )} Td (${escapePdfLiteral('krapinchecker.com  |  Official KRA Verification & Billing Portal')}) Tj ET`
      );

      // Right-hand metadata stamp inside masthead
      const rightMetaX = marginX + contentWidth - 205;
      ops.push(
        `0.118 0.161 0.231 rg ${rightMetaX.toFixed(2)} ${(mastBottomY + 10).toFixed(2)} 193 ${(
          mastheadHeight - 20
        ).toFixed(2)} re f`
      );
      ops.push(
        `0.278 0.333 0.412 RG 0.6 w ${rightMetaX.toFixed(2)} ${(mastBottomY + 10).toFixed(
          2
        )} 193 ${(mastheadHeight - 20).toFixed(2)} re S`
      );
      ops.push(
        `BT /F2 7.4 Tf 0.965 0.510 0.122 rg ${(rightMetaX + 9).toFixed(2)} ${(
          mastTopY - 22
        ).toFixed(2)} Td (${escapePdfLiteral('OFFICIAL AUDIT EXPORT')}) Tj ET`
      );
      ops.push(
        `BT /F1 7.0 Tf 0.886 0.910 0.941 rg ${(rightMetaX + 9).toFixed(2)} ${(
          mastTopY - 33
        ).toFixed(2)} Td (${escapePdfLiteral(`Generated: ${generatedAt.slice(0, 26)}`)}) Tj ET`
      );
      ops.push(
        `BT /F2 7.2 Tf 1 1 1 rg ${(rightMetaX + 9).toFixed(2)} ${(mastTopY - 44).toFixed(
          2
        )} Td (${escapePdfLiteral(`Exported Rows: ${rows.length}`)}) Tj ET`
      );

      // Report Title & Filter Summary Strip
      const titleY = mastBottomY - 16;
      ops.push(
        `BT /F2 12.2 Tf 0.059 0.090 0.165 rg ${marginX} ${titleY.toFixed(2)} Td (${escapePdfLiteral(
          safeTitle
        )}) Tj ET`
      );
      ops.push(
        `BT /F1 7.8 Tf 0.392 0.455 0.545 rg ${marginX} ${(titleY - 12).toFixed(
          2
        )} Td (${escapePdfLiteral(safeSubtitle)}) Tj ET`
      );
      if (safeFilter) {
        ops.push(
          `BT /F2 7.6 Tf 0.706 0.325 0.035 rg ${marginX} ${(titleY - 23).toFixed(
            2
          )} Td (${escapePdfLiteral(`Applied Scope: ${safeFilter}`)}) Tj ET`
        );
      }

      // Summary KPI Cards Strip (if provided)
      if (hasMetrics && summaryMetrics) {
        const metrics = summaryMetrics.slice(0, 4);
        const cardGap = 8;
        const cardW = (contentWidth - cardGap * (metrics.length - 1)) / metrics.length;
        const cardH = 34;
        const cardTopY = tableTopY + cardH + 8;
        const cardBottomY = cardTopY - cardH;

        for (let mIdx = 0; mIdx < metrics.length; mIdx++) {
          const metric = metrics[mIdx];
          const cardX = marginX + mIdx * (cardW + cardGap);
          const accentRgb = getKpiAccentRgb(metric.accent);

          ops.push(
            `0.973 0.980 0.988 rg ${cardX.toFixed(2)} ${cardBottomY.toFixed(2)} ${cardW.toFixed(
              2
            )} ${cardH} re f`
          );
          ops.push(
            `0.886 0.910 0.941 RG 0.6 w ${cardX.toFixed(2)} ${cardBottomY.toFixed(
              2
            )} ${cardW.toFixed(2)} ${cardH} re S`
          );
          // Left vertical accent stripe
          ops.push(
            `${accentRgb} rg ${cardX.toFixed(2)} ${cardBottomY.toFixed(2)} 3 ${cardH} re f`
          );
          ops.push(
            `BT /F1 6.8 Tf 0.392 0.455 0.545 rg ${(cardX + 9).toFixed(2)} ${(
              cardTopY - 11
            ).toFixed(2)} Td (${escapePdfLiteral(toPdfSafeAscii(metric.label))}) Tj ET`
          );
          ops.push(
            `BT /F2 9.8 Tf 0.059 0.090 0.165 rg ${(cardX + 9).toFixed(2)} ${(
              cardTopY - 25
            ).toFixed(2)} Td (${escapePdfLiteral(toPdfSafeAscii(metric.value))}) Tj ET`
          );
        }
      }
    } else {
      // Continuation page compact branded banner
      const contTopY = pageHeight - topMargin;
      const contH = 26;
      const contBottomY = contTopY - contH;

      ops.push(
        `0.059 0.090 0.165 rg ${marginX} ${contBottomY.toFixed(2)} ${contentWidth.toFixed(
          2
        )} ${contH} re f`
      );
      ops.push(
        `0.965 0.510 0.122 rg ${marginX} ${contBottomY.toFixed(2)} ${contentWidth.toFixed(
          2
        )} 1.5 re f`
      );

      if (logo) {
        ops.push(
          `1 1 1 rg ${(marginX + 6).toFixed(2)} ${(contBottomY + 4).toFixed(2)} 18 18 re f`
        );
        ops.push(
          `q 16 0 0 16 ${(marginX + 7).toFixed(2)} ${(contBottomY + 5).toFixed(2)} cm /Im1 Do Q`
        );
      }

      const labelX = logo ? marginX + 30 : marginX + 10;
      ops.push(
        `BT /F2 9.2 Tf 1 1 1 rg ${labelX.toFixed(2)} ${(contBottomY + 9.5).toFixed(
          2
        )} Td (${escapePdfLiteral(`${safeTitle} (Continued)`)}) Tj ET`
      );
      if (safeFilter) {
        ops.push(
          `BT /F1 7.2 Tf 0.965 0.510 0.122 rg ${(pageWidth - marginX - 240).toFixed(2)} ${(
            contBottomY + 9.5
          ).toFixed(2)} Td (${escapePdfLiteral(safeFilter.slice(0, 52))}) Tj ET`
        );
      }
    }

    // Dark Slate Table Header Row + Orange Bottom Accent
    ops.push(
      `0.118 0.161 0.231 rg ${marginX} ${tableTopY - headerHeight} ${contentWidth.toFixed(
        2
      )} ${headerHeight} re f`
    );
    ops.push(
      `0.965 0.510 0.122 RG 1.2 w ${marginX} ${tableTopY - headerHeight} m ${(
        marginX + contentWidth
      ).toFixed(2)} ${tableTopY - headerHeight} l S`
    );

    let colX = marginX;
    for (let c = 0; c < headers.length; c++) {
      const lines = headerLines[c];
      const textStartY = tableTopY - 10.5;
      for (let li = 0; li < lines.length; li++) {
        ops.push(
          `BT /F2 7.4 Tf 1 1 1 rg ${(colX + 5).toFixed(2)} ${(
            textStartY -
            li * 8.5
          ).toFixed(2)} Td (${escapePdfLiteral(lines[li])}) Tj ET`
        );
      }
      if (c > 0) {
        ops.push(
          `0.278 0.333 0.412 RG 0.4 w ${colX.toFixed(2)} ${(tableTopY - headerHeight).toFixed(
            2
          )} m ${colX.toFixed(2)} ${tableTopY.toFixed(2)} l S`
        );
      }
      colX += colWidths[c];
    }

    // Table Body Rows
    let rowTopY = tableTopY - headerHeight;
    if (pageRows.length === 0) {
      const emptyH = 34;
      const emptyBottom = rowTopY - emptyH;
      ops.push(
        `0.973 0.980 0.988 rg ${marginX} ${emptyBottom.toFixed(2)} ${contentWidth.toFixed(
          2
        )} ${emptyH} re f`
      );
      ops.push(
        `BT /F1 8.5 Tf 0.392 0.455 0.545 rg ${(marginX + 14).toFixed(2)} ${(
          rowTopY - 20
        ).toFixed(2)} Td (No matching records for the selected export filter.) Tj ET`
      );
      rowTopY = emptyBottom;
    } else {
      for (let r = 0; r < pageRows.length; r++) {
        const { cellLines, rawStrings, rowHeight } = pageRows[r];
        const rowBottomY = rowTopY - rowHeight;

        if (r % 2 === 1) {
          ops.push(
            `0.973 0.980 0.988 rg ${marginX} ${rowBottomY.toFixed(2)} ${contentWidth.toFixed(
              2
            )} ${rowHeight.toFixed(2)} re f`
          );
        }

        // Row bottom horizontal border
        ops.push(
          `0.886 0.910 0.941 RG 0.4 w ${marginX} ${rowBottomY.toFixed(2)} m ${(
            marginX + contentWidth
          ).toFixed(2)} ${rowBottomY.toFixed(2)} l S`
        );

        let cellX = marginX;
        for (let c = 0; c < headers.length; c++) {
          const lines = cellLines[c];
          const textRgb = getSemanticCellColorRgb(rawStrings[c]);
          const isBoldSemantic = textRgb !== '0.118 0.161 0.231';
          const fontRef = isBoldSemantic ? '/F2' : '/F1';
          const baseY = rowTopY - 11;

          for (let li = 0; li < lines.length; li++) {
            ops.push(
              `BT ${fontRef} ${fontSizeBody} Tf ${textRgb} rg ${(cellX + 5).toFixed(2)} ${(
                baseY -
                li * lineHeight
              ).toFixed(2)} Td (${escapePdfLiteral(lines[li])}) Tj ET`
            );
          }

          if (c > 0) {
            ops.push(
              `0.918 0.937 0.961 RG 0.35 w ${cellX.toFixed(2)} ${rowBottomY.toFixed(
                2
              )} m ${cellX.toFixed(2)} ${rowTopY.toFixed(2)} l S`
            );
          }

          cellX += colWidths[c];
        }

        rowTopY = rowBottomY;
      }
    }

    // Outer Table Frame
    const totalDrawnHeight = tableTopY - rowTopY;
    ops.push(
      `0.796 0.835 0.882 RG 0.7 w ${marginX} ${rowTopY.toFixed(2)} ${contentWidth.toFixed(
        2
      )} ${totalDrawnHeight.toFixed(2)} re S`
    );

    // Branded Footer Bar
    const footerLineY = 26;
    const footerTextY = 14;
    ops.push(
      `0.886 0.910 0.941 RG 0.6 w ${marginX} ${footerLineY} m ${(
        marginX + contentWidth
      ).toFixed(2)} ${footerLineY} l S`
    );
    ops.push(
      `BT /F2 7.4 Tf 0.059 0.090 0.165 rg ${marginX} ${footerTextY} Td (${escapePdfLiteral(
        'KRA PIN Checker'
      )}) Tj ET`
    );
    ops.push(
      `BT /F1 7.4 Tf 0.471 0.525 0.608 rg ${(marginX + 74).toFixed(
        2
      )} ${footerTextY} Td (${escapePdfLiteral(
        ' | Mwash Cyber Audit System (krapinchecker.com)'
      )}) Tj ET`
    );
    const pageBadge = `Page ${pageIndex + 1} of ${pages.length}`;
    ops.push(
      `BT /F2 7.5 Tf 0.059 0.090 0.165 rg ${(pageWidth - marginX - 56).toFixed(
        2
      )} ${footerTextY} Td (${escapePdfLiteral(pageBadge)}) Tj ET`
    );

    return ops.join('\n');
  });

  // Assemble binary-safe PDF 1.4 chunks (preserving exact raw JPEG XObject bytes)
  const encoder = new TextEncoder();
  const objectChunks: Uint8Array[] = [];
  const pageObjectIds: number[] = [];

  // 1: Catalog, 2: Pages placeholder, 3: Helvetica, 4: Helvetica-Bold, (optional 5: Logo Image XObject)
  objectChunks.push(encoder.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));
  objectChunks.push(new Uint8Array(0)); // placeholder at index 1
  objectChunks.push(
    encoder.encode(
      '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
    )
  );
  objectChunks.push(
    encoder.encode(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
    )
  );

  let nextObjId = 5;
  let logoObjId: number | null = null;
  if (logo) {
    logoObjId = nextObjId++;
    const imgHeader = encoder.encode(
      `${logoObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.jpegBytes.length} >>\nstream\n`
    );
    const imgFooter = encoder.encode('\nendstream\nendobj\n');
    objectChunks.push(concatUint8Arrays([imgHeader, logo.jpegBytes, imgFooter]));
  }

  const xObjectDict = logoObjId ? ` /XObject << /Im1 ${logoObjId} 0 R >>` : '';

  for (const streamBody of pageStreams) {
    const streamBytes = encoder.encode(streamBody);
    const contentId = nextObjId++;
    const pageId = nextObjId++;
    pageObjectIds.push(pageId);

    const contentHeader = encoder.encode(
      `${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`
    );
    const contentFooter = encoder.encode('\nendstream\nendobj\n');
    objectChunks.push(concatUint8Arrays([contentHeader, streamBytes, contentFooter]));

    objectChunks.push(
      encoder.encode(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjectDict} >> /Contents ${contentId} 0 R >>\nendobj\n`
      )
    );
  }

  objectChunks[1] = encoder.encode(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`
  );

  const headerChunk = encoder.encode('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  const fileParts: Uint8Array[] = [headerChunk];
  const offsets: number[] = [0];
  let byteCursor = headerChunk.length;

  for (const objChunk of objectChunks) {
    offsets.push(byteCursor);
    fileParts.push(objChunk);
    byteCursor += objChunk.length;
  }

  const xrefOffset = byteCursor;
  const xrefLines: string[] = [
    `xref\n0 ${objectChunks.length + 1}\n`,
    '0000000000 65535 f \n',
  ];
  for (let i = 1; i <= objectChunks.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objectChunks.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  fileParts.push(encoder.encode(xrefLines.join('') + trailer));

  const finalPdfBytes = concatUint8Arrays(fileParts);
  const blob = new Blob([finalPdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  triggerBlobDownload(blob, filename);
}

/* -------------------------------------------------------------------------- */
/* Generic Custom Export Runner (used by AdminExportModal)                    */
/* -------------------------------------------------------------------------- */

export async function exportCustomDataset<T>(params: {
  format: ExportFormat;
  filenamePrefix: string;
  sheetName: string;
  title: string;
  subtitle?: string;
  filterSummary?: string;
  summaryMetrics?: PdfSummaryMetric[];
  columns: ExportColumnDef<T>[];
  rows: T[];
}): Promise<void> {
  const {
    format,
    filenamePrefix,
    sheetName,
    title,
    subtitle,
    filterSummary,
    summaryMetrics,
    columns,
    rows,
  } = params;

  const activeCols = columns.length > 0 ? columns : [];
  const headers = activeCols.map((c) => c.header);
  const stamp = buildFileTimestamp();

  if (format === 'csv') {
    const dataRows = rows.map((row) => activeCols.map((col) => col.getValue(row)));
    downloadCsv(headers, dataRows, `${filenamePrefix}_${stamp}.csv`);
    return;
  }

  if (format === 'xlsx') {
    const dataRows = rows.map((row) => activeCols.map((col) => col.getValue(row)));
    downloadWorkbookAsXlsx({
      filename: `${filenamePrefix}_${stamp}.xlsx`,
      sheetName,
      headers,
      rows: dataRows,
    });
    return;
  }

  const pdfRows = rows.map((row) =>
    activeCols.map((col) => (col.getPdfValue ? col.getPdfValue(row) : col.getValue(row)))
  );
  await downloadAuditReportAsPdf({
    filename: `${filenamePrefix}_${stamp}.pdf`,
    title,
    subtitle,
    filterSummary,
    summaryMetrics,
    headers,
    rows: pdfRows,
    columnWeights: activeCols.map((c) => c.weight ?? 1),
  });
}

/* -------------------------------------------------------------------------- */
/* Domain PDF Exporters (Rich Styled + Embedded Brand Logo + KPI Summary)     */
/* -------------------------------------------------------------------------- */

export function exportBulkToPdf(results: BulkItemResult[], filename?: string): Promise<void> {
  const succeeded = results.filter((r) => r.success).length;
  const failed = results.length - succeeded;
  return downloadAuditReportAsPdf({
    filename: filename || `KRA_Bulk_PIN_Export_${buildFileTimestamp()}.pdf`,
    title: 'Bulk KRA PIN & ID Verification Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Records: ${results.length}`,
    summaryMetrics: [
      { label: 'Total Processed', value: `${results.length} item(s)`, accent: 'slate' },
      { label: 'Verified / Success', value: `${succeeded}`, accent: 'emerald' },
      { label: 'Failed / Not Found', value: `${failed}`, accent: 'orange' },
    ],
    headers: ['Input / ID', 'Type', 'Status', 'KRA PIN', 'Taxpayer Name', 'Obligations / Error', 'Time'],
    columnWeights: [1.1, 0.85, 0.8, 1.15, 1.8, 2.2, 1.2],
    rows: results.map((r) => [
      r.id,
      r.mode === 'pin' ? 'PIN Verify' : `ID (${r.taxpayerType})`,
      r.success ? r.status || 'Active' : 'FAILED',
      r.pin || '-',
      r.name || '-',
      r.success ? (r.obligations || []).join(', ') || 'Verified' : r.error || 'Not found',
      r.timestamp,
    ]),
  });
}

export function exportActivityLogsToPdf(logs: ActivityCheckLog[]): Promise<void> {
  const succeeded = logs.filter((l) => l.success).length;
  const rate = logs.length > 0 ? Math.round((succeeded / logs.length) * 100) : 0;
  return downloadAuditReportAsPdf({
    filename: `KRA_Activity_Logs_${buildFileTimestamp()}.pdf`,
    title: 'Account Activity & Findings Audit Log',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Logs: ${logs.length}`,
    summaryMetrics: [
      { label: 'Total Queries', value: `${logs.length}`, accent: 'slate' },
      { label: 'Verified / Success', value: `${succeeded}`, accent: 'emerald' },
      { label: 'Success Rate', value: `${rate}%`, accent: 'sky' },
    ],
    headers: ['Date / Time', 'Tool', 'Input', 'Status', 'KRA PIN', 'Taxpayer Name', 'Details & Obligations'],
    columnWeights: [1.35, 0.95, 1.1, 0.85, 1.1, 1.65, 2.2],
    rows: logs.map((l) => [
      formatAuditDateTime(l.createdAt, l.timestamp),
      l.mode.toUpperCase(),
      l.input,
      l.success ? l.status || 'Verified' : 'FAILED',
      l.pin || '-',
      l.taxpayerName || l.resultTitle || '-',
      [
        l.obligations?.length ? `Obligations: ${l.obligations.join(', ')}` : '',
        l.resultDetail || '',
      ]
        .filter(Boolean)
        .join(' | ') || '-',
    ]),
  });
}

export function exportAdminSystemEventsToPdf(events: SystemEventRecord[]): Promise<void> {
  const checks = events.filter((e) =>
    ['id', 'pin', 'obligations', 'vat_exemption', 'import_certificate', 'tax_station', 'bulk', 'pocket'].includes(
      e.action
    )
  ).length;
  const authOrPay = events.filter((e) => ['login', 'payment', 'api_key', 'service_order'].includes(e.action)).length;
  return downloadAuditReportAsPdf({
    filename: `KRA_System_Events_Audit_${buildFileTimestamp()}.pdf`,
    title: 'Admin System Events Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Events: ${events.length}`,
    summaryMetrics: [
      { label: 'System Events', value: `${events.length}`, accent: 'slate' },
      { label: 'KRA Check Events', value: `${checks}`, accent: 'orange' },
      { label: 'Auth / Orders / Pay', value: `${authOrPay}`, accent: 'emerald' },
    ],
    headers: ['Timestamp', 'Customer / Email', 'Action', 'Input', 'Status', 'Device / IP', 'Detail'],
    columnWeights: [1.3, 1.7, 0.95, 1.05, 0.8, 1.25, 2.0],
    rows: events.map((ev) => [
      formatAuditDateTime(ev.createdAt, ev.timestamp),
      ev.email || ev.name || 'Anonymous Visitor',
      ev.action.toUpperCase(),
      ev.input || '-',
      ev.status || 'logged',
      `${ev.deviceType || 'web'} / ${ev.ip || '-'}`,
      ev.detail || '-',
    ]),
  });
}

export function exportAdminVisitorsToPdf(visitors: VisitorRecord[]): Promise<void> {
  const registered = visitors.filter((v) => v.accountType === 'registered').length;
  const guestPaid = visitors.filter((v) => v.accountType === 'guest_paid').length;
  const totalChecks = visitors.reduce((s, v) => s + (v.checksCompleted || 0), 0);
  return downloadAuditReportAsPdf({
    filename: `KRA_All_Customers_${buildFileTimestamp()}.pdf`,
    title: 'Customers & Visitors Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Customers: ${visitors.length}`,
    summaryMetrics: [
      { label: 'Total Visitors', value: `${visitors.length}`, accent: 'slate' },
      { label: 'Signed-In Accounts', value: `${registered}`, accent: 'emerald' },
      { label: 'Guest Paid Passes', value: `${guestPaid}`, accent: 'sky' },
      { label: 'Checks Completed', value: `${totalChecks}`, accent: 'orange' },
    ],
    headers: ['Customer', 'Email', 'Type', 'IP / Device', 'Visits / Checks', 'Last Action', 'Last Seen'],
    columnWeights: [1.4, 1.8, 0.9, 1.35, 1.05, 1.2, 1.35],
    rows: visitors.map((v) => [
      v.name || 'Anonymous Visitor',
      v.email || '-',
      v.accountType,
      `${v.ip || '-'} (${v.deviceType || 'web'})`,
      `${v.visitCount}v / ${v.checksCompleted}/${v.checksAttempted}c`,
      v.lastAction || 'visit',
      formatAuditDateTime(v.lastSeenAt),
    ]),
  });
}

export function exportAdminUserLogsToPdf(logs: AdminUserActivityLog[]): Promise<void> {
  const succeeded = logs.filter((l) => l.success).length;
  const failed = logs.length - succeeded;
  return downloadAuditReportAsPdf({
    filename: `KRA_User_Check_Findings_${buildFileTimestamp()}.pdf`,
    title: 'Admin User Check Findings Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Findings: ${logs.length}`,
    summaryMetrics: [
      { label: 'Total Findings', value: `${logs.length}`, accent: 'slate' },
      { label: 'Successful Checks', value: `${succeeded}`, accent: 'emerald' },
      { label: 'Failed / Invalid', value: `${failed}`, accent: 'orange' },
    ],
    headers: ['Timestamp', 'User / Email', 'Tool', 'Input', 'KRA PIN & Taxpayer', 'Status', 'Details'],
    columnWeights: [1.3, 1.7, 0.85, 1.05, 1.75, 0.85, 1.75],
    rows: logs.map((l) => [
      formatAuditDateTime(l.createdAt, l.timestamp),
      `${l.userName || ''} (${l.userEmail || ''})`,
      (l.mode || '').toUpperCase(),
      l.input || '-',
      [l.pin, l.taxpayerName || l.resultTitle].filter(Boolean).join(' - ') || '-',
      l.success ? l.status || 'SUCCESS' : 'FAILED',
      l.resultDetail || (l.obligations || []).join(', ') || '-',
    ]),
  });
}

export function exportAdminServiceOrdersToPdf(orders: ServiceOrderRecord[]): Promise<void> {
  const totalKes = orders.reduce((sum, o) => sum + (o.totalKes || 0), 0);
  const onlineCount = orders.filter((o) => o.orderChannel === 'online').length;
  return downloadAuditReportAsPdf({
    filename: `KRA_Service_Orders_${buildFileTimestamp()}.pdf`,
    title: 'KRA e-Services Orders Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Orders: ${orders.length}`,
    summaryMetrics: [
      { label: 'Total Service Orders', value: `${orders.length}`, accent: 'slate' },
      { label: 'Online / WhatsApp', value: `${onlineCount} / ${orders.length - onlineCount}`, accent: 'sky' },
      { label: 'Estimated Order Value', value: `KES ${totalKes.toLocaleString()}`, accent: 'emerald' },
    ],
    headers: ['Time', 'Customer & Phone', 'PIN / ID', 'Ordered Services', 'Total (KES)', 'Channel', 'Note'],
    columnWeights: [1.2, 1.55, 1.1, 2.05, 0.85, 0.85, 1.3],
    rows: orders.map((o) => [
      formatAuditDateTime(o.createdAt),
      `${o.customerName || 'Customer'}${o.customerPhone ? ` | ${o.customerPhone}` : ''}${o.customerEmail ? ` (${o.customerEmail})` : ''}`,
      o.pin || o.idNumber || '-',
      (o.services || []).map((s) => `${s.shortLabel || s.title} (${s.priceAmount})`).join(', ') ||
        'General KRA Assistance',
      `KES ${o.totalKes.toLocaleString()}`,
      (o.orderChannel || 'whatsapp').toUpperCase(),
      o.note || '-',
    ]),
  });
}

export function exportAdminOrdersToPdf(orders: PaymentTransaction[]): Promise<void> {
  const paidOrders = orders.filter((o) => o.status === 'success');
  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const paidRevenueKes = paidOrders.reduce((sum, o) => sum + (o.amountKes || 0), 0);
  const checksGranted = paidOrders.reduce((sum, o) => sum + (o.checksCount || 0), 0);

  return downloadAuditReportAsPdf({
    filename: `KRA_Payment_Orders_${buildFileTimestamp()}.pdf`,
    title: 'Paystack Payment Orders Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Transactions: ${orders.length}`,
    summaryMetrics: [
      { label: 'Exported Orders', value: `${orders.length}`, accent: 'slate' },
      { label: 'Completed Revenue', value: `KES ${paidRevenueKes.toLocaleString()}`, accent: 'emerald' },
      { label: 'Paid / Pending', value: `${paidOrders.length} paid / ${pendingOrders.length} pend`, accent: 'orange' },
      { label: 'Checks Granted (Paid)', value: `${checksGranted.toLocaleString()}`, accent: 'sky' },
    ],
    headers: ['Reference', 'Customer Email', 'Purchase Type', 'Amount (KES)', 'Status', 'Channel', 'Date'],
    columnWeights: [1.5, 1.85, 1.55, 0.95, 0.85, 0.9, 1.35],
    rows: orders.map((o) => [
      o.reference,
      o.email,
      o.purchaseType === 'site_license'
        ? `Clone License (${o.targetDomain || 'custom'})`
        : o.purchaseType === 'api_key'
        ? `API Key (${o.apiKeyLabel || '1 Yr'})`
        : `${o.checksCount} Check(s)`,
      `KES ${o.amountKes.toLocaleString()}`,
      o.status.toUpperCase(),
      o.channel || '-',
      formatAuditDateTime(o.createdAt),
    ]),
  });
}

export function exportAdminUsersToPdf(users: AdminUserSummary[]): Promise<void> {
  const activeCount = users.filter((u) => !u.blocked).length;
  const blockedCount = users.filter((u) => u.blocked).length;
  const paidBalanceTotal = users.reduce((sum, u) => sum + (u.paidChecksRemaining || 0), 0);

  return downloadAuditReportAsPdf({
    filename: `KRA_User_Accounts_Audit_${buildFileTimestamp()}.pdf`,
    title: 'User Accounts & Moderation Audit Report',
    subtitle: `Generated: ${formatAuditDateTime(new Date())} | Total Accounts: ${users.length}`,
    summaryMetrics: [
      { label: 'Exported Accounts', value: `${users.length}`, accent: 'slate' },
      { label: 'Active Accounts', value: `${activeCount}`, accent: 'emerald' },
      { label: 'Blocked Accounts', value: `${blockedCount}`, accent: 'orange' },
      { label: 'Total Paid Credits', value: `${paidBalanceTotal.toLocaleString()}`, accent: 'sky' },
    ],
    headers: ['Name & Email', 'Type / Status', 'Free Rem.', 'Paid Rem.', 'Used', 'Last IP', 'Last Active'],
    columnWeights: [2.2, 1.6, 0.75, 0.75, 0.65, 1.25, 1.35],
    rows: users.map((u) => [
      `${u.name} (${u.email})`,
      [
        u.isGuest ? 'Guest' : 'Google',
        u.blocked ? `BLOCKED: ${u.blockedReason || ''}` : 'Active',
        u.freeChecksRevoked ? 'Free Revoked' : '',
      ]
        .filter(Boolean)
        .join(' | '),
      u.freeChecksRemaining,
      u.paidChecksRemaining,
      u.totalChecksUsed,
      u.lastIp || '-',
      formatAuditDateTime(u.updatedAt),
    ]),
  });
}
