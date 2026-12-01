import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import type { SessionPayload } from './auth';
import {
  createDirtyBatch,
  getActiveDatabaseBackendInfo,
  getCloudSyncStatus,
  hasDirtyChanges,
  isCloudDbConfigured,
  loadCloudDatabase,
  mergeDirtyBatches,
  persistCloudDatabase,
  runCloudDatabaseSaveTest,
  takeDirtyBatch,
  type DatabaseBackendInfo,
  type DatabaseSyncStatus,
  type DirtyMutationBatch,
} from './persistence';

dotenv.config();

export const FREE_CHECKS_ALLOWANCE = 10;
export const FIRST_PURCHASE_FREE_BONUS_MIN_KES = 50;
export const PRICE_PER_CHECK_KES = 10;
export const MIN_PAYSTACK_CHECKS = 2;
export const MIN_PAYSTACK_AMOUNT_KES = 20;
export const MAX_SAVED_PINS_IN_POCKET = 10;
export const MAX_ACCOUNT_ACTIVITY_LOGS = 50000;
export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'martin.mbuco@gmail.com')
  .trim()
  .toLowerCase();

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

export const SITE_LICENSE_PRICE_KES = Math.max(
  100,
  parseInt(process.env.SITE_LICENSE_PRICE_KES || '5000', 10) || 5000
);

export const API_KEY_ANNUAL_PRICE_KES = Math.max(
  100,
  parseInt(process.env.API_KEY_ANNUAL_PRICE_KES || '1000', 10) || 1000
);

export interface SingleCheckPack {
  id: 'pack_2' | 'pack_6' | 'pack_15' | 'pack_45' | 'pack_100' | 'pack_250';
  checks: number;
  amountKes: number;
  label: string;
  badge?: string;
}

export const SINGLE_CHECK_PACKS: SingleCheckPack[] = [
  {
    id: 'pack_2',
    checks: 2,
    amountKes: 20,
    label: 'Minimum M-Pesa Entry',
  },
  {
    id: 'pack_6',
    checks: 6,
    amountKes: 50,
    label: '5 + 1 Bonus Pack',
    badge: '+1 Bonus',
  },
  {
    id: 'pack_15',
    checks: 15,
    amountKes: 100,
    label: 'Daily Cyber Cafe Pack',
    badge: 'Popular',
  },
  {
    id: 'pack_45',
    checks: 45,
    amountKes: 250,
    label: 'Standard Value Pack',
  },
  {
    id: 'pack_100',
    checks: 100,
    amountKes: 500,
    label: 'Business Pack',
    badge: 'Best Value',
  },
  {
    id: 'pack_250',
    checks: 250,
    amountKes: 1000,
    label: 'Agency Pack',
    badge: 'Max Savings',
  },
];

export function getSingleCheckPackById(packId?: string | null): SingleCheckPack | null {
  if (!packId) return null;
  return SINGLE_CHECK_PACKS.find((p) => p.id === packId) || null;
}

export function resolveSingleCheckPackAmountKes(checksCount: number): number {
  const exact = SINGLE_CHECK_PACKS.find((p) => p.checks === checksCount);
  if (exact) return exact.amountKes;
  return Math.max(MIN_PAYSTACK_AMOUNT_KES, checksCount * PRICE_PER_CHECK_KES);
}

export interface BulkPricingTier {
  id: 'tier_10_50' | 'tier_51_100' | 'tier_101_500' | 'tier_501_1000';
  label: string;
  minIds: number;
  maxIds: number;
  checksGranted: number;
  amountKes: number;
}

export const BULK_PRICING_TIERS: BulkPricingTier[] = [
  {
    id: 'tier_10_50',
    label: '10 – 50 IDs',
    minIds: 10,
    maxIds: 50,
    checksGranted: 50,
    amountKes: 250,
  },
  {
    id: 'tier_51_100',
    label: '51 – 100 IDs',
    minIds: 51,
    maxIds: 100,
    checksGranted: 100,
    amountKes: 450,
  },
  {
    id: 'tier_101_500',
    label: '101 – 500 IDs',
    minIds: 101,
    maxIds: 500,
    checksGranted: 500,
    amountKes: 1500,
  },
  {
    id: 'tier_501_1000',
    label: '501 – 1,000 IDs',
    minIds: 501,
    maxIds: 1000,
    checksGranted: 1000,
    amountKes: 2500,
  },
];

export function getBulkTierById(tierId?: string | null): BulkPricingTier | null {
  if (!tierId) return null;
  return BULK_PRICING_TIERS.find((t) => t.id === tierId) || null;
}

export interface UserRecord {
  sub: string;
  linkedSubs?: string[];
  email: string;
  name: string;
  picture?: string;
  isGuest?: boolean;
  freeChecksRemaining: number;
  paidChecksRemaining: number;
  totalChecksUsed: number;
  creditedRefs?: string[];
  blocked?: boolean;
  blockedAt?: string;
  blockedBy?: string;
  blockedReason?: string;
  duplicateSuspected?: boolean;
  freeChecksRevoked?: boolean;
  freeChecksRevokedAt?: string;
  freeChecksRevokedReason?: string;
  adminAwardedChecks?: number;
  freeBalanceUpdatedAt?: string;
  signupIp?: string;
  lastIp?: string;
  mergedIntoSub?: string;
  firstPurchaseFreeBonusPending?: boolean;
  firstPurchaseFreeBonusClaimed?: boolean;
  firstPurchaseFreeBonusClaimedAt?: string;
  hasQualifyingFirstPurchase?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailFreeLedgerRecord {
  emailKey: string;
  primarySub: string;
  freeChecksRemaining: number;
  totalChecksUsed: number;
  freeChecksRevoked?: boolean;
  freeChecksRevokedAt?: string;
  freeChecksRevokedReason?: string;
  duplicateSuspected?: boolean;
  adminAwardedChecks?: number;
  freeBalanceUpdatedAt?: string;
  firstPurchaseFreeBonusPending?: boolean;
  firstPurchaseFreeBonusClaimed?: boolean;
  firstPurchaseFreeBonusClaimedAt?: string;
  claimedAt: string;
  updatedAt: string;
}

export interface PaymentTransaction {
  reference: string;
  userSub: string;
  email: string;
  purchaseType: 'checks' | 'bulk_tier' | 'site_license' | 'api_key';
  checksCount: number;
  bulkTierId?: string;
  amountKes: number;
  targetDomain?: string;
  licenseKey?: string;
  apiKeyLabel?: string;
  apiKeyId?: string;
  status: 'pending' | 'success' | 'failed';
  paystackStatus?: string;
  channel?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface SiteLicenseRecord {
  licenseKey: string;
  reference: string;
  email: string;
  targetDomain: string;
  amountKes: number;
  createdAt: string;
}

export interface DeveloperApiKeyRecord {
  id: string;
  key: string;
  keyPreview: string;
  userSub: string;
  email: string;
  label: string;
  reference: string;
  amountKes: number;
  status: 'active' | 'revoked';
  requestCount: number;
  lastUsedAt?: string;
  createdAt: string;
  expiresAt: string;
}

export interface AdminNotificationRecord {
  id: string;
  type:
    | 'login'
    | 'id_check'
    | 'pin_check'
    | 'obligations_check'
    | 'vat_exemption_check'
    | 'import_certificate_check'
    | 'tax_station_check'
    | 'pocket_check'
    | 'payment'
    | 'api_key'
    | 'api_check'
    | 'service_order';
  title: string;
  message: string;
  actorName?: string;
  actorEmail?: string;
  actorSub?: string;
  input?: string;
  status?: string;
  createdAt: string;
  read: boolean;
}

export interface ServiceOrderLineItem {
  id: string;
  title: string;
  shortLabel?: string;
  priceAmount: number;
}

export interface ServiceOrderRecord {
  id: string;
  visitorId: string;
  userSub?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  pin?: string;
  taxpayerName?: string;
  idNumber?: string;
  services: ServiceOrderLineItem[];
  totalKes: number;
  note?: string;
  source: 'post_verify' | 'invalid_pin_prompt' | 'services_portal';
  orderChannel?: 'online' | 'whatsapp';
  status: 'online_submitted' | 'forwarded_whatsapp' | 'completed';
  ip?: string;
  deviceType?: 'mobile' | 'desktop' | 'pwa';
  createdAt: string;
}

export interface SavedPinRecord {
  pin: string;
  name: string;
  idNumber: string;
  taxpayerType: 'KE' | 'NKE' | 'NKENR' | 'COMP';
  status: string;
  obligations?: string[];
  savedAt: string;
}

export interface AccountActivityRecord {
  id: string;
  mode: 'id' | 'pin' | 'obligations' | 'vat-exemption' | 'import-certificate' | 'tax-station' | 'bulk' | 'pocket';
  input: string;
  taxpayerType?: 'KE' | 'NKE' | 'NKENR' | 'COMP';
  success: boolean;
  resultTitle?: string;
  resultDetail?: string;
  pin?: string;
  taxpayerName?: string;
  status?: string;
  obligations?: string[];
  timestamp: string;
  createdAt: string;
}

export const MAX_SYSTEM_EVENTS = 50000;
export const MAX_VISITORS = 10000;
export const MAX_ADMIN_NOTIFICATIONS = 300;
export const MAX_SERVICE_ORDERS = 5000;

export interface VisitorRecord {
  visitorId: string;
  userSub?: string;
  email?: string;
  name?: string;
  accountType: 'registered' | 'guest_paid' | 'anonymous';
  ip?: string;
  userAgent?: string;
  deviceType?: 'mobile' | 'desktop' | 'pwa';
  domain?: string;
  referrer?: string;
  lastPath?: string;
  lastAction?: string;
  visitCount: number;
  checksAttempted: number;
  checksCompleted: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface SystemEventRecord {
  id: string;
  visitorId: string;
  userSub?: string;
  email?: string;
  name?: string;
  accountType: 'registered' | 'guest_paid' | 'anonymous';
  ip?: string;
  deviceType?: string;
  action:
    | 'visit'
    | 'id'
    | 'pin'
    | 'obligations'
    | 'vat_exemption'
    | 'import_certificate'
    | 'tax_station'
    | 'bulk'
    | 'pocket'
    | 'login'
    | 'logout'
    | 'payment'
    | 'api_key'
    | 'api_check'
    | 'auth_prompt'
    | 'payment_prompt'
    | 'service_order';
  input?: string;
  status?: string;
  detail?: string;
  timestamp: string;
  createdAt: string;
}

export interface AdminUserActivityLog extends AccountActivityRecord {
  userSub: string;
  userEmail: string;
  userName: string;
  isGuest: boolean;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
      p256dh: string;
      auth: string;
    };
  };
  userSub?: string;
  email?: string;
  isAdmin: boolean;
  platform: 'ios' | 'android' | 'pc';
  installed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VapidKeysRecord {
  publicKey: string;
  privateKey: string;
}

interface DatabaseSchema {
  users: Record<string, UserRecord>;
  transactions: Record<string, PaymentTransaction>;
  licenses: Record<string, SiteLicenseRecord>;
  developerApiKeys: Record<string, DeveloperApiKeyRecord>;
  adminNotifications: AdminNotificationRecord[];
  serviceOrders: ServiceOrderRecord[];
  pinPockets: Record<string, SavedPinRecord[]>;
  activityLogs: Record<string, AccountActivityRecord[]>;
  visitors: Record<string, VisitorRecord>;
  systemEvents: SystemEventRecord[];
  deletedEventIds: string[];
  deletedActivityKeys: string[];
  deletedPocketKeys?: string[];
  deletedUserSubs?: string[];
  deletedServiceOrderIds?: string[];
  emailFreeLedger?: Record<string, EmailFreeLedgerRecord>;
  visitorsClearedAt?: string;
  vapidKeys?: VapidKeysRecord;
  pushSubscriptions?: Record<string, PushSubscriptionRecord>;
  featureFlags?: {
    vatExemptionLive?: boolean;
    importCertificateLive?: boolean;
    taxStationLive?: boolean;
    updatedAt?: string;
    updatedBy?: string;
  };
}

function resolveDataDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join('/tmp', 'kra-checker-data');
  }
  return path.join(process.cwd(), 'data');
}

let activeDataDir = resolveDataDir();
let diskPersistenceEnabled = true;

function getDbFilePath(): string {
  return path.join(activeDataDir, 'kra-checker-db.json');
}

let db: DatabaseSchema = {
  users: {},
  transactions: {},
  licenses: {},
  developerApiKeys: {},
  adminNotifications: [],
  serviceOrders: [],
  pinPockets: {},
  activityLogs: {},
  visitors: {},
  systemEvents: [],
  deletedEventIds: [],
  deletedActivityKeys: [],
  deletedPocketKeys: [],
  deletedUserSubs: [],
  deletedServiceOrderIds: [],
  emailFreeLedger: {},
  pushSubscriptions: {},
};

const dirtyTracker: DirtyMutationBatch = createDirtyBatch();
let writeChain: Promise<void> = Promise.resolve();
let hasPendingPersist = false;
let persistSeq = 0;
let flushedSeq = 0;

function ensureDataDir(): boolean {
  if (!diskPersistenceEnabled) return false;
  try {
    if (!fs.existsSync(activeDataDir)) {
      fs.mkdirSync(activeDataDir, { recursive: true });
    }
    return true;
  } catch {
    const tmpFallback = path.join('/tmp', 'kra-checker-data');
    if (activeDataDir !== tmpFallback) {
      activeDataDir = tmpFallback;
      try {
        if (!fs.existsSync(activeDataDir)) {
          fs.mkdirSync(activeDataDir, { recursive: true });
        }
        return true;
      } catch {
        diskPersistenceEnabled = false;
        return false;
      }
    }
    diskPersistenceEnabled = false;
    return false;
  }
}

