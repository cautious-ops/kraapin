export type TaxpayerType = 'KE' | 'NKE' | 'NKENR' | 'COMP';

export interface TaxpayerTypeOption {
  code: TaxpayerType;
  label: string;
  description: string;
}

export interface SingleCheckPack {
  id: 'pack_2' | 'pack_6' | 'pack_15' | 'pack_45' | 'pack_100' | 'pack_250';
  checks: number;
  amountKes: number;
  label: string;
  badge?: string;
}

export interface BulkPricingTier {
  id: 'tier_10_50' | 'tier_51_100' | 'tier_101_500' | 'tier_501_1000';
  label: string;
  minIds: number;
  maxIds: number;
  checksGranted: number;
  amountKes: number;
}

export interface CreditsSummary {
  freeChecksRemaining: number;
  paidChecksRemaining: number;
  totalRemaining: number;
  totalChecksUsed: number;
  freeAllowance: number;
  isGuest?: boolean;
  isUnlimited?: boolean;
  freeChecksRevoked?: boolean;
  duplicateSuspected?: boolean;
  blocked?: boolean;
  firstPurchaseFreeBonusPending?: boolean;
  firstPurchaseFreeBonusClaimed?: boolean;
  firstPurchaseBonusMinKes?: number;
  guestEligibleForFirstPurchaseBonus?: boolean;
}

export interface AuthUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  isGuest?: boolean;
  isAdmin?: boolean;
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

export type KraServiceOrderSource = 'post_verify' | 'invalid_pin_prompt' | 'services_portal';

export interface KraServiceItem {
  id: string;
  title: string;
  shortLabel: string;
  category:
    | 'KRA PIN & Registration'
    | 'KRA Returns & Filing'
    | 'KRA Compliance'
    | 'Business & Compliance';
  price: string;
  priceAmount: number;
  description: string;
  turnaround: string;
  requirements: string;
  quickAfterVerify?: boolean;
}

export interface VerifiedOrderContext {
  pin: string;
  taxpayerName?: string;
  idNumber?: string;
  taxpayerType?: string;
  status?: string;
  obligations?: string[];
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

export interface SavedPinRecord {
  pin: string;
  name: string;
  idNumber: string;
  taxpayerType: TaxpayerType;
  status: string;
  obligations?: string[];
  savedAt: string;
}

export interface AdminUserSummary {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  isGuest: boolean;
  freeChecksRemaining: number;
  paidChecksRemaining: number;
  totalChecksUsed: number;
  blocked?: boolean;
  blockedAt?: string;
  blockedReason?: string;
  duplicateSuspected?: boolean;
  freeChecksRevoked?: boolean;
  freeChecksRevokedReason?: string;
  adminAwardedChecks?: number;
  lastIp?: string;
  sharedIpEmails?: string[];
  createdAt: string;
  updatedAt: string;
}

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
    | 'service_order'
    | 'auth_prompt'
    | 'payment_prompt';
  input?: string;
  status?: string;
  detail?: string;
  timestamp: string;
  createdAt: string;
}

export interface AdminUserActivityLog extends ActivityCheckLog {
  userSub: string;
  userEmail: string;
  userName: string;
  isGuest: boolean;
}

export interface DatabaseBackendInfo {
  kind: 'postgres' | 'kv-rest' | 'redis' | 'vercel-blob' | 'local-disk' | 'ephemeral-tmp';
  label: string;
  permanent: boolean;
  envHint?: string;
}

export interface DatabaseSyncStatus {
  lastLoadOk: boolean | null;
  lastLoadAt?: string;
  lastWriteOk: boolean | null;
  lastWriteAt?: string;
  lastError?: string;
  lastErrorAt?: string;
}

export interface DatabaseTestResult {
  ok: boolean;
  backend: DatabaseBackendInfo;
  latencyMs: number;
  details: string;
  error?: string;
  syncStatus?: DatabaseSyncStatus;
}