function persistDbSync(): void {
  if (!ensureDataDir()) return;
  try {
    const dbFile = getDbFilePath();
    const tmpFile = `${dbFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, dbFile);
  } catch (err) {
    console.warn('[Store] Sync persist skipped:', (err as Error).message);
  }
}

function loadDbFromDisk(): void {
  if (!ensureDataDir()) return;
  const dbFile = getDbFilePath();
  if (fs.existsSync(dbFile)) {
    try {
      const raw = fs.readFileSync(dbFile, 'utf8');
      const parsed = JSON.parse(raw);
      db = {
        users: parsed.users || {},
        transactions: parsed.transactions || {},
        licenses: parsed.licenses || {},
        developerApiKeys: parsed.developerApiKeys || {},
        adminNotifications: Array.isArray(parsed.adminNotifications) ? parsed.adminNotifications : [],
        serviceOrders: Array.isArray(parsed.serviceOrders) ? parsed.serviceOrders : [],
        pinPockets: parsed.pinPockets || {},
        activityLogs: parsed.activityLogs || {},
        visitors: parsed.visitors || {},
        systemEvents: Array.isArray(parsed.systemEvents) ? parsed.systemEvents : [],
        deletedEventIds: Array.isArray(parsed.deletedEventIds) ? parsed.deletedEventIds : [],
        deletedActivityKeys: Array.isArray(parsed.deletedActivityKeys) ? parsed.deletedActivityKeys : [],
        deletedPocketKeys: Array.isArray(parsed.deletedPocketKeys) ? parsed.deletedPocketKeys : [],
        deletedUserSubs: Array.isArray(parsed.deletedUserSubs) ? parsed.deletedUserSubs : [],
        deletedServiceOrderIds: Array.isArray(parsed.deletedServiceOrderIds) ? parsed.deletedServiceOrderIds : [],
        emailFreeLedger: parsed.emailFreeLedger || {},
        visitorsClearedAt: typeof parsed.visitorsClearedAt === 'string' ? parsed.visitorsClearedAt : undefined,
        vapidKeys: parsed.vapidKeys,
        pushSubscriptions: parsed.pushSubscriptions || {},
        featureFlags:
          parsed.featureFlags && typeof parsed.featureFlags === 'object'
            ? parsed.featureFlags
            : undefined,
      };
      consolidateUsersByEmail(false);
    } catch (err) {
      console.warn('[Store] Failed to load DB file, initializing fresh store:', (err as Error).message);
      db = {
        users: {},
        transactions: {},
        licenses: {},
        developerApiKeys: {},
        adminNotifications: [],
        serviceOrders: [],
        pinPockets: {},
        activityLogs: {},
        visitors: {},
        systemEvents: [],
        deletedEventIds: [],
        deletedActivityKeys: [],
        deletedPocketKeys: [],
        deletedUserSubs: [],
        deletedServiceOrderIds: [],
        emailFreeLedger: {},
        pushSubscriptions: {},
      };
    }
  } else {
    persistDbSync();
  }
}

export function isCloudPersistenceConfigured(): boolean {
  return isCloudDbConfigured();
}

export function getDatabaseBackendInfo(): DatabaseBackendInfo {
  return getActiveDatabaseBackendInfo();
}

export function getDatabaseSyncStatus(): DatabaseSyncStatus {
  return getCloudSyncStatus();
}

export async function testDatabasePersistenceRoundtrip() {
  await ensureStoreHydrated();
  if (hasDirtyChanges(dirtyTracker)) {
    await schedulePersist();
  }
  await flushPersistence();
  return runCloudDatabaseSaveTest();
}

let lastCloudHydratedAt = 0;
let hasHydratedFromCloud = false;
let activeHydrationPromise: Promise<void> | null = null;

function mergeCloudDb(cloud: Partial<DatabaseSchema>): void {
  if (Array.isArray(cloud.deletedEventIds)) {
    const mergedDeleted = new Set([...(db.deletedEventIds || []), ...cloud.deletedEventIds]);
    db.deletedEventIds = Array.from(mergedDeleted).slice(-5000);
  }
  if (Array.isArray(cloud.deletedActivityKeys)) {
    const mergedDeletedAct = new Set([...(db.deletedActivityKeys || []), ...cloud.deletedActivityKeys]);
    db.deletedActivityKeys = Array.from(mergedDeletedAct).slice(-5000);
  }
  if (Array.isArray(cloud.deletedPocketKeys)) {
    const mergedDeletedPocket = new Set([...(db.deletedPocketKeys || []), ...cloud.deletedPocketKeys]);
    db.deletedPocketKeys = Array.from(mergedDeletedPocket).slice(-5000);
  }
  if (Array.isArray(cloud.deletedUserSubs)) {
    const mergedDeletedSubs = new Set([...(db.deletedUserSubs || []), ...cloud.deletedUserSubs]);
    db.deletedUserSubs = Array.from(mergedDeletedSubs).slice(-5000);
  }
  if (Array.isArray(cloud.deletedServiceOrderIds)) {
    const mergedDeletedOrders = new Set([
      ...(db.deletedServiceOrderIds || []),
      ...cloud.deletedServiceOrderIds,
    ]);
    db.deletedServiceOrderIds = Array.from(mergedDeletedOrders).slice(-5000);
  }
  const deletedEventSet = new Set(db.deletedEventIds || []);
  const deletedActivitySet = new Set(db.deletedActivityKeys || []);
  const deletedPocketSet = new Set(db.deletedPocketKeys || []);
  const deletedUserSubSet = new Set(db.deletedUserSubs || []);
  const deletedServiceOrderSet = new Set(db.deletedServiceOrderIds || []);

  if (cloud.emailFreeLedger) {
    db.emailFreeLedger = db.emailFreeLedger || {};
    for (const [key, entry] of Object.entries(cloud.emailFreeLedger)) {
      if (!entry) continue;
      const cur = db.emailFreeLedger[key];
      if (!cur) {
        db.emailFreeLedger[key] = entry;
      } else {
        const curBalTs = Date.parse(cur.freeBalanceUpdatedAt || '') || 0;
        const entryBalTs = Date.parse(entry.freeBalanceUpdatedAt || '') || 0;
        const preferEntryModeration = entryBalTs > curBalTs;
        const preferCurModeration = curBalTs > entryBalTs;

        let mergedRevoked = Boolean(cur.freeChecksRevoked || entry.freeChecksRevoked);
        let mergedFree = Math.min(cur.freeChecksRemaining, entry.freeChecksRemaining);
        let mergedRevokedAt = cur.freeChecksRevokedAt || entry.freeChecksRevokedAt;
        let mergedRevokedReason = cur.freeChecksRevokedReason || entry.freeChecksRevokedReason;
        let mergedDupSuspected = Boolean(cur.duplicateSuspected || entry.duplicateSuspected);
        let mergedAwarded = Math.max(cur.adminAwardedChecks || 0, entry.adminAwardedChecks || 0);
        let mergedBalTs =
          entryBalTs >= curBalTs ? entry.freeBalanceUpdatedAt : cur.freeBalanceUpdatedAt;

        if (preferEntryModeration) {
          mergedRevoked = Boolean(entry.freeChecksRevoked);
          mergedFree = mergedRevoked ? 0 : Math.max(0, entry.freeChecksRemaining);
          mergedRevokedAt = entry.freeChecksRevokedAt;
          mergedRevokedReason = entry.freeChecksRevokedReason;
          mergedDupSuspected = Boolean(entry.duplicateSuspected);
          mergedAwarded = Math.max(cur.adminAwardedChecks || 0, entry.adminAwardedChecks || 0);
          mergedBalTs = entry.freeBalanceUpdatedAt;
        } else if (preferCurModeration) {
          mergedRevoked = Boolean(cur.freeChecksRevoked);
          mergedFree = mergedRevoked ? 0 : Math.max(0, cur.freeChecksRemaining);
          mergedRevokedAt = cur.freeChecksRevokedAt;
          mergedRevokedReason = cur.freeChecksRevokedReason;
          mergedDupSuspected = Boolean(cur.duplicateSuspected);
          mergedAwarded = Math.max(cur.adminAwardedChecks || 0, entry.adminAwardedChecks || 0);
          mergedBalTs = cur.freeBalanceUpdatedAt;
        } else if (mergedRevoked) {
          mergedFree = 0;
        }

        const mergedBonusClaimed = Boolean(
          cur.firstPurchaseFreeBonusClaimed || entry.firstPurchaseFreeBonusClaimed
        );
        const mergedBonusClaimedAt =
          cur.firstPurchaseFreeBonusClaimedAt || entry.firstPurchaseFreeBonusClaimedAt;
        const mergedBonusPending = mergedBonusClaimed
          ? false
          : preferEntryModeration
          ? entry.firstPurchaseFreeBonusPending
          : preferCurModeration
          ? cur.firstPurchaseFreeBonusPending
          : Boolean(cur.firstPurchaseFreeBonusPending ?? entry.firstPurchaseFreeBonusPending);

        db.emailFreeLedger[key] = {
          ...cur,
          ...entry,
          primarySub: cur.primarySub || entry.primarySub,
          freeChecksRemaining: mergedFree,
          freeChecksRevoked: mergedRevoked || undefined,
          freeChecksRevokedAt: mergedRevoked ? mergedRevokedAt : undefined,
          freeChecksRevokedReason: mergedRevoked ? mergedRevokedReason : undefined,
          duplicateSuspected: mergedDupSuspected || undefined,
          adminAwardedChecks: mergedAwarded || undefined,
          freeBalanceUpdatedAt: mergedBalTs,
          firstPurchaseFreeBonusPending: mergedBonusPending || undefined,
          firstPurchaseFreeBonusClaimed: mergedBonusClaimed || undefined,
          firstPurchaseFreeBonusClaimedAt: mergedBonusClaimed ? mergedBonusClaimedAt : undefined,
          totalChecksUsed: Math.max(cur.totalChecksUsed || 0, entry.totalChecksUsed || 0),
          claimedAt:
            Date.parse(cur.claimedAt || '') <= Date.parse(entry.claimedAt || '')
              ? cur.claimedAt
              : entry.claimedAt,
          updatedAt:
            Date.parse(cur.updatedAt || '') >= Date.parse(entry.updatedAt || '')
              ? cur.updatedAt
              : entry.updatedAt,
        };
      }
    }
  }

  if (cloud.users) {
    for (const [sub, u] of Object.entries(cloud.users)) {
      if (deletedUserSubSet.has(sub)) continue;
      const cur = db.users[sub];
      if (!cur || Date.parse(u.updatedAt || '') > Date.parse(cur.updatedAt || '')) {
        db.users[sub] = u;
      }
    }
  }
  if (cloud.transactions) {
    for (const [ref, tx] of Object.entries(cloud.transactions)) {
      const cur = db.transactions[ref];
      if (!cur || (tx.status === 'success' && cur.status !== 'success')) {
        db.transactions[ref] = tx;
      }
    }
  }
  if (cloud.licenses) {
    db.licenses = { ...cloud.licenses, ...db.licenses };
  }
  if (cloud.developerApiKeys) {
    for (const [id, k] of Object.entries(cloud.developerApiKeys)) {
      const cur = db.developerApiKeys[id];
      if (!cur) {
        db.developerApiKeys[id] = k;
      } else {
        db.developerApiKeys[id] = {
          ...cur,
          ...k,
          key: Date.parse(cur.lastUsedAt || cur.createdAt) >= Date.parse(k.lastUsedAt || k.createdAt) ? cur.key : k.key,
          keyPreview:
            Date.parse(cur.lastUsedAt || cur.createdAt) >= Date.parse(k.lastUsedAt || k.createdAt)
              ? cur.keyPreview
              : k.keyPreview,
          status: cur.status === 'revoked' || k.status === 'revoked' ? 'revoked' : 'active',
          requestCount: Math.max(cur.requestCount || 0, k.requestCount || 0),
          lastUsedAt:
            Date.parse(cur.lastUsedAt || '') >= Date.parse(k.lastUsedAt || '')
              ? cur.lastUsedAt
              : k.lastUsedAt,
        };
      }
    }
  }
  if (Array.isArray(cloud.adminNotifications)) {
    const byId = new Map<string, AdminNotificationRecord>();
    for (const n of [...db.adminNotifications, ...cloud.adminNotifications]) {
      if (!n?.id) continue;
      const existing = byId.get(n.id);
      if (!existing) {
        byId.set(n.id, n);
      } else {
        byId.set(n.id, { ...existing, ...n, read: Boolean(existing.read || n.read) });
      }
    }
    db.adminNotifications = Array.from(byId.values())
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .slice(0, MAX_ADMIN_NOTIFICATIONS);
  }
  if (Array.isArray(cloud.serviceOrders)) {
    const byId = new Map<string, ServiceOrderRecord>();
    for (const o of [...(db.serviceOrders || []), ...cloud.serviceOrders]) {
      if (o?.id && !deletedServiceOrderSet.has(o.id) && !byId.has(o.id)) {
        byId.set(o.id, o);
      }
    }
    db.serviceOrders = Array.from(byId.values())
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .slice(0, MAX_SERVICE_ORDERS);
  }
  if (cloud.visitorsClearedAt) {
    const curClearedMs = db.visitorsClearedAt ? Date.parse(db.visitorsClearedAt) : 0;
    const cloudClearedMs = Date.parse(cloud.visitorsClearedAt);
    if (Number.isFinite(cloudClearedMs) && cloudClearedMs > curClearedMs) {
      db.visitorsClearedAt = cloud.visitorsClearedAt;
    }
  }
  const visitorsClearedMs = db.visitorsClearedAt ? Date.parse(db.visitorsClearedAt) : 0;
  if (Number.isFinite(visitorsClearedMs) && visitorsClearedMs > 0) {
    for (const [vid, curVisitor] of Object.entries(db.visitors)) {
      if (Date.parse(curVisitor.lastSeenAt || '') <= visitorsClearedMs) {
        delete db.visitors[vid];
      }
    }
  }

  if (cloud.visitors) {
    for (const [vid, v] of Object.entries(cloud.visitors)) {
      if (Number.isFinite(visitorsClearedMs) && visitorsClearedMs > 0 && Date.parse(v.lastSeenAt || '') <= visitorsClearedMs) {
        continue;
      }
      const cur = db.visitors[vid];
      if (!cur) {
        db.visitors[vid] = v;
      } else {
        const newer = Date.parse(v.lastSeenAt || '') >= Date.parse(cur.lastSeenAt || '') ? v : cur;
        const older = newer === v ? cur : v;
        db.visitors[vid] = {
          ...older,
          ...newer,
          userSub: newer.userSub || older.userSub,
          email: newer.email || older.email,
          name: newer.name || older.name,
          accountType:
            newer.accountType === 'registered' || older.accountType === 'registered'
              ? 'registered'
              : newer.accountType === 'guest_paid' || older.accountType === 'guest_paid'
              ? 'guest_paid'
              : 'anonymous',
          visitCount: Math.max(cur.visitCount || 0, v.visitCount || 0),
          checksAttempted: Math.max(cur.checksAttempted || 0, v.checksAttempted || 0),
          checksCompleted: Math.max(cur.checksCompleted || 0, v.checksCompleted || 0),
          firstSeenAt:
            Date.parse(cur.firstSeenAt || '') <= Date.parse(v.firstSeenAt || '')
              ? cur.firstSeenAt
              : v.firstSeenAt,
        };
      }
    }
  }
  if (Array.isArray(cloud.systemEvents)) {
    const byId = new Map<string, SystemEventRecord>();
    for (const ev of [...db.systemEvents, ...cloud.systemEvents]) {
      if (ev?.id && !deletedEventSet.has(ev.id) && !byId.has(ev.id)) {
        byId.set(ev.id, ev);
      }
    }
    db.systemEvents = Array.from(byId.values())
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .slice(0, MAX_SYSTEM_EVENTS);
  }
  if (cloud.activityLogs) {
    const allSubs = new Set([...Object.keys(db.activityLogs), ...Object.keys(cloud.activityLogs)]);
    for (const sub of allSubs) {
      const existing = db.activityLogs[sub] || [];
      const incoming = Array.isArray(cloud.activityLogs[sub]) ? cloud.activityLogs[sub] : [];
      const byId = new Map<string, AccountActivityRecord>();
      for (const item of [...existing, ...incoming]) {
        if (item?.id && !deletedActivitySet.has(`${sub}:${item.id}`) && !byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
      db.activityLogs[sub] = Array.from(byId.values())
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
        .slice(0, MAX_ACCOUNT_ACTIVITY_LOGS);
    }
  }
  if (cloud.pinPockets) {
    const allSubs = new Set([...Object.keys(db.pinPockets), ...Object.keys(cloud.pinPockets)]);
    for (const sub of allSubs) {
      const current = Array.isArray(db.pinPockets[sub]) ? db.pinPockets[sub] : [];
      const incoming = Array.isArray(cloud.pinPockets[sub]) ? cloud.pinPockets[sub] : [];
      const byPin = new Map<string, SavedPinRecord>();

      for (const item of [...current, ...incoming]) {
        const cleanPin = item?.pin ? item.pin.trim().toUpperCase() : '';
        if (!cleanPin || deletedPocketSet.has(`${sub}:${cleanPin}`)) continue;

        const existing = byPin.get(cleanPin);
        if (!existing) {
          byPin.set(cleanPin, { ...item, pin: cleanPin });
        } else {
          const itemMs = Date.parse(item.savedAt || '') || 0;
          const existingMs = Date.parse(existing.savedAt || '') || 0;
          const newer = itemMs > existingMs ? item : existing;
          const older = newer === item ? existing : item;
          byPin.set(cleanPin, {
            ...older,
            ...newer,
            pin: cleanPin,
            idNumber: newer.idNumber || older.idNumber,
            obligations: newer.obligations || older.obligations,
          });
        }
      }

      db.pinPockets[sub] = Array.from(byPin.values())
        .sort((a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0))
        .slice(0, MAX_SAVED_PINS_IN_POCKET);
    }
  }
  if (cloud.vapidKeys && !db.vapidKeys) {
    db.vapidKeys = cloud.vapidKeys;
  }
  if (cloud.pushSubscriptions) {
    db.pushSubscriptions = db.pushSubscriptions || {};
    for (const [k, sub] of Object.entries(cloud.pushSubscriptions)) {
      const cur = db.pushSubscriptions[k];
      if (!cur || Date.parse(sub.updatedAt || '') > Date.parse(cur.updatedAt || '')) {
        db.pushSubscriptions[k] = sub;
      }
    }
  }
  if (cloud.featureFlags && typeof cloud.featureFlags === 'object') {
    const curMs = Date.parse(db.featureFlags?.updatedAt || '') || 0;
    const cloudMs = Date.parse(cloud.featureFlags.updatedAt || '') || 0;
    if (!db.featureFlags || cloudMs >= curMs) {
      db.featureFlags = {
        ...db.featureFlags,
        ...cloud.featureFlags,
      };
    }
  }
  consolidateUsersByEmail(false);
}

export async function ensureStoreHydrated(force = false): Promise<void> {
  if (!isCloudDbConfigured()) {
    hasHydratedFromCloud = true;
    return;
  }

  const now = Date.now();
  if (!force && hasHydratedFromCloud && now - lastCloudHydratedAt < 1500) {
    return;
  }

  if (activeHydrationPromise) {
    return activeHydrationPromise;
  }

  activeHydrationPromise = (async () => {
    try {
      const localHadData =
        Object.keys(db.users).length > 0 ||
        Object.keys(db.visitors).length > 0 ||
        db.systemEvents.length > 0 ||
        (db.serviceOrders || []).length > 0 ||
        Object.keys(db.activityLogs).length > 0;

      const { data: cloudData } = await loadCloudDatabase();
      if (cloudData) {
        const cloudEmpty =
          Object.keys(cloudData.users || {}).length === 0 &&
          Object.keys(cloudData.visitors || {}).length === 0 &&
          (cloudData.systemEvents || []).length === 0 &&
          (cloudData.serviceOrders || []).length === 0 &&
          Object.keys(cloudData.activityLogs || {}).length === 0;

        mergeCloudDb(cloudData);

        if ((cloudEmpty && localHadData) || hasDirtyChanges(dirtyTracker)) {
          if (cloudEmpty && localHadData) {
            dirtyTracker.fullSync = true;
          }
          await schedulePersist();
        }
      } else if (localHadData || hasDirtyChanges(dirtyTracker)) {
        if (localHadData) {
          dirtyTracker.fullSync = true;
        }
        await schedulePersist();
      }

      hasHydratedFromCloud = true;
      lastCloudHydratedAt = Date.now();
    } catch (err) {
      console.warn('[Store] Hydration warning:', (err as Error).message);
    } finally {
      activeHydrationPromise = null;
    }
  })();

  return activeHydrationPromise;
}

async function persistDbToCloud(batch: DirtyMutationBatch): Promise<void> {
  if (!isCloudDbConfigured()) return;

  try {
    const saved = await persistCloudDatabase(db, batch);
    if (saved) {
      lastCloudHydratedAt = Date.now();
      hasHydratedFromCloud = true;
    }
  } catch (err) {
    console.warn('[Store] Cloud persist warning:', (err as Error).message);
    mergeDirtyBatches(dirtyTracker, batch);
  }
}

function schedulePersist(mutator?: (dirty: DirtyMutationBatch) => void): Promise<void> {
  if (mutator) {
    mutator(dirtyTracker);
  }
  const targetSeq = ++persistSeq;
  hasPendingPersist = true;

  writeChain = writeChain
    .then(async () => {
      const batch = takeDirtyBatch(dirtyTracker);
      await persistDbToCloud(batch);
      if (diskPersistenceEnabled && ensureDataDir()) {
        const dbFile = getDbFilePath();
        const tmpFile = `${dbFile}.tmp`;
        await fs.promises.writeFile(tmpFile, JSON.stringify(db, null, 2), 'utf8');
        await fs.promises.rename(tmpFile, dbFile);
      }
      if (targetSeq > flushedSeq) {
        flushedSeq = targetSeq;
      }
    })
    .catch((err) => {
      console.warn('[Store] Persist warning:', (err as Error).message);
    })
    .finally(() => {
      if (flushedSeq >= persistSeq) {
        hasPendingPersist = false;
      }
    });
  return writeChain;
}

export async function flushPersistence(): Promise<void> {
  try {
    let guard = 0;
    while ((flushedSeq < persistSeq || hasPendingPersist) && guard < 4) {
      guard++;
      await writeChain;
    }
  } catch {
    // Non-fatal
  }
}

const PLUS_TAG_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'yahoo.com',
]);

loadDbFromDisk();

export function getFeatureFlags(): {
  vatExemptionLive: boolean;
  importCertificateLive: boolean;
  taxStationLive: boolean;
  updatedAt?: string;
  updatedBy?: string;
} {
  const envVat =
    (process.env.KRA_VAT_EXEMPTION_GO_LIVE || process.env.VAT_EXEMPTION_LIVE || '')
      .trim()
      .toLowerCase() === 'true';
  const envImport =
    (process.env.KRA_IMPORT_CERT_GO_LIVE || process.env.IMPORT_CERTIFICATE_LIVE || '')
      .trim()
      .toLowerCase() === 'true';
  const envStation =
    (process.env.KRA_TAX_STATION_GO_LIVE || process.env.TAX_STATION_LIVE || '')
      .trim()
      .toLowerCase() === 'true';
  return {
    vatExemptionLive:
      typeof db.featureFlags?.vatExemptionLive === 'boolean'
        ? db.featureFlags.vatExemptionLive
        : envVat,
    importCertificateLive:
      typeof db.featureFlags?.importCertificateLive === 'boolean'
        ? db.featureFlags.importCertificateLive
        : envImport,
    taxStationLive:
      typeof db.featureFlags?.taxStationLive === 'boolean'
        ? db.featureFlags.taxStationLive
        : envStation,
    updatedAt: db.featureFlags?.updatedAt,
    updatedBy: db.featureFlags?.updatedBy,
  };
}

export function setVatExemptionLive(
  enabled: boolean,
  updatedBy?: string
): {
  vatExemptionLive: boolean;
  importCertificateLive: boolean;
  taxStationLive: boolean;
  updatedAt: string;
  updatedBy?: string;
} {
  const updatedAt = new Date().toISOString();
  const current = getFeatureFlags();
  db.featureFlags = {
    ...(db.featureFlags || {}),
    vatExemptionLive: Boolean(enabled),
    importCertificateLive: current.importCertificateLive,
    taxStationLive: current.taxStationLive,
    updatedAt,
    updatedBy,
  };
  void schedulePersist((d) => {
    d.metaDirty = true;
  });
  return {
    vatExemptionLive: Boolean(enabled),
    importCertificateLive: current.importCertificateLive,
    taxStationLive: current.taxStationLive,
    updatedAt,
    updatedBy,
  };
}

export function setImportCertificateLive(
  enabled: boolean,
  updatedBy?: string
): {
  vatExemptionLive: boolean;
  importCertificateLive: boolean;
  taxStationLive: boolean;
  updatedAt: string;
  updatedBy?: string;
} {
  const updatedAt = new Date().toISOString();
  const current = getFeatureFlags();
  db.featureFlags = {
    ...(db.featureFlags || {}),
    vatExemptionLive: current.vatExemptionLive,
    importCertificateLive: Boolean(enabled),
    taxStationLive: current.taxStationLive,
    updatedAt,
    updatedBy,
  };
  void schedulePersist((d) => {
    d.metaDirty = true;
  });
  return {
    vatExemptionLive: current.vatExemptionLive,
    importCertificateLive: Boolean(enabled),
    taxStationLive: current.taxStationLive,
    updatedAt,
    updatedBy,
  };
}

export function setTaxStationLive(
  enabled: boolean,
  updatedBy?: string
): {
  vatExemptionLive: boolean;
  importCertificateLive: boolean;
  taxStationLive: boolean;
  updatedAt: string;
  updatedBy?: string;
} {
  const updatedAt = new Date().toISOString();
  const current = getFeatureFlags();
  db.featureFlags = {
    ...(db.featureFlags || {}),
    vatExemptionLive: current.vatExemptionLive,
    importCertificateLive: current.importCertificateLive,
    taxStationLive: Boolean(enabled),
    updatedAt,
    updatedBy,
  };
  void schedulePersist((d) => {
    d.metaDirty = true;
  });
  return {
    vatExemptionLive: current.vatExemptionLive,
    importCertificateLive: current.importCertificateLive,
    taxStationLive: Boolean(enabled),
    updatedAt,
    updatedBy,
  };
}

export function getUserCreditsSummary(user: UserRecord) {
  const isUnlimited = !user.isGuest && isAdminEmail(user.email);
  const totalRemaining = isUnlimited
    ? 999999
    : user.freeChecksRemaining + user.paidChecksRemaining;
  const firstPurchaseFreeBonusClaimed = Boolean(user.firstPurchaseFreeBonusClaimed);
  const firstPurchaseFreeBonusPending = Boolean(
    !user.isGuest &&
      !isAdminEmail(user.email) &&
      user.firstPurchaseFreeBonusPending &&
      !firstPurchaseFreeBonusClaimed &&
      !user.freeChecksRevoked
  );
  return {
    freeChecksRemaining: user.freeChecksRemaining,
    paidChecksRemaining: user.paidChecksRemaining,
    totalRemaining,
    totalChecksUsed: user.totalChecksUsed,
    freeAllowance:
      user.isGuest || user.freeChecksRevoked || firstPurchaseFreeBonusPending
        ? 0
        : FREE_CHECKS_ALLOWANCE,
    isGuest: Boolean(user.isGuest),
    isUnlimited,
    freeChecksRevoked: Boolean(user.freeChecksRevoked),
    duplicateSuspected: Boolean(user.duplicateSuspected),
    blocked: Boolean(user.blocked),
    firstPurchaseFreeBonusPending,
    firstPurchaseFreeBonusClaimed,
    firstPurchaseBonusMinKes: FIRST_PURCHASE_FREE_BONUS_MIN_KES,
    guestEligibleForFirstPurchaseBonus: Boolean(user.isGuest && user.hasQualifyingFirstPurchase),
  };
}

export function formatNairobiFullTimestamp(date: Date = new Date()): string {
  return date.toLocaleString('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function isSyntheticSystemEmail(email?: string | null): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return true;
  return (
    clean.endsWith('@user.local') ||
    clean.endsWith('@krachecker.mwashcyber.co.ke') ||
    clean.endsWith('@guest.krapinchecker.com') ||
    clean === 'mwashcyber@gmail.com'
  );
}

export function formatActorDisplayName(
  name?: string | null,
  fallback = 'Customer',
  email?: string | null
): string {
  const rawName = (name || '').trim();
  if (rawName && !rawName.includes('@')) {
    return rawName;
  }
  if (rawName && rawName.includes('@')) {
    const local = rawName.split('@')[0]?.trim();
    if (local && !/^(guest|mpesa\.\d+|mwashcyber)$/i.test(local)) {
      return local;
    }
  }
  const rawEmail = (email || '').trim();
  if (rawEmail && rawEmail.includes('@') && !isSyntheticSystemEmail(rawEmail)) {
    const local = rawEmail.split('@')[0]?.trim();
    if (local) return local;
  }
  return fallback;
}

export function normalizeEmailForIdentity(email?: string | null): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@') || isSyntheticSystemEmail(clean)) return '';
  const atIdx = clean.lastIndexOf('@');
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);
  if (!local || !domain) return '';

  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }
  if (PLUS_TAG_DOMAINS.has(domain)) {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) {
      local = local.slice(0, plusIdx);
    }
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

function hasAdminManagedFreeBalance(
  record?: Pick<UserRecord | EmailFreeLedgerRecord, 'freeBalanceUpdatedAt' | 'adminAwardedChecks' | 'freeChecksRevoked'> | null
): boolean {
  if (!record) return false;
  return Boolean(
    record.freeBalanceUpdatedAt ||
      (record.adminAwardedChecks && record.adminAwardedChecks > 0) ||
      record.freeChecksRevoked
  );
}

function syncEmailFreeLedgerForUser(user: UserRecord): void {
  if (user.isGuest) return;
  const emailKey = normalizeEmailForIdentity(user.email);
  if (!emailKey) return;

  db.emailFreeLedger = db.emailFreeLedger || {};
  const existing = db.emailFreeLedger[emailKey];
  const now = new Date().toISOString();

  if (!existing) {
    const isAdminManaged = hasAdminManagedFreeBalance(user);
    const initialFree = user.freeChecksRevoked
      ? 0
      : isAdminManaged
      ? Math.max(0, user.freeChecksRemaining)
      : Math.max(0, Math.min(FREE_CHECKS_ALLOWANCE, user.freeChecksRemaining));
    db.emailFreeLedger[emailKey] = {
      emailKey,
      primarySub: user.sub,
      freeChecksRemaining: initialFree,
      totalChecksUsed: Math.max(0, user.totalChecksUsed),
      freeChecksRevoked: user.freeChecksRevoked || undefined,
      freeChecksRevokedAt: user.freeChecksRevoked ? user.freeChecksRevokedAt : undefined,
      freeChecksRevokedReason: user.freeChecksRevoked ? user.freeChecksRevokedReason : undefined,
      duplicateSuspected: user.duplicateSuspected || undefined,
      adminAwardedChecks: user.adminAwardedChecks || undefined,
      freeBalanceUpdatedAt: user.freeBalanceUpdatedAt,
      firstPurchaseFreeBonusPending: user.firstPurchaseFreeBonusClaimed
        ? undefined
        : user.firstPurchaseFreeBonusPending || undefined,
      firstPurchaseFreeBonusClaimed: user.firstPurchaseFreeBonusClaimed || undefined,
      firstPurchaseFreeBonusClaimedAt: user.firstPurchaseFreeBonusClaimedAt,
      claimedAt: user.createdAt || now,
      updatedAt: user.updatedAt || now,
    };
    return;
  }

  const userBalTs = Date.parse(user.freeBalanceUpdatedAt || '') || 0;
  const ledgerBalTs = Date.parse(existing.freeBalanceUpdatedAt || '') || 0;

  if (existing.firstPurchaseFreeBonusClaimed || user.firstPurchaseFreeBonusClaimed) {
    existing.firstPurchaseFreeBonusClaimed = true;
    existing.firstPurchaseFreeBonusPending = undefined;
    existing.firstPurchaseFreeBonusClaimedAt =
      existing.firstPurchaseFreeBonusClaimedAt || user.firstPurchaseFreeBonusClaimedAt || now;
    user.firstPurchaseFreeBonusClaimed = true;
    user.firstPurchaseFreeBonusPending = undefined;
    user.firstPurchaseFreeBonusClaimedAt = existing.firstPurchaseFreeBonusClaimedAt;
  } else if (existing.firstPurchaseFreeBonusPending || user.firstPurchaseFreeBonusPending) {
    if (!existing.freeChecksRevoked && !user.freeChecksRevoked) {
      existing.firstPurchaseFreeBonusPending = true;
      user.firstPurchaseFreeBonusPending = true;
    } else {
      existing.firstPurchaseFreeBonusPending = undefined;
      user.firstPurchaseFreeBonusPending = undefined;
    }
  }

  if (userBalTs > ledgerBalTs) {
    existing.freeChecksRemaining = user.freeChecksRevoked
      ? 0
      : Math.max(0, user.freeChecksRemaining);
    existing.freeChecksRevoked = user.freeChecksRevoked || undefined;
    existing.freeChecksRevokedAt = user.freeChecksRevoked ? user.freeChecksRevokedAt : undefined;
    existing.freeChecksRevokedReason = user.freeChecksRevoked
      ? user.freeChecksRevokedReason
      : undefined;
    existing.duplicateSuspected = user.duplicateSuspected || undefined;
    existing.adminAwardedChecks = Math.max(
      existing.adminAwardedChecks || 0,
      user.adminAwardedChecks || 0
    ) || undefined;
    existing.freeBalanceUpdatedAt = user.freeBalanceUpdatedAt;
  } else if (ledgerBalTs > userBalTs) {
    user.freeChecksRevoked = existing.freeChecksRevoked || undefined;
    user.freeChecksRevokedAt = existing.freeChecksRevoked ? existing.freeChecksRevokedAt : undefined;
    user.freeChecksRevokedReason = existing.freeChecksRevoked
      ? existing.freeChecksRevokedReason
      : undefined;
    user.duplicateSuspected = existing.duplicateSuspected || user.duplicateSuspected || undefined;
    user.adminAwardedChecks = Math.max(
      existing.adminAwardedChecks || 0,
      user.adminAwardedChecks || 0
    ) || undefined;
    user.freeBalanceUpdatedAt = existing.freeBalanceUpdatedAt;
    if (existing.freeChecksRevoked) {
      existing.freeChecksRemaining = 0;
      user.freeChecksRemaining = 0;
    } else {
      const reconciled = Math.min(
        Math.max(0, existing.freeChecksRemaining),
        Math.max(0, user.freeChecksRemaining)
      );
      // If existing ledger was explicitly awarded/set/unlocked more recently, honor its balance
      existing.freeChecksRemaining = Math.max(0, existing.freeChecksRemaining);
      user.freeChecksRemaining =
        user.totalChecksUsed > (existing.totalChecksUsed || 0)
          ? reconciled
          : existing.freeChecksRemaining;
      existing.freeChecksRemaining = user.freeChecksRemaining;
    }
  } else {
    if (existing.freeChecksRevoked || user.freeChecksRevoked) {
      existing.freeChecksRevoked = true;
      existing.freeChecksRemaining = 0;
      user.freeChecksRevoked = true;
      user.freeChecksRemaining = 0;
      user.freeChecksRevokedAt = user.freeChecksRevokedAt || existing.freeChecksRevokedAt;
      user.freeChecksRevokedReason =
        user.freeChecksRevokedReason || existing.freeChecksRevokedReason;
      existing.freeChecksRevokedAt = user.freeChecksRevokedAt;
      existing.freeChecksRevokedReason = user.freeChecksRevokedReason;
    } else {
      existing.freeChecksRemaining = Math.min(
        existing.freeChecksRemaining,
        Math.max(0, user.freeChecksRemaining)
      );
      if (user.freeChecksRemaining > existing.freeChecksRemaining) {
        user.freeChecksRemaining = existing.freeChecksRemaining;
      }
    }
    if (user.duplicateSuspected || existing.duplicateSuspected) {
      existing.duplicateSuspected = true;
      user.duplicateSuspected = true;
    }
    const maxAwarded = Math.max(existing.adminAwardedChecks || 0, user.adminAwardedChecks || 0);
    if (maxAwarded > 0) {
      existing.adminAwardedChecks = maxAwarded;
      user.adminAwardedChecks = maxAwarded;
    }
  }

  existing.primarySub = user.sub;
  existing.totalChecksUsed = Math.max(existing.totalChecksUsed || 0, user.totalChecksUsed || 0);
  existing.updatedAt = user.updatedAt || now;
}

function migrateSubRecords(fromSub: string, toSub: string): void {
  if (!fromSub || !toSub || fromSub === toSub) return;

  // Migrate PIN Pocket
  const fromPocket = db.pinPockets[fromSub] || [];
  if (fromPocket.length > 0) {
    const targetPocket = db.pinPockets[toSub] || [];
    const byPin = new Map<string, SavedPinRecord>();
    for (const item of [...targetPocket, ...fromPocket]) {
      const cleanPin = item?.pin ? item.pin.trim().toUpperCase() : '';
      if (cleanPin && !byPin.has(cleanPin)) {
        byPin.set(cleanPin, { ...item, pin: cleanPin });
      }
    }
    db.pinPockets[toSub] = Array.from(byPin.values())
      .sort((a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0))
      .slice(0, MAX_SAVED_PINS_IN_POCKET);
  }
  delete db.pinPockets[fromSub];

  // Migrate Activity Logs
  const fromLogs = db.activityLogs[fromSub] || [];
  if (fromLogs.length > 0) {
    const targetLogs = db.activityLogs[toSub] || [];
    const byId = new Map<string, AccountActivityRecord>();
    for (const log of [...targetLogs, ...fromLogs]) {
      if (log?.id && !byId.has(log.id)) {
        byId.set(log.id, log);
      }
    }
    db.activityLogs[toSub] = Array.from(byId.values())
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .slice(0, MAX_ACCOUNT_ACTIVITY_LOGS);
  }
  delete db.activityLogs[fromSub];

  // Migrate Transactions, Service Orders, Developer API Keys, Push Subscriptions, Visitors, Events
  for (const tx of Object.values(db.transactions)) {
    if (tx.userSub === fromSub) tx.userSub = toSub;
  }
  for (const order of db.serviceOrders || []) {
    if (order.userSub === fromSub) order.userSub = toSub;
  }
  for (const apiKey of Object.values(db.developerApiKeys)) {
    if (apiKey.userSub === fromSub) apiKey.userSub = toSub;
  }
  for (const pushSub of Object.values(db.pushSubscriptions || {})) {
    if (pushSub.userSub === fromSub) pushSub.userSub = toSub;
  }
  for (const visitor of Object.values(db.visitors)) {
    if (visitor.userSub === fromSub) visitor.userSub = toSub;
  }
  for (const ev of db.systemEvents) {
    if (ev.userSub === fromSub) ev.userSub = toSub;
  }
}

export function consolidateUsersByEmail(persistChanges = false): boolean {
  const groups = new Map<string, UserRecord[]>();
  for (const user of Object.values(db.users)) {
    if (!user || user.isGuest || user.sub.startsWith('guest:')) continue;
    const key = normalizeEmailForIdentity(user.email);
    if (!key) continue;
    const list = groups.get(key) || [];
    list.push(user);
    groups.set(key, list);
  }

  let changed = false;
  db.deletedUserSubs = db.deletedUserSubs || [];
  const deletedSet = new Set(db.deletedUserSubs);

  for (const [emailKey, accounts] of groups.entries()) {
    if (accounts.length <= 1) {
      if (accounts[0]) {
        const ledger = db.emailFreeLedger?.[emailKey];
        const userBalTs = Date.parse(accounts[0].freeBalanceUpdatedAt || '') || 0;
        const ledgerBalTs = Date.parse(ledger?.freeBalanceUpdatedAt || '') || 0;
        if (ledger && ledgerBalTs >= userBalTs) {
          if (ledger.freeChecksRevoked && (!accounts[0].freeChecksRevoked || accounts[0].freeChecksRemaining > 0)) {
            accounts[0].freeChecksRemaining = 0;
            accounts[0].freeChecksRevoked = true;
            accounts[0].freeChecksRevokedAt = ledger.freeChecksRevokedAt;
            accounts[0].freeChecksRevokedReason = ledger.freeChecksRevokedReason;
            accounts[0].duplicateSuspected = Boolean(ledger.duplicateSuspected || accounts[0].duplicateSuspected);
            accounts[0].freeBalanceUpdatedAt = ledger.freeBalanceUpdatedAt;
            changed = true;
          } else if (accounts[0].freeChecksRemaining > ledger.freeChecksRemaining && ledgerBalTs > userBalTs) {
            accounts[0].freeChecksRemaining = ledger.freeChecksRemaining;
            changed = true;
          } else if (!hasAdminManagedFreeBalance(accounts[0]) && accounts[0].freeChecksRemaining > ledger.freeChecksRemaining) {
            accounts[0].freeChecksRemaining = ledger.freeChecksRemaining;
            changed = true;
          }
        }
        syncEmailFreeLedgerForUser(accounts[0]);
      }
      continue;
    }

    // Pick single canonical primary account: Admin first, else earliest createdAt
    accounts.sort((a, b) => {
      const aAdmin = isAdminEmail(a.email) ? 1 : 0;
      const bAdmin = isAdminEmail(b.email) ? 1 : 0;
      if (aAdmin !== bAdmin) return bAdmin - aAdmin;
      return (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
    });

    const primary = accounts[0];
    const duplicates = accounts.slice(1);
    const linkedSubs = new Set<string>([primary.sub, ...(primary.linkedSubs || [])]);
    const creditedRefs = new Set<string>(primary.creditedRefs || []);

    let totalPaidRemaining = Math.max(0, primary.paidChecksRemaining || 0);
    let totalChecksUsed = Math.max(0, primary.totalChecksUsed || 0);
    let totalFreeConsumed = Math.max(0, FREE_CHECKS_ALLOWANCE - (primary.freeChecksRemaining ?? FREE_CHECKS_ALLOWANCE));
    let anyBlocked = Boolean(primary.blocked);
    let latestBlockedSource = primary.blocked ? primary : undefined;
    let anyDupSuspected = Boolean(primary.duplicateSuspected);
    let maxAwardedChecks = Math.max(0, primary.adminAwardedChecks || 0);

    // Find newest admin-managed moderation decision across primary, duplicates, and ledger
    const existingLedger = db.emailFreeLedger?.[emailKey];
    let latestModerationRecord: {
      ts: number;
      freeChecksRemaining: number;
      freeChecksRevoked?: boolean;
      freeChecksRevokedAt?: string;
      freeChecksRevokedReason?: string;
      duplicateSuspected?: boolean;
      freeBalanceUpdatedAt?: string;
    } | null = primary.freeBalanceUpdatedAt
      ? {
          ts: Date.parse(primary.freeBalanceUpdatedAt) || 0,
          freeChecksRemaining: primary.freeChecksRemaining,
          freeChecksRevoked: primary.freeChecksRevoked,
          freeChecksRevokedAt: primary.freeChecksRevokedAt,
          freeChecksRevokedReason: primary.freeChecksRevokedReason,
          duplicateSuspected: primary.duplicateSuspected,
          freeBalanceUpdatedAt: primary.freeBalanceUpdatedAt,
        }
      : null;

    if (existingLedger?.freeBalanceUpdatedAt) {
      const ts = Date.parse(existingLedger.freeBalanceUpdatedAt) || 0;
      if (!latestModerationRecord || ts > latestModerationRecord.ts) {
        latestModerationRecord = {
          ts,
          freeChecksRemaining: existingLedger.freeChecksRemaining,
          freeChecksRevoked: existingLedger.freeChecksRevoked,
          freeChecksRevokedAt: existingLedger.freeChecksRevokedAt,
          freeChecksRevokedReason: existingLedger.freeChecksRevokedReason,
          duplicateSuspected: existingLedger.duplicateSuspected,
          freeBalanceUpdatedAt: existingLedger.freeBalanceUpdatedAt,
        };
      }
      maxAwardedChecks = Math.max(maxAwardedChecks, existingLedger.adminAwardedChecks || 0);
    }

    for (const dup of duplicates) {
      linkedSubs.add(dup.sub);
      for (const s of dup.linkedSubs || []) linkedSubs.add(s);
      for (const ref of dup.creditedRefs || []) creditedRefs.add(ref);
      totalPaidRemaining += Math.max(0, dup.paidChecksRemaining || 0);
      totalChecksUsed += Math.max(0, dup.totalChecksUsed || 0);
      totalFreeConsumed += Math.max(0, FREE_CHECKS_ALLOWANCE - (dup.freeChecksRemaining ?? FREE_CHECKS_ALLOWANCE));
      if (dup.blocked && !isAdminEmail(primary.email)) {
        anyBlocked = true;
        if (!latestBlockedSource) latestBlockedSource = dup;
      }
      if (dup.duplicateSuspected) anyDupSuspected = true;
      maxAwardedChecks = Math.max(maxAwardedChecks, dup.adminAwardedChecks || 0);
      if (dup.freeBalanceUpdatedAt) {
        const ts = Date.parse(dup.freeBalanceUpdatedAt) || 0;
        if (!latestModerationRecord || ts > latestModerationRecord.ts) {
          latestModerationRecord = {
            ts,
            freeChecksRemaining: dup.freeChecksRemaining,
            freeChecksRevoked: dup.freeChecksRevoked,
            freeChecksRevokedAt: dup.freeChecksRevokedAt,
            freeChecksRevokedReason: dup.freeChecksRevokedReason,
            duplicateSuspected: dup.duplicateSuspected,
            freeBalanceUpdatedAt: dup.freeBalanceUpdatedAt,
          };
        }
      }

      if (!primary.picture && dup.picture) primary.picture = dup.picture;
      if ((!primary.name || primary.name === 'KRA Checker User') && dup.name) primary.name = dup.name;

      migrateSubRecords(dup.sub, primary.sub);
      delete db.users[dup.sub];
      deletedSet.add(dup.sub);
      dirtyTracker.deleteUserSubs.add(dup.sub);
    }

    const anyBonusClaimed =
      Boolean(primary.firstPurchaseFreeBonusClaimed || existingLedger?.firstPurchaseFreeBonusClaimed) ||
      duplicates.some((d) => Boolean(d.firstPurchaseFreeBonusClaimed));
    const anyBonusPending =
      !anyBonusClaimed &&
      (Boolean(primary.firstPurchaseFreeBonusPending || existingLedger?.firstPurchaseFreeBonusPending) ||
        duplicates.some((d) => Boolean(d.firstPurchaseFreeBonusPending)));

    if (anyBonusClaimed) {
      primary.firstPurchaseFreeBonusClaimed = true;
      primary.firstPurchaseFreeBonusPending = undefined;
      primary.firstPurchaseFreeBonusClaimedAt =
        primary.firstPurchaseFreeBonusClaimedAt ||
        existingLedger?.firstPurchaseFreeBonusClaimedAt ||
        duplicates.find((d) => d.firstPurchaseFreeBonusClaimedAt)?.firstPurchaseFreeBonusClaimedAt;
    } else if (anyBonusPending) {
      primary.firstPurchaseFreeBonusPending = true;
    }

    const anyRevokedFallback =
      Boolean(primary.freeChecksRevoked || existingLedger?.freeChecksRevoked) ||
      duplicates.some((d) => Boolean(d.freeChecksRevoked));

    if (latestModerationRecord) {
      primary.freeChecksRevoked = latestModerationRecord.freeChecksRevoked || undefined;
      primary.freeChecksRevokedAt = latestModerationRecord.freeChecksRevoked
        ? latestModerationRecord.freeChecksRevokedAt
        : undefined;
      primary.freeChecksRevokedReason = latestModerationRecord.freeChecksRevoked
        ? latestModerationRecord.freeChecksRevokedReason
        : undefined;
      primary.freeBalanceUpdatedAt = latestModerationRecord.freeBalanceUpdatedAt;
      primary.freeChecksRemaining = primary.freeChecksRevoked
        ? 0
        : Math.max(0, latestModerationRecord.freeChecksRemaining);
    } else if (anyRevokedFallback) {
      primary.freeChecksRevoked = true;
      primary.freeChecksRemaining = 0;
      primary.firstPurchaseFreeBonusPending = undefined;
    } else if (anyBonusPending && maxAwardedChecks <= 0) {
      primary.freeChecksRemaining = 0;
    } else {
      const ledgerRemaining = existingLedger?.freeChecksRemaining;
      const computedFree = Math.max(0, FREE_CHECKS_ALLOWANCE - totalFreeConsumed);
      primary.freeChecksRemaining =
        typeof ledgerRemaining === 'number' ? Math.min(computedFree, ledgerRemaining) : computedFree;
    }

    if (anyBlocked && !isAdminEmail(primary.email) && latestBlockedSource) {
      primary.blocked = true;
      primary.blockedAt = primary.blockedAt || latestBlockedSource.blockedAt;
      primary.blockedBy = primary.blockedBy || latestBlockedSource.blockedBy;
      primary.blockedReason = primary.blockedReason || latestBlockedSource.blockedReason;
    }
    if (anyDupSuspected || existingLedger?.duplicateSuspected) {
      primary.duplicateSuspected = true;
    }
    if (maxAwardedChecks > 0) {
      primary.adminAwardedChecks = maxAwardedChecks;
    }

    primary.paidChecksRemaining = totalPaidRemaining;
    primary.totalChecksUsed = totalChecksUsed;
    primary.linkedSubs = Array.from(linkedSubs);
    primary.creditedRefs = Array.from(creditedRefs).slice(-25);
    primary.updatedAt = new Date().toISOString();

    syncEmailFreeLedgerForUser(primary);
    dirtyTracker.users.add(primary.sub);
    dirtyTracker.pinPocketSubs.add(primary.sub);
    dirtyTracker.activityLogSubs.add(primary.sub);
    dirtyTracker.emailLedgerKeys.add(emailKey);
    dirtyTracker.metaDirty = true;
    changed = true;
  }

  db.deletedUserSubs = Array.from(deletedSet).slice(-5000);
  if (changed && persistChanges) {
    void schedulePersist((d) => {
      d.fullSync = true;
      d.metaDirty = true;
    });
  }
  return changed;
}

export function findCanonicalLoginUser(sub?: string | null, email?: string | null): UserRecord | null {
  if (sub && db.users[sub] && !db.users[sub].isGuest) {
    return db.users[sub];
  }
  if (sub) {
    for (const u of Object.values(db.users)) {
      if (!u.isGuest && Array.isArray(u.linkedSubs) && u.linkedSubs.includes(sub)) {
        return u;
      }
    }
  }
  const emailKey = normalizeEmailForIdentity(email);
  if (emailKey) {
    for (const u of Object.values(db.users)) {
      if (!u.isGuest && !u.sub.startsWith('guest:') && normalizeEmailForIdentity(u.email) === emailKey) {
        return u;
      }
    }
  }
  return null;
}

export function getUserBySub(sub: string): UserRecord | null {
  if (db.users[sub]) return db.users[sub];
  for (const u of Object.values(db.users)) {
    if (!u.isGuest && Array.isArray(u.linkedSubs) && u.linkedSubs.includes(sub)) {
      return u;
    }
  }
  return null;
}

export function hydrateUserFromSession(session: SessionPayload): UserRecord {
  const isGuest = Boolean(session.isGuest || session.sub.startsWith('guest:'));
  if (!isGuest) {
    const canonical = findCanonicalLoginUser(session.sub, session.email);
    if (canonical) {
      if (session.sub && session.sub !== canonical.sub && !(canonical.linkedSubs || []).includes(session.sub)) {
        canonical.linkedSubs = Array.from(new Set([canonical.sub, ...(canonical.linkedSubs || []), session.sub]));
        void schedulePersist((d) => {
          d.users.add(canonical.sub);
        });
      }
      return canonical;
    }
  }

  const existing = db.users[session.sub];
  const sessionUpdatedMs = session.updatedAt ? Date.parse(session.updatedAt) : 0;
  const existingUpdatedMs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;

  if (existing && (!sessionUpdatedMs || existingUpdatedMs >= sessionUpdatedMs)) {
    return existing;
  }

  const now = session.updatedAt || new Date().toISOString();
  const emailKey = !isGuest ? normalizeEmailForIdentity(session.email) : '';
  const ledger = emailKey ? db.emailFreeLedger?.[emailKey] : undefined;
  const rawFreeRemaining =
    typeof session.freeChecksRemaining === 'number'
      ? Math.max(0, session.freeChecksRemaining)
      : 0;

  let resolvedFreeRemaining = rawFreeRemaining;
  if (ledger) {
    if (ledger.freeChecksRevoked) {
      resolvedFreeRemaining = 0;
    } else if (hasAdminManagedFreeBalance(ledger)) {
      const ledgerBalTs = Date.parse(ledger.freeBalanceUpdatedAt || '') || 0;
      resolvedFreeRemaining =
        ledgerBalTs >= sessionUpdatedMs
          ? Math.max(0, ledger.freeChecksRemaining)
          : Math.max(0, rawFreeRemaining);
    } else {
      resolvedFreeRemaining = Math.min(rawFreeRemaining, ledger.freeChecksRemaining);
    }
  }

  const hydrated: UserRecord = {
    sub: session.sub,
    linkedSubs: isGuest ? undefined : [session.sub],
    email: session.email,
    name: session.name || (isGuest ? 'Paid Check Pass' : session.email.split('@')[0] || 'KRA Checker User'),
    picture: session.picture,
    isGuest,
    freeChecksRemaining: resolvedFreeRemaining,
    paidChecksRemaining:
      typeof session.paidChecksRemaining === 'number'
        ? Math.max(0, session.paidChecksRemaining)
        : 0,
    totalChecksUsed:
      typeof session.totalChecksUsed === 'number'
        ? Math.max(0, session.totalChecksUsed)
        : 0,
    creditedRefs: Array.isArray(session.creditedRefs) ? [...session.creditedRefs] : existing?.creditedRefs || [],
    blocked: existing?.blocked,
    blockedAt: existing?.blockedAt,
    blockedBy: existing?.blockedBy,
    blockedReason: existing?.blockedReason,
    duplicateSuspected: ledger?.duplicateSuspected || existing?.duplicateSuspected,
    freeChecksRevoked: ledger?.freeChecksRevoked || existing?.freeChecksRevoked,
    freeChecksRevokedAt: ledger?.freeChecksRevokedAt || existing?.freeChecksRevokedAt,
    freeChecksRevokedReason: ledger?.freeChecksRevokedReason || existing?.freeChecksRevokedReason,
    adminAwardedChecks: ledger?.adminAwardedChecks ?? existing?.adminAwardedChecks,
    freeBalanceUpdatedAt: ledger?.freeBalanceUpdatedAt || existing?.freeBalanceUpdatedAt,
    firstPurchaseFreeBonusPending:
      ledger?.firstPurchaseFreeBonusClaimed || existing?.firstPurchaseFreeBonusClaimed
        ? undefined
        : ledger?.firstPurchaseFreeBonusPending ?? existing?.firstPurchaseFreeBonusPending,
    firstPurchaseFreeBonusClaimed:
      ledger?.firstPurchaseFreeBonusClaimed ?? existing?.firstPurchaseFreeBonusClaimed,
    firstPurchaseFreeBonusClaimedAt:
      ledger?.firstPurchaseFreeBonusClaimedAt ?? existing?.firstPurchaseFreeBonusClaimedAt,
    hasQualifyingFirstPurchase: existing?.hasQualifyingFirstPurchase,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  db.users[session.sub] = hydrated;
  if (!isGuest) syncEmailFreeLedgerForUser(hydrated);
  void schedulePersist((d) => {
    d.users.add(session.sub);
    if (emailKey) d.emailLedgerKeys.add(emailKey);
  });
  return hydrated;
}

function normalizeTrackableIp(ip?: string): string {
  const raw = (ip || '').trim().replace(/^::ffff:/i, '');
  if (
    !raw ||
    raw === 'unknown' ||
    raw === '::1' ||
    raw === '127.0.0.1' ||
    raw === '0.0.0.0' ||
    raw === 'localhost'
  ) {
    return '';
  }
  return raw;
}

function findNonGuestAccountsMatchingIp(
  cleanIp: string,
  excludeEmail?: string,
  excludeSub?: string
): string[] {
  if (!cleanIp) return [];
  const excludeKey = normalizeEmailForIdentity(excludeEmail);
  const matchingEmails = new Set<string>();

  const subsByIp = new Set<string>();
  const emailKeysByIp = new Set<string>();

  for (const v of Object.values(db.visitors || {})) {
    const vIp = normalizeTrackableIp(v.ip);
    if (vIp !== cleanIp) continue;
    if (v.userSub && !v.userSub.startsWith('guest:')) subsByIp.add(v.userSub);
    const ek = normalizeEmailForIdentity(v.email);
    if (ek && v.accountType === 'registered') emailKeysByIp.add(ek);
  }

  for (const ev of db.systemEvents || []) {
    const evIp = normalizeTrackableIp(ev.ip);
    if (evIp !== cleanIp) continue;
    if (ev.userSub && !ev.userSub.startsWith('guest:')) subsByIp.add(ev.userSub);
    const ek = normalizeEmailForIdentity(ev.email);
    if (ek && ev.accountType === 'registered') emailKeysByIp.add(ek);
  }

  for (const u of Object.values(db.users || {})) {
    if (!u || u.isGuest) continue;
    if (excludeSub && (u.sub === excludeSub || u.linkedSubs?.includes(excludeSub))) continue;
    const uEmailKey = normalizeEmailForIdentity(u.email);
    if (excludeKey && uEmailKey && uEmailKey === excludeKey) continue;
    if (isAdminEmail(u.email)) continue;

    const uSignupIp = normalizeTrackableIp(u.signupIp);
    const uLastIp = normalizeTrackableIp(u.lastIp);
    const matchedDirect = uSignupIp === cleanIp || uLastIp === cleanIp;
    const matchedSub =
      subsByIp.has(u.sub) || (Array.isArray(u.linkedSubs) && u.linkedSubs.some((ls) => subsByIp.has(ls)));
    const matchedEmail = Boolean(uEmailKey && emailKeysByIp.has(uEmailKey));

    if (matchedDirect || matchedSub || matchedEmail) {
      matchingEmails.add(u.email || u.sub);
    }
  }

  // Also catch cases where a registered email exists on that IP in event history before user object sync
  for (const ek of emailKeysByIp) {
    if (excludeKey && ek === excludeKey) continue;
    const ledger = db.emailFreeLedger?.[ek];
    if (ledger) {
      matchingEmails.add(ek);
    }
  }

  return Array.from(matchingEmails);
}

export function upsertLoginUser(profile: {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  ip?: string;
}): UserRecord {
  consolidateUsersByEmail(false);

  const now = new Date().toISOString();
  const cleanIp = normalizeTrackableIp(profile.ip);
  const existing = findCanonicalLoginUser(profile.sub, profile.email);

  // IMPORTANT: Never alter free/paid balances or revoke free checks on pre-existing users.
  if (existing) {
    const linked = new Set<string>([existing.sub, ...(existing.linkedSubs || []), profile.sub]);
    existing.linkedSubs = Array.from(linked);
    if (
      !existing.email ||
      existing.email.endsWith('@user.local') ||
      existing.email.endsWith('@krachecker.mwashcyber.co.ke')
    ) {
      existing.email = profile.email || existing.email;
    }
    existing.name = profile.name || existing.name;
    if (profile.picture) existing.picture = profile.picture;
    existing.isGuest = false;
    if (cleanIp) {
      if (!existing.signupIp) existing.signupIp = cleanIp;
      existing.lastIp = cleanIp;
    }
    existing.updatedAt = now;

    const emailKey = normalizeEmailForIdentity(existing.email || profile.email);
    const ledger = emailKey ? db.emailFreeLedger?.[emailKey] : undefined;
    if (ledger) {
      if (ledger.freeChecksRevoked && (!existing.freeBalanceUpdatedAt || (Date.parse(ledger.freeBalanceUpdatedAt || '') || 0) >= (Date.parse(existing.freeBalanceUpdatedAt || '') || 0))) {
        existing.freeChecksRevoked = true;
        existing.freeChecksRemaining = 0;
        existing.duplicateSuspected = Boolean(ledger.duplicateSuspected || existing.duplicateSuspected);
      } else if (!hasAdminManagedFreeBalance(existing) && !hasAdminManagedFreeBalance(ledger) && existing.freeChecksRemaining > ledger.freeChecksRemaining) {
        existing.freeChecksRemaining = ledger.freeChecksRemaining;
      }
    }
    syncEmailFreeLedgerForUser(existing);

    void schedulePersist((d) => {
      d.users.add(existing.sub);
      if (emailKey) d.emailLedgerKeys.add(emailKey);
    });
    return existing;
  }

  const emailKey = normalizeEmailForIdentity(profile.email);
  const priorLedger = emailKey ? db.emailFreeLedger?.[emailKey] : undefined;

  let ipDuplicateAccounts: string[] = [];
  if (!priorLedger && cleanIp && !isAdminEmail(profile.email)) {
    ipDuplicateAccounts = findNonGuestAccountsMatchingIp(cleanIp, profile.email, profile.sub);
  }
  const shouldWithholdNewUserFreeChecks = !priorLedger && ipDuplicateAccounts.length > 0;

  // New accounts start with 0 free checks and unlock 10 free checks ONLY on their first purchase >= KSh 50.
  // Existing / old accounts with a priorLedger keep their exact existing balance unaffected.
  const startingFreeChecks = priorLedger
    ? priorLedger.freeChecksRevoked
      ? 0
      : hasAdminManagedFreeBalance(priorLedger)
      ? Math.max(0, priorLedger.freeChecksRemaining)
      : Math.max(0, Math.min(FREE_CHECKS_ALLOWANCE, priorLedger.freeChecksRemaining))
    : 0;

  const isBrandNewEligibleAccount =
    !priorLedger && !shouldWithholdNewUserFreeChecks && !isAdminEmail(profile.email);

  const created: UserRecord = {
    sub: profile.sub,
    linkedSubs: [profile.sub],
    email: profile.email,
    name: profile.name || profile.email.split('@')[0] || 'KRA Checker User',
    picture: profile.picture,
    isGuest: false,
    freeChecksRemaining: startingFreeChecks,
    paidChecksRemaining: 0,
    totalChecksUsed: priorLedger?.totalChecksUsed || 0,
    creditedRefs: [],
    duplicateSuspected: priorLedger?.duplicateSuspected || shouldWithholdNewUserFreeChecks || undefined,
    freeChecksRevoked: priorLedger?.freeChecksRevoked || shouldWithholdNewUserFreeChecks || undefined,
    freeChecksRevokedAt: priorLedger?.freeChecksRevokedAt || (shouldWithholdNewUserFreeChecks ? now : undefined),
    freeChecksRevokedReason:
      priorLedger?.freeChecksRevokedReason ||
      (shouldWithholdNewUserFreeChecks
        ? `Free checks automatically withheld: IP ${cleanIp} already used by another account (${ipDuplicateAccounts.slice(0, 2).join(', ')}).`
        : undefined),
    adminAwardedChecks: priorLedger?.adminAwardedChecks,
    freeBalanceUpdatedAt: priorLedger?.freeBalanceUpdatedAt || (shouldWithholdNewUserFreeChecks ? now : undefined),
    firstPurchaseFreeBonusPending: priorLedger
      ? priorLedger.firstPurchaseFreeBonusClaimed || priorLedger.freeChecksRevoked
        ? undefined
        : priorLedger.firstPurchaseFreeBonusPending
      : isBrandNewEligibleAccount
      ? true
      : undefined,
    firstPurchaseFreeBonusClaimed: priorLedger?.firstPurchaseFreeBonusClaimed,
    firstPurchaseFreeBonusClaimedAt: priorLedger?.firstPurchaseFreeBonusClaimedAt,
    signupIp: cleanIp || undefined,
    lastIp: cleanIp || undefined,
    createdAt: priorLedger?.claimedAt || now,
    updatedAt: now,
  };

  db.users[profile.sub] = created;
  syncEmailFreeLedgerForUser(created);
  void schedulePersist((d) => {
    d.users.add(profile.sub);
    if (emailKey) d.emailLedgerKeys.add(emailKey);
  });
  return created;
}

export function ensureGuestUser(guestSub: string, email: string, displayName?: string): UserRecord {
  const now = new Date().toISOString();
  const existing = db.users[guestSub];
  if (existing) {
    existing.email = email || existing.email;
    if (displayName && (!existing.name || existing.name === 'Paid Check Pass')) {
      existing.name = displayName;
    }
    existing.updatedAt = now;
    void schedulePersist((d) => {
      d.users.add(guestSub);
    });
    return existing;
  }

  const created: UserRecord = {
    sub: guestSub,
    email: email || 'guest@krachecker.mwashcyber.co.ke',
    name: displayName || 'Paid Guest Pass',
    isGuest: true,
    freeChecksRemaining: 0, // No free checks without login
    paidChecksRemaining: 0,
    totalChecksUsed: 0,
    creditedRefs: [],
    createdAt: now,
    updatedAt: now,
  };

  db.users[guestSub] = created;
  void schedulePersist((d) => {
    d.users.add(guestSub);
  });
  return created;
}

export function mergeGuestUserIntoAccount(
  guestSub: string,
  targetUser: UserRecord
): { merged: boolean; mergedPaidChecks: number; bonusFreeChecksAwarded: number; user: UserRecord } {
  if (
    !guestSub ||
    !guestSub.startsWith('guest:') ||
    !targetUser ||
    targetUser.isGuest ||
    targetUser.sub === guestSub
  ) {
    return { merged: false, mergedPaidChecks: 0, bonusFreeChecksAwarded: 0, user: targetUser };
  }

  const guest = db.users[guestSub];
  if (!guest || !guest.isGuest || guest.mergedIntoSub) {
    return { merged: false, mergedPaidChecks: 0, bonusFreeChecksAwarded: 0, user: targetUser };
  }

  const now = new Date().toISOString();
  const paidToAdd = Math.max(0, Number(guest.paidChecksRemaining) || 0);
  const usedToAdd = Math.max(0, Number(guest.totalChecksUsed) || 0);

  // Add guest's paid checks ON TOP of targetUser's free & paid balance (never overwrite free checks)
  targetUser.paidChecksRemaining = Math.max(0, Number(targetUser.paidChecksRemaining) || 0) + paidToAdd;
  targetUser.totalChecksUsed = Math.max(0, Number(targetUser.totalChecksUsed) || 0) + usedToAdd;

  // If the Guest Pass had a qualifying purchase >= KSh 50 and targetUser is a new eligible account, unlock +10 free checks
  let bonusFreeChecksAwarded = 0;
  const emailKey = normalizeEmailForIdentity(targetUser.email);
  const ledger = emailKey ? db.emailFreeLedger?.[emailKey] : undefined;
  if (
    guest.hasQualifyingFirstPurchase &&
    !isAdminEmail(targetUser.email) &&
    Boolean(targetUser.firstPurchaseFreeBonusPending) &&
    !targetUser.firstPurchaseFreeBonusClaimed &&
    !ledger?.firstPurchaseFreeBonusClaimed &&
    !targetUser.freeChecksRevoked &&
    !ledger?.freeChecksRevoked
  ) {
    targetUser.freeChecksRemaining =
      Math.max(0, Number(targetUser.freeChecksRemaining) || 0) + FREE_CHECKS_ALLOWANCE;
    targetUser.firstPurchaseFreeBonusPending = undefined;
    targetUser.firstPurchaseFreeBonusClaimed = true;
    targetUser.firstPurchaseFreeBonusClaimedAt = now;
    targetUser.freeBalanceUpdatedAt = now;
    bonusFreeChecksAwarded = FREE_CHECKS_ALLOWANCE;
  }

  targetUser.linkedSubs = Array.from(
    new Set([targetUser.sub, ...(targetUser.linkedSubs || []), guest.sub])
  );
  const mergedRefs = new Set<string>([
    ...(targetUser.creditedRefs || []),
    ...(guest.creditedRefs || []),
  ]);
  targetUser.creditedRefs = Array.from(mergedRefs).slice(-25);
  targetUser.updatedAt = now;

  // Transfer pin pocket, activity logs, transactions, service orders, visitors, events
  migrateSubRecords(guest.sub, targetUser.sub);

  for (const visitor of Object.values(db.visitors || {})) {
    if (visitor.userSub === targetUser.sub || visitor.userSub === guest.sub) {
      visitor.userSub = targetUser.sub;
      visitor.accountType = 'registered';
      visitor.email = targetUser.email;
      visitor.name = targetUser.name;
    }
  }

  guest.paidChecksRemaining = 0;
  guest.mergedIntoSub = targetUser.sub;
  guest.updatedAt = now;

  syncEmailFreeLedgerForUser(targetUser);
  void schedulePersist((d) => {
    d.fullSync = true;
    d.metaDirty = true;
  });

  return { merged: true, mergedPaidChecks: paidToAdd, bonusFreeChecksAwarded, user: targetUser };
}

export function consumeCheckCredit(
  sub: string,
  count = 1
): { ok: true; user: UserRecord } | { ok: false; remaining: number } {
  const user = getUserBySub(sub);
  if (!user) {
    return { ok: false, remaining: 0 };
  }
  if (user.blocked) {
    return { ok: false, remaining: 0 };
  }

  const emailKey = !user.isGuest ? normalizeEmailForIdentity(user.email) : '';

  // Admin account has unlimited checks — track usage count without deducting balance
  if (!user.isGuest && isAdminEmail(user.email)) {
    user.totalChecksUsed += count;
    user.updatedAt = new Date().toISOString();
    syncEmailFreeLedgerForUser(user);
    void schedulePersist((d) => {
      d.users.add(user.sub);
      if (emailKey) d.emailLedgerKeys.add(emailKey);
    });
    return { ok: true, user };
  }

  const totalRemaining = user.freeChecksRemaining + user.paidChecksRemaining;
  if (totalRemaining < count) {
    return { ok: false, remaining: totalRemaining };
  }

  let toDeduct = count;
  if (user.freeChecksRemaining > 0) {
    const fromFree = Math.min(user.freeChecksRemaining, toDeduct);
    user.freeChecksRemaining -= fromFree;
    toDeduct -= fromFree;
  }

  if (toDeduct > 0) {
    user.paidChecksRemaining = Math.max(0, user.paidChecksRemaining - toDeduct);
  }

  user.totalChecksUsed += count;
  user.updatedAt = new Date().toISOString();
  syncEmailFreeLedgerForUser(user);
  void schedulePersist((d) => {
    d.users.add(user.sub);
    if (emailKey) d.emailLedgerKeys.add(emailKey);
  });

  return { ok: true, user };
}

export function setUserBlockedStatus(
  sub: string,
  blocked: boolean,
  reason?: string,
  adminEmail?: string
): { ok: true; user: UserRecord } | { ok: false; error: string; status: number } {
  const user = getUserBySub(sub);
  if (!user) {
    return { ok: false, error: 'User account not found.', status: 404 };
  }
  if (!user.isGuest && isAdminEmail(user.email)) {
    return { ok: false, error: 'The System Administrator account cannot be blocked.', status: 400 };
  }

  const now = new Date().toISOString();
  user.blocked = Boolean(blocked);
  if (blocked) {
    user.blockedAt = now;
    user.blockedBy = adminEmail || ADMIN_EMAIL;
    user.blockedReason = reason?.trim() || 'Blocked by Administrator';
  } else {
    user.blockedAt = undefined;
    user.blockedBy = undefined;
    user.blockedReason = undefined;
  }
  user.updatedAt = now;

  void schedulePersist((d) => {
    d.users.add(user.sub);
  });
  return { ok: true, user };
}

export function revokeUserFreeChecks(
  sub: string,
  options?: {
    duplicateSuspected?: boolean;
    reason?: string;
    adminEmail?: string;
  }
): { ok: true; user: UserRecord } | { ok: false; error: string; status: number } {
  const user = getUserBySub(sub);
  if (!user) {
    return { ok: false, error: 'User account not found.', status: 404 };
  }
  if (!user.isGuest && isAdminEmail(user.email)) {
    return { ok: false, error: 'Cannot revoke checks on Administrator account.', status: 400 };
  }

  const now = new Date().toISOString();
  const duplicateSuspected = options?.duplicateSuspected ?? true;
  const reason =
    options?.reason?.trim() ||
    'Duplicate account suspected — 10 free checks removed by Administrator';

  user.freeChecksRemaining = 0;
  user.freeChecksRevoked = true;
  user.freeChecksRevokedAt = now;
  user.freeChecksRevokedReason = reason;
  user.firstPurchaseFreeBonusPending = undefined;
  user.duplicateSuspected = duplicateSuspected;
  user.freeBalanceUpdatedAt = now;
  user.updatedAt = now;

  const emailKey = !user.isGuest ? normalizeEmailForIdentity(user.email) : '';
  syncEmailFreeLedgerForUser(user);

  void schedulePersist((d) => {
    d.users.add(user.sub);
    if (emailKey) d.emailLedgerKeys.add(emailKey);
  });
  return { ok: true, user };
}

export function awardUserFreeChecks(
  sub: string,
  count: number,
  mode: 'add' | 'set' = 'add',
  adminEmail?: string
): { ok: true; user: UserRecord; freeChecksRemaining: number } | { ok: false; error: string; status: number } {
  const user = getUserBySub(sub);
  if (!user) {
    return { ok: false, error: 'User account not found.', status: 404 };
  }

  const cleanCount = Math.floor(Number(count));
  if (!Number.isFinite(cleanCount) || cleanCount < 0 || cleanCount > 10000 || (mode === 'add' && cleanCount < 1)) {
    return { ok: false, error: 'Enter a valid number of free checks to award (1 – 10,000).', status: 400 };
  }

  const now = new Date().toISOString();
  const prevFree = Math.max(0, user.freeChecksRemaining || 0);
  const nextFree = mode === 'set' ? cleanCount : prevFree + cleanCount;
  const deltaAdded = mode === 'set' ? Math.max(0, nextFree - prevFree) : cleanCount;

  user.freeChecksRemaining = nextFree;
  user.freeChecksRevoked = false;
  user.freeChecksRevokedAt = undefined;
  user.freeChecksRevokedReason = undefined;
  user.adminAwardedChecks = Math.max(0, user.adminAwardedChecks || 0) + deltaAdded;
  user.freeBalanceUpdatedAt = now;
  user.updatedAt = now;
  if (adminEmail) {
    // keep updatedAt bumped
  }

  const emailKey = !user.isGuest ? normalizeEmailForIdentity(user.email) : '';
  syncEmailFreeLedgerForUser(user);

  void schedulePersist((d) => {
    d.users.add(user.sub);
    if (emailKey) d.emailLedgerKeys.add(emailKey);
  });
  return { ok: true, user, freeChecksRemaining: user.freeChecksRemaining };
}

export function createPendingTransaction(
  tx: Omit<PaymentTransaction, 'status' | 'createdAt'>
): PaymentTransaction {
  const record: PaymentTransaction = {
    ...tx,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.transactions[record.reference] = record;
  void schedulePersist((d) => {
    d.transactions.add(record.reference);
  });
  return record;
}

export function getTransaction(reference: string): PaymentTransaction | null {
  return db.transactions[reference] || null;
}

export function markTransactionVerified(
  reference: string,
  details: {
    userSub?: string;
    email?: string;
    purchaseType?: 'checks' | 'bulk_tier' | 'site_license' | 'api_key';
    bulkTierId?: string;
    amountKes?: number;
    checksCount?: number;
    targetDomain?: string;
    apiKeyLabel?: string;
    paystackStatus?: string;
    channel?: string;
  }
): {
  alreadyProcessed: boolean;
  transaction: PaymentTransaction;
  user: UserRecord | null;
  bonusFreeChecksAwarded?: number;
  license?: SiteLicenseRecord;
  apiKeyRecord?: DeveloperApiKeyRecord;
} {
  const now = new Date().toISOString();
  let tx = db.transactions[reference];

  if (!tx) {
    const purchaseType = details.purchaseType || 'checks';
    const bulkTier = purchaseType === 'bulk_tier' ? getBulkTierById(details.bulkTierId) : null;
    const checksCount =
      purchaseType === 'site_license' || purchaseType === 'api_key'
        ? 0
        : bulkTier
        ? bulkTier.checksGranted
        : Math.max(
            MIN_PAYSTACK_CHECKS,
            details.checksCount || Math.floor((details.amountKes || MIN_PAYSTACK_AMOUNT_KES) / PRICE_PER_CHECK_KES)
          );

    tx = {
      reference,
      userSub: details.userSub || '',
      email: details.email || '',
      purchaseType,
      checksCount,
      bulkTierId: bulkTier?.id || details.bulkTierId,
      amountKes:
        details.amountKes ||
        (purchaseType === 'site_license'
          ? SITE_LICENSE_PRICE_KES
          : purchaseType === 'api_key'
          ? API_KEY_ANNUAL_PRICE_KES
          : bulkTier
          ? bulkTier.amountKes
          : resolveSingleCheckPackAmountKes(checksCount)),
      targetDomain: details.targetDomain,
      apiKeyLabel: details.apiKeyLabel,
      status: 'pending',
      createdAt: now,
    };
    db.transactions[reference] = tx;
  }

  const targetUserSub = tx.userSub || details.userSub || '';
  let existingUser = targetUserSub ? getUserBySub(targetUserSub) : null;

  if (tx.status === 'success' || (existingUser?.creditedRefs && existingUser.creditedRefs.includes(reference))) {
    const existingLicense = tx.licenseKey ? db.licenses[tx.licenseKey] : undefined;
    const existingApiKey = tx.apiKeyId
      ? db.developerApiKeys[tx.apiKeyId]
      : Object.values(db.developerApiKeys).find((k) => k.reference === reference);
    tx.status = 'success';
    return {
      alreadyProcessed: true,
      transaction: tx,
      user: existingUser,
      bonusFreeChecksAwarded: 0,
      license: existingLicense,
      apiKeyRecord: existingApiKey,
    };
  }

  tx.status = 'success';
  tx.paystackStatus = details.paystackStatus || 'success';
  tx.channel = details.channel;
  tx.verifiedAt = now;

  if (tx.purchaseType === 'site_license') {
    const licenseKey = `KPC-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const license: SiteLicenseRecord = {
      licenseKey,
      reference: tx.reference,
      email: tx.email,
      targetDomain: tx.targetDomain || 'custom-domain',
      amountKes: tx.amountKes,
      createdAt: now,
    };
    tx.licenseKey = licenseKey;
    db.licenses[licenseKey] = license;
    void schedulePersist((d) => {
      d.transactions.add(reference);
      d.licenses.add(licenseKey);
    });

    return {
      alreadyProcessed: false,
      transaction: tx,
      user: existingUser,
      bonusFreeChecksAwarded: 0,
      license,
    };
  }

  if (tx.purchaseType === 'api_key') {
    const existingByRef = Object.values(db.developerApiKeys).find((k) => k.reference === tx.reference);
    if (existingByRef) {
      tx.apiKeyId = existingByRef.id;
      void schedulePersist((d) => {
        d.transactions.add(reference);
      });
      return {
        alreadyProcessed: true,
        transaction: tx,
        user: existingUser,
        bonusFreeChecksAwarded: 0,
        apiKeyRecord: existingByRef,
      };
    }

    const rawSecret = `kra_live_${crypto.randomBytes(16).toString('hex')}`;
    const keyId = `key_${crypto.randomBytes(6).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const apiKeyRecord: DeveloperApiKeyRecord = {
      id: keyId,
      key: rawSecret,
      keyPreview: `${rawSecret.slice(0, 14)}••••${rawSecret.slice(-4)}`,
      userSub: targetUserSub || `apikey:${(tx.email || details.email || '').toLowerCase()}`,
      email: (tx.email || details.email || '').trim().toLowerCase(),
      label: (tx.apiKeyLabel || details.apiKeyLabel || 'Production API Key').trim().slice(0, 60),
      reference: tx.reference,
      amountKes: tx.amountKes,
      status: 'active',
      requestCount: 0,
      createdAt: now,
      expiresAt,
    };
    tx.apiKeyId = keyId;
    db.developerApiKeys[keyId] = apiKeyRecord;
    void schedulePersist((d) => {
      d.transactions.add(reference);
      d.developerApiKeys.add(keyId);
    });

    return {
      alreadyProcessed: false,
      transaction: tx,
      user: existingUser,
      bonusFreeChecksAwarded: 0,
      apiKeyRecord,
    };
  }

  if (!existingUser && targetUserSub && targetUserSub.startsWith('guest:')) {
    existingUser = ensureGuestUser(targetUserSub, tx.email || details.email || '');
  }

  let bonusFreeChecksAwarded = 0;
  let bonusEmailKey = '';
  if (existingUser) {
    existingUser.paidChecksRemaining += tx.checksCount;
    const refs = existingUser.creditedRefs || [];
    if (!refs.includes(reference)) {
      refs.push(reference);
    }
    existingUser.creditedRefs = refs.slice(-25);

    const qualifiesForFirstPurchaseBonus =
      (tx.purchaseType === 'checks' || tx.purchaseType === 'bulk_tier') &&
      tx.amountKes >= FIRST_PURCHASE_FREE_BONUS_MIN_KES;

    if (existingUser.isGuest) {
      if (qualifiesForFirstPurchaseBonus && !existingUser.mergedIntoSub) {
        existingUser.hasQualifyingFirstPurchase = true;
      }
    } else if (!isAdminEmail(existingUser.email)) {
      bonusEmailKey = normalizeEmailForIdentity(existingUser.email);
      const ledger = bonusEmailKey ? db.emailFreeLedger?.[bonusEmailKey] : undefined;
      const eligible =
        qualifiesForFirstPurchaseBonus &&
        Boolean(existingUser.firstPurchaseFreeBonusPending) &&
        !existingUser.firstPurchaseFreeBonusClaimed &&
        !ledger?.firstPurchaseFreeBonusClaimed &&
        !existingUser.freeChecksRevoked &&
        !ledger?.freeChecksRevoked;
      if (eligible) {
        existingUser.freeChecksRemaining =
          Math.max(0, existingUser.freeChecksRemaining || 0) + FREE_CHECKS_ALLOWANCE;
        existingUser.firstPurchaseFreeBonusPending = undefined;
        existingUser.firstPurchaseFreeBonusClaimed = true;
        existingUser.firstPurchaseFreeBonusClaimedAt = now;
        existingUser.freeBalanceUpdatedAt = now;
        bonusFreeChecksAwarded = FREE_CHECKS_ALLOWANCE;
        syncEmailFreeLedgerForUser(existingUser);
      }
    }

    existingUser.updatedAt = now;
  }

  void schedulePersist((d) => {
    d.transactions.add(reference);
    if (existingUser) d.users.add(existingUser.sub);
    if (bonusEmailKey && bonusFreeChecksAwarded > 0) d.emailLedgerKeys.add(bonusEmailKey);
  });

  return {
    alreadyProcessed: false,
    transaction: tx,
    user: existingUser,
    bonusFreeChecksAwarded,
  };
}

export function markTransactionFailed(reference: string, paystackStatus?: string): void {
  const tx = db.transactions[reference];
  if (tx && tx.status === 'pending') {
    tx.status = 'failed';
    tx.paystackStatus = paystackStatus;
    void schedulePersist((d) => {
      d.transactions.add(reference);
    });
  }
}

export function getUserTransactions(sub: string): PaymentTransaction[] {
  const canonical = getUserBySub(sub);
  const subSet = new Set<string>([sub]);
  if (canonical) {
    subSet.add(canonical.sub);
    for (const linked of canonical.linkedSubs || []) subSet.add(linked);
  }
  return Object.values(db.transactions)
    .filter((tx) => subSet.has(tx.userSub))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export function getLicenseByReference(reference: string): SiteLicenseRecord | null {
  return Object.values(db.licenses).find((l) => l.reference === reference) || null;
}

// ==========================================
// Annual Paid Developer API Keys (KSh 1,000 / year)
// ==========================================

export function getDeveloperApiKeyByReference(reference: string): DeveloperApiKeyRecord | null {
  return Object.values(db.developerApiKeys).find((k) => k.reference === reference) || null;
}

export function getUserDeveloperApiKeys(user: { sub: string; email: string }): DeveloperApiKeyRecord[] {
  const cleanEmail = (user.email || '').trim().toLowerCase();
  return Object.values(db.developerApiKeys)
    .filter(
      (k) =>
        k.userSub === user.sub ||
        (cleanEmail && k.email.toLowerCase() === cleanEmail)
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getAllDeveloperApiKeys(): DeveloperApiKeyRecord[] {
  return Object.values(db.developerApiKeys).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function findDeveloperApiKeyBySecret(
  rawKey: string
): { record: DeveloperApiKeyRecord; expired: boolean; revoked: boolean } | null {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) return null;
  const candidateBuf = Buffer.from(trimmed);

  for (const record of Object.values(db.developerApiKeys)) {
    const validBuf = Buffer.from(record.key);
    if (candidateBuf.length === validBuf.length && crypto.timingSafeEqual(candidateBuf, validBuf)) {
      const revoked = record.status !== 'active';
      const expired = Date.now() > Date.parse(record.expiresAt);
      return { record, expired, revoked };
    }
  }
  return null;
}

export function recordDeveloperApiKeyUsage(id: string): DeveloperApiKeyRecord | null {
  const record = db.developerApiKeys[id];
  if (!record) return null;
  record.requestCount = (record.requestCount || 0) + 1;
  record.lastUsedAt = new Date().toISOString();
  void schedulePersist((d) => {
    d.developerApiKeys.add(id);
  });
  return record;
}

export function regenerateDeveloperApiKey(
  id: string,
  requester: { sub: string; email: string; isAdmin?: boolean }
): DeveloperApiKeyRecord | null {
  const record = db.developerApiKeys[id];
  if (!record || record.status !== 'active') return null;

  const isOwner =
    record.userSub === requester.sub ||
    (requester.email && record.email.toLowerCase() === requester.email.toLowerCase());
  if (!isOwner && !requester.isAdmin) return null;

  const nextSecret = `kra_live_${crypto.randomBytes(16).toString('hex')}`;
  record.key = nextSecret;
  record.keyPreview = `${nextSecret.slice(0, 14)}••••${nextSecret.slice(-4)}`;
  void schedulePersist((d) => {
    d.developerApiKeys.add(id);
  });
  return record;
}

export function revokeDeveloperApiKey(
  id: string,
  requester: { sub: string; email: string; isAdmin?: boolean }
): boolean {
  const record = db.developerApiKeys[id];
  if (!record) return false;

  const isOwner =
    record.userSub === requester.sub ||
    (requester.email && record.email.toLowerCase() === requester.email.toLowerCase());
  if (!isOwner && !requester.isAdmin) return false;

  record.status = 'revoked';
  void schedulePersist((d) => {
    d.developerApiKeys.add(id);
  });
  return true;
}

// ==========================================
// Real-Time Admin Notifications
// ==========================================

type AdminNotificationListener = (notification: AdminNotificationRecord) => void;
const adminNotificationListeners = new Set<AdminNotificationListener>();

export function subscribeAdminNotifications(listener: AdminNotificationListener): () => void {
  adminNotificationListeners.add(listener);
  return () => {
    adminNotificationListeners.delete(listener);
  };
}

export function recordAdminNotification(
  input: Omit<AdminNotificationRecord, 'id' | 'createdAt' | 'read'>
): AdminNotificationRecord {
  const record: AdminNotificationRecord = {
    ...input,
    id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    read: false,
  };

  db.adminNotifications = [record, ...(db.adminNotifications || [])].slice(0, MAX_ADMIN_NOTIFICATIONS);
  void schedulePersist((d) => {
    d.adminNotificationIds.add(record.id);
  });

  for (const listener of adminNotificationListeners) {
    try {
      listener(record);
    } catch {
      // Ignore broken SSE listeners
    }
  }

  return record;
}

export function getAdminNotifications(since?: string): {
  notifications: AdminNotificationRecord[];
  unreadCount: number;
} {
  const all = db.adminNotifications || [];
  const unreadCount = all.filter((n) => !n.read).length;
  if (!since) {
    return { notifications: all.slice(0, 60), unreadCount };
  }
  const sinceMs = Date.parse(since);
  const filtered = Number.isFinite(sinceMs)
    ? all.filter((n) => Date.parse(n.createdAt) > sinceMs)
    : all.slice(0, 60);
  return { notifications: filtered, unreadCount };
}

export function markAdminNotificationsRead(ids?: string[]): {
  notifications: AdminNotificationRecord[];
  unreadCount: number;
} {
  const idSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  const modifiedIds: string[] = [];
  for (const n of db.adminNotifications || []) {
    if (!idSet || idSet.has(n.id)) {
      if (!n.read) {
        n.read = true;
        if (n.id) modifiedIds.push(n.id);
      }
    }
  }
  if (modifiedIds.length > 0) {
    void schedulePersist((d) => {
      for (const id of modifiedIds) d.adminNotificationIds.add(id);
    });
  }
  return {
    notifications: (db.adminNotifications || []).slice(0, 60),
    unreadCount: (db.adminNotifications || []).filter((n) => !n.read).length,
  };
}

export function deleteAdminNotification(id: string): void {
  db.adminNotifications = (db.adminNotifications || []).filter((n) => n.id !== id);
  void schedulePersist((d) => {
    d.deleteNotifIds.add(id);
  });
}

export function getStoredVapidKeys(): VapidKeysRecord | null {
  return db.vapidKeys || null;
}

export function saveVapidKeys(keys: VapidKeysRecord): VapidKeysRecord {
  db.vapidKeys = keys;
  void schedulePersist((d) => {
    d.metaDirty = true;
  });
  return keys;
}

export function upsertPushSubscription(params: {
  subscription: PushSubscriptionRecord['subscription'];
  userSub?: string;
  email?: string;
  isAdmin?: boolean;
  platform?: 'ios' | 'android' | 'pc';
  installed?: boolean;
}): PushSubscriptionRecord {
  db.pushSubscriptions = db.pushSubscriptions || {};
  const id = crypto.createHash('sha256').update(params.subscription.endpoint).digest('hex').slice(0, 24);
  const now = new Date().toISOString();
  const existing = db.pushSubscriptions[id];
  const record: PushSubscriptionRecord = {
    id,
    endpoint: params.subscription.endpoint,
    subscription: params.subscription,
    userSub: params.userSub ?? existing?.userSub,
    email: params.email ?? existing?.email,
    isAdmin: Boolean(params.isAdmin ?? existing?.isAdmin ?? isAdminEmail(params.email)),
    platform: params.platform || existing?.platform || 'pc',
    installed: Boolean(params.installed ?? existing?.installed),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  db.pushSubscriptions[id] = record;
  void schedulePersist((d) => {
    d.pushSubscriptionIds.add(id);
  });
  return record;
}

export function removePushSubscriptionByEndpoint(endpoint: string): void {
  if (!db.pushSubscriptions) return;
  const id = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
  if (db.pushSubscriptions[id]) {
    delete db.pushSubscriptions[id];
    void schedulePersist((d) => {
      d.deletePushIds.add(id);
    });
  }
}

export function getAdminPushSubscriptions(): PushSubscriptionRecord[] {
  return Object.values(db.pushSubscriptions || {}).filter(
    (s) => s.isAdmin || isAdminEmail(s.email)
  );
}

export function getUserPushSubscriptions(userSub?: string): PushSubscriptionRecord[] {
  if (!userSub) return [];
  return Object.values(db.pushSubscriptions || {}).filter((s) => s.userSub === userSub);
}

// ==========================================
// Account-Scoped KRA PIN Pocket (Max 10 PINs)
// ==========================================

function resolveCanonicalSub(sub: string): string {
  return getUserBySub(sub)?.sub || sub;
}

export function getUserPinPocket(sub: string): SavedPinRecord[] {
  const canonical = getUserBySub(sub);
  const subs = Array.from(new Set([sub, canonical?.sub, ...(canonical?.linkedSubs || [])].filter(Boolean) as string[]));
  const byPin = new Map<string, SavedPinRecord>();
  for (const s of subs) {
    for (const item of db.pinPockets[s] || []) {
      const cleanPin = item?.pin?.trim().toUpperCase();
      if (cleanPin && !byPin.has(cleanPin)) {
        byPin.set(cleanPin, { ...item, pin: cleanPin });
      }
    }
  }
  return Array.from(byPin.values())
    .sort((a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0))
    .slice(0, MAX_SAVED_PINS_IN_POCKET);
}

export function savePinToUserPocket(
  sub: string,
  entry: Omit<SavedPinRecord, 'savedAt'> & { savedAt?: string }
): { ok: true; pocket: SavedPinRecord[]; updated: boolean } | { ok: false; error: string; pocket: SavedPinRecord[] } {
  const targetSub = resolveCanonicalSub(sub);
  const cleanPin = entry.pin.trim().toUpperCase();
  const pocketKey = `${targetSub}:${cleanPin}`;
  let metaChanged = false;
  if (db.deletedPocketKeys?.includes(pocketKey)) {
    db.deletedPocketKeys = db.deletedPocketKeys.filter((k) => k !== pocketKey);
    metaChanged = true;
  }
  const current = db.pinPockets[targetSub] ? [...db.pinPockets[targetSub]] : [];
  const existingIdx = current.findIndex((item) => item.pin.toUpperCase() === cleanPin);

  const normalized: SavedPinRecord = {
    pin: cleanPin,
    name: (entry.name || 'TAXPAYER').trim(),
    idNumber: (entry.idNumber || '').trim(),
    taxpayerType: entry.taxpayerType || 'KE',
    status: (entry.status || 'Active').trim(),
    obligations: Array.isArray(entry.obligations) ? entry.obligations.slice(0, 12) : undefined,
    savedAt: entry.savedAt || new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    current[existingIdx] = {
      ...current[existingIdx],
      ...normalized,
      idNumber: normalized.idNumber || current[existingIdx].idNumber,
      obligations: normalized.obligations || current[existingIdx].obligations,
    };
    db.pinPockets[targetSub] = current;
    void schedulePersist((d) => {
      d.pinPocketSubs.add(targetSub);
      if (metaChanged) d.metaDirty = true;
    });
    return { ok: true, pocket: current, updated: true };
  }

  if (current.length >= MAX_SAVED_PINS_IN_POCKET) {
    return {
      ok: false,
      error: `Your KRA PIN Pocket is full (maximum ${MAX_SAVED_PINS_IN_POCKET} saved PINs). Remove an older PIN first.`,
      pocket: current,
    };
  }

  const next = [normalized, ...current];
  db.pinPockets[targetSub] = next;
  void schedulePersist((d) => {
    d.pinPocketSubs.add(targetSub);
    if (metaChanged) d.metaDirty = true;
  });
  return { ok: true, pocket: next, updated: false };
}

export function removePinFromUserPocket(sub: string, pin: string): SavedPinRecord[] {
  const targetSub = resolveCanonicalSub(sub);
  const cleanPin = pin.trim().toUpperCase();
  const pocketKey = `${targetSub}:${cleanPin}`;
  const deletedSet = new Set(db.deletedPocketKeys || []);
  deletedSet.add(pocketKey);
  db.deletedPocketKeys = Array.from(deletedSet).slice(-5000);

  const current = db.pinPockets[targetSub] || [];
  const next = current.filter((item) => item.pin.toUpperCase() !== cleanPin);
  db.pinPockets[targetSub] = next;
  void schedulePersist((d) => {
    d.deletePocketKeys.add(`${targetSub}::${cleanPin}`);
    d.metaDirty = true;
  });
  return next;
}

export function mergeUserPinPocket(sub: string, incoming: SavedPinRecord[]): SavedPinRecord[] {
  const targetSub = resolveCanonicalSub(sub);
  const current = db.pinPockets[targetSub] || [];
  const deletedSet = new Set(db.deletedPocketKeys || []);
  const byPin = new Map<string, SavedPinRecord>();
  for (const item of current) {
    if (item?.pin) byPin.set(item.pin.toUpperCase(), item);
  }
  for (const item of incoming) {
    const cleanPin = item?.pin ? item.pin.trim().toUpperCase() : '';
    if (
      cleanPin &&
      !deletedSet.has(`${targetSub}:${cleanPin}`) &&
      !deletedSet.has(`${sub}:${cleanPin}`) &&
      !byPin.has(cleanPin) &&
      byPin.size < MAX_SAVED_PINS_IN_POCKET
    ) {
      byPin.set(cleanPin, { ...item, pin: cleanPin });
    }
  }
  const merged = Array.from(byPin.values()).slice(0, MAX_SAVED_PINS_IN_POCKET);
  db.pinPockets[targetSub] = merged;
  void schedulePersist((d) => {
    d.pinPocketSubs.add(targetSub);
  });
  return merged;
}

// ==========================================
// Account-Synced Activity Log (Follows Account)
// ==========================================

export function getUserActivityLogs(sub: string): AccountActivityRecord[] {
  const canonical = getUserBySub(sub);
  const subs = Array.from(new Set([sub, canonical?.sub, ...(canonical?.linkedSubs || [])].filter(Boolean) as string[]));
  const deletedSet = new Set(db.deletedActivityKeys || []);
  const byId = new Map<string, AccountActivityRecord>();

  for (const s of subs) {
    for (const entry of db.activityLogs[s] || []) {
      if (!entry?.id) continue;
      if (deletedSet.has(`${s}:${entry.id}`) || deletedSet.has(`${sub}:${entry.id}`)) continue;
      if (!byId.has(entry.id)) {
        byId.set(entry.id, entry);
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, MAX_ACCOUNT_ACTIVITY_LOGS);
}

export function addUserActivityLog(
  sub: string,
  entry: Omit<AccountActivityRecord, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): AccountActivityRecord[] {
  const targetSub = resolveCanonicalSub(sub);
  const now = new Date();
  const record: AccountActivityRecord = {
    ...entry,
    id: entry.id || `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: entry.createdAt || now.toISOString(),
    timestamp: entry.timestamp || formatNairobiFullTimestamp(now),
  };

  const current = db.activityLogs[targetSub] || [];
  const deduped = current.filter((item) => item.id !== record.id);
  const next = [record, ...deduped].slice(0, MAX_ACCOUNT_ACTIVITY_LOGS);
  db.activityLogs[targetSub] = next;
  void schedulePersist((d) => {
    d.activityLogSubs.add(targetSub);
  });
  return getUserActivityLogs(targetSub);
}

export function mergeUserActivityLogs(sub: string, incoming: AccountActivityRecord[]): AccountActivityRecord[] {
  const targetSub = resolveCanonicalSub(sub);
  const current = db.activityLogs[targetSub] || [];
  const deletedSet = new Set(db.deletedActivityKeys || []);
  const byId = new Map<string, AccountActivityRecord>();

  const isDuplicateEvent = (existing: AccountActivityRecord, candidate: AccountActivityRecord) => {
    if (existing.id === candidate.id) return true;
    if (
      existing.mode === candidate.mode &&
      existing.input === candidate.input &&
      (existing.pin || '') === (candidate.pin || '') &&
      existing.success === candidate.success
    ) {
      const t1 = Date.parse(existing.createdAt || '');
      const t2 = Date.parse(candidate.createdAt || '');
      if (Number.isFinite(t1) && Number.isFinite(t2) && Math.abs(t1 - t2) < 15000) {
        return true;
      }
    }
    return false;
  };

  for (const item of current) {
    if (item?.id && !deletedSet.has(`${targetSub}:${item.id}`)) {
      byId.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (!item?.id) continue;
    if (deletedSet.has(`${targetSub}:${item.id}`) || deletedSet.has(`${sub}:${item.id}`)) continue;
    const existingList = Array.from(byId.values());
    if (!existingList.some((existing) => isDuplicateEvent(existing, item))) {
      byId.set(item.id, item);
    }
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
    .slice(0, MAX_ACCOUNT_ACTIVITY_LOGS);
  db.activityLogs[targetSub] = merged;
  void schedulePersist((d) => {
    d.activityLogSubs.add(targetSub);
  });
  return getUserActivityLogs(targetSub);
}

export function clearUserActivityLogs(_sub: string): void {
  // Permanent Audit Log policy: regular user logout/clear actions do not erase permanent server audit logs.
  // Only the Administrator can delete logs via Admin deletion controls.
}

// ==========================================
// Admin-Only Permanent Log Deletion Controls
// ==========================================

export function deleteSystemEventById(id: string): boolean {
  const cleanId = (id || '').trim();
  if (!cleanId) return false;
  const deletedSet = new Set(db.deletedEventIds || []);
  deletedSet.add(cleanId);

  let removed = false;
  const beforeLen = db.systemEvents.length;
  db.systemEvents = db.systemEvents.filter((ev) => ev.id !== cleanId);
  if (db.systemEvents.length < beforeLen) removed = true;

  const extraDeleteActKeys: string[] = [];
  // Handle synthetic merged event IDs (`log-${entry.id}`)
  if (cleanId.startsWith('log-')) {
    const rawLogId = cleanId.slice(4);
    const actDeleted = new Set(db.deletedActivityKeys || []);
    for (const [sub, logs] of Object.entries(db.activityLogs)) {
      const nextLogs = (logs || []).filter((l) => {
        if (l.id === rawLogId) {
          actDeleted.add(`${sub}:${l.id}`);
          extraDeleteActKeys.push(`${sub}::${l.id}`);
          removed = true;
          return false;
        }
        return true;
      });
      db.activityLogs[sub] = nextLogs;
    }
    db.deletedActivityKeys = Array.from(actDeleted).slice(-5000);
  }

  db.deletedEventIds = Array.from(deletedSet).slice(-5000);
  void schedulePersist((d) => {
    d.deleteEventIds.add(cleanId);
    for (const k of extraDeleteActKeys) d.deleteActivityKeys.add(k);
    d.metaDirty = true;
  });
  return removed || true;
}

export function deleteUserActivityLog(sub: string, id: string): boolean {
  const cleanSub = (sub || '').trim();
  const cleanId = (id || '').trim();
  if (!cleanSub || !cleanId) return false;

  const actDeleted = new Set(db.deletedActivityKeys || []);
  actDeleted.add(`${cleanSub}:${cleanId}`);
  db.deletedActivityKeys = Array.from(actDeleted).slice(-5000);

  const cur = db.activityLogs[cleanSub] || [];
  const next = cur.filter((item) => item.id !== cleanId);
  db.activityLogs[cleanSub] = next;

  const evDeleted = new Set(db.deletedEventIds || []);
  evDeleted.add(`log-${cleanId}`);
  db.deletedEventIds = Array.from(evDeleted).slice(-5000);

  void schedulePersist((d) => {
    d.deleteActivityKeys.add(`${cleanSub}::${cleanId}`);
    d.deleteEventIds.add(`log-${cleanId}`);
    d.metaDirty = true;
  });
  return next.length < cur.length;
}

export function recordServiceOrder(params: {
  visitorId: string;
  user?: Pick<UserRecord, 'sub' | 'email' | 'name' | 'isGuest'> | null;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  pin?: string;
  taxpayerName?: string;
  idNumber?: string;
  services: ServiceOrderLineItem[];
  totalKes: number;
  note?: string;
  source: ServiceOrderRecord['source'];
  orderChannel?: 'online' | 'whatsapp';
  ip?: string;
  deviceType?: 'mobile' | 'desktop' | 'pwa';
}): { order: ServiceOrderRecord; notification: AdminNotificationRecord } {
  const nowIso = new Date().toISOString();
  const cleanVid = (params.visitorId || '').trim() || `anon:${crypto.randomBytes(6).toString('hex')}`;
  const cleanPin = (params.pin || '').trim().toUpperCase().slice(0, 16) || undefined;
  const cleanId = (params.idNumber || '').trim().slice(0, 32) || undefined;
  const cleanTaxpayerName = (params.taxpayerName || '').trim().slice(0, 140) || undefined;
  const cleanCustomerName = (params.customerName || '').trim().slice(0, 140) || undefined;
  const cleanCustomerEmail = (params.customerEmail || '').trim().slice(0, 160) || undefined;
  const cleanCustomerPhone = (params.customerPhone || '').trim().slice(0, 32) || undefined;
  const cleanNote = (params.note || '').trim().slice(0, 500) || undefined;
  const channel: 'online' | 'whatsapp' = params.orderChannel === 'whatsapp' ? 'whatsapp' : 'online';

  const cleanServices: ServiceOrderLineItem[] = (Array.isArray(params.services) ? params.services : [])
    .slice(0, 20)
    .map((s) => ({
      id: String(s?.id || 'kra-service').trim().slice(0, 64),
      title: String(s?.title || s?.shortLabel || 'KRA e-Service').trim().slice(0, 160),
      shortLabel: s?.shortLabel ? String(s.shortLabel).trim().slice(0, 80) : undefined,
      priceAmount: Math.max(0, Math.round(Number(s?.priceAmount) || 0)),
    }));

  const computedTotal =
    cleanServices.length > 0
      ? cleanServices.reduce((sum, s) => sum + s.priceAmount, 0)
      : Math.max(0, Math.round(Number(params.totalKes) || 0));

  const order: ServiceOrderRecord = {
    id: `svc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    visitorId: cleanVid,
    userSub: params.user?.sub,
    customerName: cleanCustomerName || params.user?.name || cleanTaxpayerName || 'Customer',
    customerEmail: cleanCustomerEmail || params.user?.email,
    customerPhone: cleanCustomerPhone,
    pin: cleanPin,
    taxpayerName: cleanTaxpayerName,
    idNumber: cleanId,
    services: cleanServices,
    totalKes: computedTotal,
    note: cleanNote,
    source: params.source,
    orderChannel: channel,
    status: channel === 'online' ? 'online_submitted' : 'forwarded_whatsapp',
    ip: params.ip,
    deviceType: params.deviceType || 'desktop',
    createdAt: nowIso,
  };

  db.serviceOrders = [order, ...(db.serviceOrders || [])].slice(0, MAX_SERVICE_ORDERS);
  void schedulePersist((d) => {
    d.serviceOrderIds.add(order.id);
  });

  const serviceSummary =
    cleanServices.length > 0
      ? cleanServices.map((s) => s.shortLabel || s.title).join(', ')
      : 'General KRA Service Assistance';

  const sourceLabel =
    order.source === 'invalid_pin_prompt'
      ? 'Invalid PIN Prompt'
      : order.source === 'post_verify'
      ? 'After PIN Verify'
      : 'Services Portal';

  const actorDisplay = formatActorDisplayName(
    order.customerName,
    order.customerPhone || 'Customer',
    order.customerEmail
  );
  const actorLabel =
    order.customerPhone && actorDisplay !== order.customerPhone
      ? `${actorDisplay} (${order.customerPhone})`
      : actorDisplay;
  const targetLabel = cleanPin || cleanId || 'No PIN';
  const channelLabel = channel === 'online' ? 'Online Order' : 'WhatsApp';

  const notification = recordAdminNotification({
    type: 'service_order',
    title:
      order.source === 'invalid_pin_prompt'
        ? `New KRA PIN Order (${channelLabel})`
        : `KRA Service Order (${channelLabel})`,
    message: `${actorLabel} ordered ${serviceSummary} (${targetLabel}) · KES ${computedTotal.toLocaleString()} [${sourceLabel}]`,
    actorName: actorDisplay,
    actorEmail: order.customerEmail,
    actorSub: order.userSub,
    input: cleanPin || cleanId || order.customerPhone,
    status: `KES ${computedTotal}`,
  });

  return { order, notification };
}

export function deleteServiceOrderById(id: string): boolean {
  const cleanId = (id || '').trim();
  if (!cleanId) return false;
  const deletedSet = new Set(db.deletedServiceOrderIds || []);
  deletedSet.add(cleanId);
  db.deletedServiceOrderIds = Array.from(deletedSet).slice(-5000);

  const beforeLen = (db.serviceOrders || []).length;
  db.serviceOrders = (db.serviceOrders || []).filter((o) => o.id !== cleanId);
  void schedulePersist((d) => {
    d.deleteServiceOrderIds.add(cleanId);
    d.metaDirty = true;
  });
  return db.serviceOrders.length < beforeLen;
}

export function clearAdminLogs(scope: 'events' | 'userLogs' | 'visitors' | 'serviceOrders' | 'all'): void {
  const deletedEvSet = new Set(db.deletedEventIds || []);
  const deletedActSet = new Set(db.deletedActivityKeys || []);
  const deletedOrderSet = new Set(db.deletedServiceOrderIds || []);

  if (scope === 'events' || scope === 'all') {
    for (const ev of db.systemEvents) {
      if (ev?.id) deletedEvSet.add(ev.id);
    }
    db.systemEvents = [];
  }

  if (scope === 'userLogs' || scope === 'all') {
    for (const [sub, logs] of Object.entries(db.activityLogs)) {
      for (const item of logs || []) {
        if (item?.id) {
          deletedActSet.add(`${sub}:${item.id}`);
          deletedEvSet.add(`log-${item.id}`);
        }
      }
      db.activityLogs[sub] = [];
    }
  }

  if (scope === 'visitors' || scope === 'all') {
    db.visitors = {};
    db.visitorsClearedAt = new Date().toISOString();
  }

  if (scope === 'serviceOrders' || scope === 'all') {
    for (const o of db.serviceOrders || []) {
      if (o?.id) deletedOrderSet.add(o.id);
    }
    db.serviceOrders = [];
  }

  db.deletedEventIds = Array.from(deletedEvSet).slice(-5000);
  db.deletedActivityKeys = Array.from(deletedActSet).slice(-5000);
  db.deletedServiceOrderIds = Array.from(deletedOrderSet).slice(-5000);
  void schedulePersist((d) => {
    d.clearScopes.add(scope);
    d.metaDirty = true;
  });
}

// ==========================================
// All-Customer & Visitor Recording (Admin)
// ==========================================

export function recordCustomerActivity(params: {
  visitorId: string;
  user?: Pick<UserRecord, 'sub' | 'email' | 'name' | 'isGuest'> | null;
  ip?: string;
  userAgent?: string;
  deviceType?: 'mobile' | 'desktop' | 'pwa';
  domain?: string;
  referrer?: string;
  path?: string;
  action: SystemEventRecord['action'];
  input?: string;
  status?: string;
  detail?: string;
  incrementVisit?: boolean;
  incrementAttempt?: boolean;
  incrementCompleted?: boolean;
}): VisitorRecord {
  const now = new Date();
  const nowIso = now.toISOString();
  const cleanVid = (params.visitorId || '').trim() || `anon:${crypto.randomBytes(6).toString('hex')}`;
  const existing = db.visitors[cleanVid];

  const user = params.user;
  const resolvedAccountType: VisitorRecord['accountType'] = user
    ? user.isGuest
      ? 'guest_paid'
      : 'registered'
    : existing?.accountType || 'anonymous';

  const actionLabel = params.input
    ? `${params.action.toUpperCase()}: ${params.input}`
    : params.detail || params.action;

  const updated: VisitorRecord = {
    visitorId: cleanVid,
    userSub: user?.sub || existing?.userSub,
    email: user?.email || existing?.email,
    name: user?.name || existing?.name,
    accountType: resolvedAccountType,
    ip: params.ip || existing?.ip,
    userAgent: params.userAgent || existing?.userAgent,
    deviceType: params.deviceType || existing?.deviceType || 'desktop',
    domain: params.domain || existing?.domain,
    referrer: params.referrer || existing?.referrer,
    lastPath: params.path || existing?.lastPath,
    lastAction: actionLabel,
    visitCount: (existing?.visitCount || 0) + (params.incrementVisit ? 1 : existing ? 0 : 1),
    checksAttempted: (existing?.checksAttempted || 0) + (params.incrementAttempt ? 1 : 0),
    checksCompleted: (existing?.checksCompleted || 0) + (params.incrementCompleted ? 1 : 0),
    firstSeenAt: existing?.firstSeenAt || nowIso,
    lastSeenAt: nowIso,
  };

  db.visitors[cleanVid] = updated;

  const allVisitorKeys = Object.keys(db.visitors);
  if (allVisitorKeys.length > MAX_VISITORS) {
    allVisitorKeys
      .sort((a, b) => Date.parse(db.visitors[a].lastSeenAt || '') - Date.parse(db.visitors[b].lastSeenAt || ''))
      .slice(0, allVisitorKeys.length - MAX_VISITORS)
      .forEach((k) => {
        delete db.visitors[k];
      });
  }

  const shouldLogEvent =
    params.action !== 'visit' || !existing || params.incrementVisit;

  let loggedEventId: string | null = null;
  if (shouldLogEvent) {
    const event: SystemEventRecord = {
      id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      visitorId: cleanVid,
      userSub: updated.userSub,
      email: updated.email,
      name: updated.name,
      accountType: updated.accountType,
      ip: updated.ip,
      deviceType: updated.deviceType,
      action: params.action,
      input: params.input,
      status: params.status,
      detail: params.detail,
      createdAt: nowIso,
      timestamp: formatNairobiFullTimestamp(now),
    };
    db.systemEvents = [event, ...db.systemEvents].slice(0, MAX_SYSTEM_EVENTS);
    loggedEventId = event.id;
  }

  void schedulePersist((d) => {
    d.visitors.add(cleanVid);
    if (loggedEventId) d.systemEventIds.add(loggedEventId);
  });
  return updated;
}

export function getAdminOverviewData() {
  const deletedEventSet = new Set(db.deletedEventIds || []);
  const deletedActivitySet = new Set(db.deletedActivityKeys || []);

  const ipBySub = new Map<string, string>();
  const ipByEmail = new Map<string, string>();
  const emailsByIp = new Map<string, Set<string>>();

  const recordIpLink = (ip?: string, sub?: string, email?: string) => {
    const cleanIp = (ip || '').trim();
    if (!cleanIp || cleanIp === 'unknown' || cleanIp === '::1' || cleanIp === '127.0.0.1') return;
    if (sub && !ipBySub.has(sub)) ipBySub.set(sub, cleanIp);
    const normEmail = normalizeEmailForIdentity(email);
    if (normEmail) {
      if (!ipByEmail.has(normEmail)) ipByEmail.set(normEmail, cleanIp);
      const set = emailsByIp.get(cleanIp) || new Set<string>();
      set.add(normEmail);
      emailsByIp.set(cleanIp, set);
    }
  };

  for (const v of Object.values(db.visitors).sort(
    (a, b) => Date.parse(b.lastSeenAt || '') - Date.parse(a.lastSeenAt || '')
  )) {
    recordIpLink(v.ip, v.userSub, v.email);
  }
  for (const ev of db.systemEvents) {
    recordIpLink(ev.ip, ev.userSub, ev.email);
  }
  for (const u of Object.values(db.users)) {
    recordIpLink(u.lastIp || u.signupIp, u.sub, u.email);
  }

  const users = Object.values(db.users)
    .filter((u) => !u.mergedIntoSub)
    .map((u) => {
      const normEmail = normalizeEmailForIdentity(u.email) || (u.email || '').trim().toLowerCase();
      let lastIp = normalizeTrackableIp(u.lastIp) || normalizeTrackableIp(u.signupIp) || ipBySub.get(u.sub);
      if (!lastIp && Array.isArray(u.linkedSubs)) {
        for (const ls of u.linkedSubs) {
          if (ipBySub.get(ls)) {
            lastIp = ipBySub.get(ls);
            break;
          }
        }
      }
      if (!lastIp && normEmail) {
        lastIp = ipByEmail.get(normEmail);
      }
      const sharedIpEmails =
        lastIp && emailsByIp.has(lastIp)
          ? Array.from(emailsByIp.get(lastIp)!).filter((e) => e !== normEmail)
          : [];

      return {
        sub: u.sub,
        email: u.email,
        name: u.name,
        picture: u.picture,
        isGuest: Boolean(u.isGuest),
        freeChecksRemaining: u.freeChecksRemaining,
        paidChecksRemaining: u.paidChecksRemaining,
        totalChecksUsed: u.totalChecksUsed,
        blocked: Boolean(u.blocked),
        blockedAt: u.blockedAt,
        blockedReason: u.blockedReason,
        duplicateSuspected: Boolean(u.duplicateSuspected),
        freeChecksRevoked: Boolean(u.freeChecksRevoked),
        freeChecksRevokedReason: u.freeChecksRevokedReason,
        adminAwardedChecks: u.adminAwardedChecks || 0,
        lastIp,
        sharedIpEmails,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      };
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const visitorsByKey = new Map<string, VisitorRecord>();
  for (const v of Object.values(db.visitors)) {
    visitorsByKey.set(v.visitorId, v);
  }
  const linkedSubs = new Set(
    Object.values(db.visitors)
      .map((v) => v.userSub)
      .filter((s): s is string => Boolean(s))
  );
  for (const u of users) {
    if (!linkedSubs.has(u.sub)) {
      visitorsByKey.set(`account:${u.sub}`, {
        visitorId: `account:${u.sub}`,
        userSub: u.sub,
        email: u.email,
        name: u.name,
        accountType: u.isGuest ? 'guest_paid' : 'registered',
        visitCount: Math.max(1, u.totalChecksUsed),
        checksAttempted: u.totalChecksUsed,
        checksCompleted: u.totalChecksUsed,
        lastAction: u.totalChecksUsed > 0 ? `Completed ${u.totalChecksUsed} check(s)` : 'Signed in',
        firstSeenAt: u.createdAt,
        lastSeenAt: u.updatedAt,
      });
    }
  }

  const visitors = Array.from(visitorsByKey.values()).sort(
    (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );

  const orders = Object.values(db.transactions).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const licenses = Object.values(db.licenses).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const developerApiKeys = getAllDeveloperApiKeys();

  const userActivityLogs: AdminUserActivityLog[] = [];
  for (const [sub, logs] of Object.entries(db.activityLogs)) {
    const owner = db.users[sub];
    const ownerEmail = owner?.email || (sub.startsWith('guest:') ? 'Guest User' : sub);
    const ownerName = owner?.name || ownerEmail.split('@')[0] || 'User';
    const ownerIsGuest = Boolean(owner?.isGuest || sub.startsWith('guest:'));
    for (const entry of logs || []) {
      if (deletedActivitySet.has(`${sub}:${entry.id}`)) continue;
      userActivityLogs.push({
        ...entry,
        userSub: sub,
        userEmail: ownerEmail,
        userName: ownerName,
        isGuest: ownerIsGuest,
      });
    }
  }
  userActivityLogs.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));

  const mergedEvents: SystemEventRecord[] = db.systemEvents.filter((ev) => !deletedEventSet.has(ev.id));
  for (const log of userActivityLogs) {
    const syntheticId = `log-${log.id}`;
    if (deletedEventSet.has(syntheticId)) continue;
    const mappedAction: SystemEventRecord['action'] =
      log.mode === 'vat-exemption'
        ? 'vat_exemption'
        : log.mode === 'import-certificate'
        ? 'import_certificate'
        : log.mode === 'tax-station'
        ? 'tax_station'
        : log.mode;
    const alreadyExists = mergedEvents.some(
      (ev) =>
        ev.userSub === log.userSub &&
        ev.action === mappedAction &&
        (ev.input || '') === (log.input || '') &&
        Math.abs(Date.parse(ev.createdAt || '') - Date.parse(log.createdAt || '')) < 15000
    );
    if (!alreadyExists) {
      const taxpayerMeta = [log.pin, log.taxpayerName].filter(Boolean).join(' · ');
      const detailText = [taxpayerMeta, log.resultDetail || log.resultTitle || log.status]
        .filter(Boolean)
        .join(' — ');
      mergedEvents.push({
        id: syntheticId,
        visitorId: `account:${log.userSub}`,
        userSub: log.userSub,
        email: log.userEmail,
        name: log.userName,
        accountType: log.isGuest ? 'guest_paid' : 'registered',
        action: mappedAction,
        input: log.input,
        status: log.success ? 'SUCCESS' : 'FAILED',
        detail: detailText,
        timestamp: log.timestamp,
        createdAt: log.createdAt,
      });
    }
  }
  mergedEvents.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  const finalEvents = mergedEvents.slice(0, 5000);

  const paidOrders = orders.filter((o) => o.status === 'success');
  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const failedOrders = orders.filter((o) => o.status === 'failed');

  const deletedServiceOrderSet = new Set(db.deletedServiceOrderIds || []);
  const serviceOrders = (db.serviceOrders || [])
    .filter((o) => o?.id && !deletedServiceOrderSet.has(o.id))
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));

  return {
    stats: {
      totalUsers: users.length,
      registeredUsers: users.filter((u) => !u.isGuest).length,
      guestPasses: users.filter((u) => u.isGuest).length,
      totalVisitors: visitors.length,
      anonymousVisitors: visitors.filter((v) => v.accountType === 'anonymous').length,
      totalSystemEvents: finalEvents.length,
      totalUserLogs: userActivityLogs.length,
      totalOrders: orders.length,
      paidOrders: paidOrders.length,
      pendingOrders: pendingOrders.length,
      failedOrders: failedOrders.length,
      totalRevenueKes: paidOrders.reduce((sum, o) => sum + (Number(o.amountKes) || 0), 0),
      totalChecksUsed: users.reduce((sum, u) => sum + (Number(u.totalChecksUsed) || 0), 0),
      totalLicenses: licenses.length,
      activeApiKeys: developerApiKeys.filter(
        (k) => k.status === 'active' && Date.parse(k.expiresAt) > Date.now()
      ).length,
      unreadNotifications: (db.adminNotifications || []).filter((n) => !n.read).length,
      totalServiceOrders: serviceOrders.length,
    },
    cloudPersistenceEnabled: isCloudPersistenceConfigured(),
    databaseBackend: getDatabaseBackendInfo(),
    databaseSyncStatus: getCloudSyncStatus(),
    features: getFeatureFlags(),
    users,
    visitors,
    systemEvents: finalEvents,
    userActivityLogs,
    orders,
    serviceOrders,
    licenses,
    developerApiKeys,
  };
}