export interface FeatureFlags {
  vatExemptionLive: boolean;
  importCertificateLive?: boolean;
  taxStationLive?: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AdminOverviewResponse {
  adminEmail: string;
  domain: string;
  runtime: string;
  setupStatus: {
    loginDomain: boolean;
    loginClientId: boolean;
    loginClientSecret: boolean;
    paystackSecretKey: boolean;
    paystackPublicKey: boolean;
    kraKeysSaved: boolean;
    vatKeysSaved?: boolean;
    importCertKeysSaved?: boolean;
    taxStationKeysSaved?: boolean;
    developerApiKeys?: boolean;
    cloudPersistence?: boolean;
    databaseBackend?: DatabaseBackendInfo;
    databaseSyncStatus?: DatabaseSyncStatus;
  };
  overview: {
    stats: {
      totalUsers: number;
      registeredUsers: number;
      guestPasses: number;
      totalVisitors: number;
      anonymousVisitors: number;
      totalSystemEvents: number;
      totalUserLogs?: number;
      totalOrders: number;
      paidOrders: number;
      pendingOrders: number;
      failedOrders: number;
      totalRevenueKes: number;
      totalChecksUsed: number;
      totalLicenses: number;
      activeApiKeys?: number;
      unreadNotifications?: number;
      totalServiceOrders?: number;
    };
    cloudPersistenceEnabled?: boolean;
    databaseBackend?: DatabaseBackendInfo;
    databaseSyncStatus?: DatabaseSyncStatus;
    features?: FeatureFlags;
    users: AdminUserSummary[];
    visitors: VisitorRecord[];
    systemEvents: SystemEventRecord[];
    userActivityLogs?: AdminUserActivityLog[];
    orders: PaymentTransaction[];
    serviceOrders?: ServiceOrderRecord[];
    licenses: SiteLicenseRecord[];
    developerApiKeys?: DeveloperApiKeyRecord[];
  };
}

export interface PublicAuthConfig {
  loginConfigured: boolean;
  loginDomain?: string | null;
  paystackConfigured: boolean;
  paystackPublicKey: string | null;
  adsenseClientId?: string | null;
  callbackUrl?: string;
  paymentCallbackUrl?: string;
  githubRepoUrl?: string | null;
  features?: FeatureFlags;
  setupStatus?: {
    loginDomain: boolean;
    loginClientId: boolean;
    loginClientSecret: boolean;
    paystackSecretKey: boolean;
    paystackPublicKey: boolean;
    kraKeysSaved: boolean;
    vatKeysSaved?: boolean;
    importCertKeysSaved?: boolean;
    taxStationKeysSaved?: boolean;
    developerApiKeys?: boolean;
    cloudPersistence?: boolean;
    databaseBackend?: DatabaseBackendInfo;
    databaseSyncStatus?: DatabaseSyncStatus;
  };
  pricing: {
    freeAllowance: number;
    firstPurchaseBonusMinKes?: number;
    pricePerCheckKes: number;
    minChecks?: number;
    minAmountKes?: number;
    siteLicensePriceKes: number;
    apiKeyAnnualPriceKes?: number;
    currency: string;
    singlePacks?: SingleCheckPack[];
    bulkTiers?: BulkPricingTier[];
  };
}

export interface IdLookupResult {
  TaxpayerPIN: string;
  TaxpayerName: string;
  TaxpayerType: TaxpayerType;
  TaxpayerID: string;
  Status?: string;
  ErrorCode?: string;
  ErrorMessage?: string;
  isSimulated?: boolean;
  _credits?: CreditsSummary;
  _sessionToken?: string;
}

export interface PinVerifyResult {
  KRAPIN: string;
  Name: string;
  StatusOfPIN: string;
  Obligations?: string[];
  TaxpayerType?: string;
  ErrorCode?: string;
  Message?: string;
  isSimulated?: boolean;
  _credits?: CreditsSummary;
  _sessionToken?: string;
}

export interface BulkItemResult {
  id: string;
  mode?: 'id' | 'pin';
  taxpayerType: TaxpayerType;
  success: boolean;
  pin: string;
  name: string;
  status?: string;
  obligations?: string[];
  error?: string;
  timestamp: string;
}

export interface VatExemptionDetailRecord {
  certiNo: string;
  issueDt: string;
  statusFlag: string;
}

export interface VatExemptionCertificateDetails {
  taxPayerName: string;
  pinNo: string;
  vatExemptionCheckerDtls: VatExemptionDetailRecord[];
}

export type VatExemptionTargetEnv = 'sandbox' | 'production' | 'simulator';

export interface VatExemptionResult {
  response_message: string;
  response_code: string;
  response_status: string;
  vatExemptionCertificateDetails: VatExemptionCertificateDetails | null;
  VatExemptionCertificateNo?: string;
  isValid?: boolean;
  isSimulated?: boolean;
  _diagnostics?: {
    targetEnv: VatExemptionTargetEnv;
    endpointUrl: string;
    tokenOrigin: string;
    credentialSource: string;
    httpStatus: number;
    latencyMs: number;
    rawResponse: unknown;
  };
  _credits?: CreditsSummary;
  _sessionToken?: string;
}

export interface ImportCertificateRecord {
  certiNo: string;
  issueDt: string;
  statusFlag: string;
  productCode: string;
}

export interface ImportCertificateDetails {
  taxPayerName: string;
  pinNo: string;
  importCertDtls: ImportCertificateRecord[];
}

export interface ImportCertificateResult {
  response_message: string;
  response_code: string;
  response_status: string;
  importCertificate_Dtls: ImportCertificateDetails | null;
  pin_no?: string;
  isValid?: boolean;
  isSimulated?: boolean;
  _diagnostics?: {
    targetEnv: VatExemptionTargetEnv;
    endpointUrl: string;
    tokenOrigin: string;
    credentialSource: string;
    httpStatus: number;
    latencyMs: number;
    rawResponse: unknown;
  };
  _credits?: CreditsSummary;
  _sessionToken?: string;
}

export interface TaxStationData {
  kraPin: string;
  stationName: string;
}

export interface TaxStationResult {
  ResponseCode: string;
  Message: string;
  Status: string;
  STATIONDATA: TaxStationData | null;
  kraPin?: string;
  isValid?: boolean;
  isSimulated?: boolean;
  _diagnostics?: {
    targetEnv: VatExemptionTargetEnv;
    endpointUrl: string;
    tokenOrigin: string;
    credentialSource: string;
    httpStatus: number;
    latencyMs: number;
    rawResponse: unknown;
  };
  _credits?: CreditsSummary;
  _sessionToken?: string;
}

export interface ActivityCheckLog {
  id: string;
  mode:
    | 'id'
    | 'pin'
    | 'obligations'
    | 'vat-exemption'
    | 'import-certificate'
    | 'tax-station'
    | 'bulk'
    | 'pocket';
  input: string;
  taxpayerType?: TaxpayerType;
  success: boolean;
  resultTitle?: string;
  resultDetail?: string;
  pin?: string;
  taxpayerName?: string;
  status?: string;
  obligations?: string[];
  timestamp: string;
  createdAt?: string;
}

export interface ApiSettings {
  mode: 'live' | 'sandbox';
  domain?: string;
  appUrl?: string;
  idConsumerKey: string;
  idConsumerSecret: string;
  pinConsumerKey: string;
  pinConsumerSecret: string;
}
