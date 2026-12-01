import {
  ActivityCheckLog,
  AdminNotificationRecord,
  AdminOverviewResponse,
  AuthUser,
  BulkPricingTier,
  CreditsSummary,
  DatabaseTestResult,
  DeveloperApiKeyRecord,
  FeatureFlags,
  KraServiceOrderSource,
  PaymentTransaction,
  PublicAuthConfig,
  SavedPinRecord,
  ServiceOrderLineItem,
  SingleCheckPack,
  SiteLicenseRecord,
  TaxpayerType,
} from '../types';

const SESSION_TOKEN_KEY = 'kra_checker_session_token';
const CACHED_USER_KEY = 'kra_checker_cached_user';
const CACHED_CREDITS_KEY = 'kra_checker_cached_credits';
const FORCE_LOGIN_PROMPT_KEY = 'kra_checker_force_login_prompt';
const PENDING_GUEST_MERGE_TOKEN_KEY = 'kra_checker_pending_guest_token';

export const DEFAULT_SINGLE_CHECK_PACKS: SingleCheckPack[] = [
  { id: 'pack_2', checks: 2, amountKes: 20, label: 'Minimum M-Pesa Entry' },
  { id: 'pack_6', checks: 6, amountKes: 50, label: '5 + 1 Bonus Pack', badge: '+1 Bonus' },
  { id: 'pack_15', checks: 15, amountKes: 100, label: 'Daily Cyber Cafe Pack', badge: 'Popular' },
  { id: 'pack_45', checks: 45, amountKes: 250, label: 'Standard Value Pack' },
  { id: 'pack_100', checks: 100, amountKes: 500, label: 'Business Pack', badge: 'Best Value' },
  { id: 'pack_250', checks: 250, amountKes: 1000, label: 'Agency Pack', badge: 'Max Savings' },
];

export const DEFAULT_BULK_TIERS: BulkPricingTier[] = [
  { id: 'tier_10_50', label: '10 – 50 IDs', minIds: 10, maxIds: 50, checksGranted: 50, amountKes: 250 },
  { id: 'tier_51_100', label: '51 – 100 IDs', minIds: 51, maxIds: 100, checksGranted: 100, amountKes: 450 },
  { id: 'tier_101_500', label: '101 – 500 IDs', minIds: 101, maxIds: 500, checksGranted: 500, amountKes: 1500 },
  { id: 'tier_501_1000', label: '501 – 1,000 IDs', minIds: 501, maxIds: 1000, checksGranted: 1000, amountKes: 2500 },
];

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || localStorage.getItem('openkra_session_token');
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
      localStorage.removeItem(FORCE_LOGIN_PROMPT_KEY);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem('openkra_session_token');
    }
  } catch {
    // Ignore storage failures
  }
}

export function savePendingGuestToken(token?: string | null): void {
  try {
    const candidate = token || getStoredSessionToken();
    if (candidate) {
      localStorage.setItem(PENDING_GUEST_MERGE_TOKEN_KEY, candidate);
    }
  } catch {
    // Ignore storage failures
  }
}

export function getPendingGuestToken(): string | null {
  try {
    return localStorage.getItem(PENDING_GUEST_MERGE_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function clearPendingGuestToken(): void {
  try {
    localStorage.removeItem(PENDING_GUEST_MERGE_TOKEN_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function getStoredUserSnapshot(): { user: AuthUser | null; credits: CreditsSummary | null } {
  try {
    const token = getStoredSessionToken();
    if (!token) return { user: null, credits: null };
    const rawUser = localStorage.getItem(CACHED_USER_KEY);
    const rawCredits = localStorage.getItem(CACHED_CREDITS_KEY);
    return {
      user: rawUser ? (JSON.parse(rawUser) as AuthUser) : null,
      credits: rawCredits ? (JSON.parse(rawCredits) as CreditsSummary) : null,
    };
  } catch {
    return { user: null, credits: null };
  }
}

export function setStoredUserSnapshot(user: AuthUser | null, credits?: CreditsSummary | null): void {
  try {
    if (user) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
    if (credits !== undefined) {
      if (credits) {
        localStorage.setItem(CACHED_CREDITS_KEY, JSON.stringify(credits));
      } else {
        localStorage.removeItem(CACHED_CREDITS_KEY);
      }
    }
  } catch {
    // Ignore storage failures
  }
}

const VISITOR_ID_KEY = 'kra_checker_visitor_id';

export function getOrCreateVisitorId(): string {
  try {
    let vid = localStorage.getItem(VISITOR_ID_KEY);
    if (!vid || vid.length < 8) {
      vid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `vis_${crypto.randomUUID()}`
          : `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_ID_KEY, vid);
    }
    return vid;
  } catch {
    return '';
  }
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const vid = getOrCreateVisitorId();
  if (vid) headers['X-Visitor-Id'] = vid;
  const token = getStoredSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function reportAppVisit(detail?: string): Promise<void> {
  try {
    const vid = getOrCreateVisitorId();
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as any)?.standalone);
    await fetch('/api/analytics/visit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        visitorId: vid,
        path: window.location.pathname || '/',
        referrer: document.referrer || '',
        standalone,
        action: 'visit',
        detail: detail || 'Opened KRA PIN Checker',
      }),
    });
  } catch {
    // Non-blocking visitor analytics
  }
}

export async function fetchPublicAuthConfig(): Promise<PublicAuthConfig> {
  const params = new URLSearchParams({
    origin: window.location.origin,
  });
  const res = await fetch(`/api/auth/config?${params.toString()}`, {
    headers: {
      ...getAuthHeaders(),
    },
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load login & billing configuration.');
  }
  return res.json();
}

export async function fetchCurrentSession(): Promise<{
  authenticated: boolean;
  offlineFallback?: boolean;
  blocked?: boolean;
  blockedMessage?: string;
  user: AuthUser | null;
  credits: CreditsSummary | null;
  transactions: PaymentTransaction[];
}> {
  const cached = getStoredUserSnapshot();
  try {
    const res = await fetch('/api/auth/me', {
      headers: {
        ...getAuthHeaders(),
      },
      credentials: 'include',
    });

    if (res.status === 403) {
      const blockedData = await res.json().catch(() => ({}));
      if (blockedData?.error === 'USER_BLOCKED' || blockedData?.blocked) {
        setStoredSessionToken(null);
        setStoredUserSnapshot(null, null);
        return {
          authenticated: false,
          blocked: true,
          blockedMessage:
            blockedData.message || 'Your account has been suspended by the administrator.',
          user: null,
          credits: null,
          transactions: [],
        };
      }
    }

    if (!res.ok) {
      // Keep user logged in across transient 5xx/cold-start errors until explicit logout
      if (cached.user) {
        return {
          authenticated: true,
          offlineFallback: true,
          user: cached.user,
          credits: cached.credits,
          transactions: [],
        };
      }
      return { authenticated: false, user: null, credits: null, transactions: [] };
    }

    const data = await res.json();
    if (data._sessionToken) {
      setStoredSessionToken(data._sessionToken);
    }
    if (data.authenticated && data.user) {
      setStoredUserSnapshot(data.user, data.credits ?? null);
    } else if (data.authenticated === false) {
      setStoredSessionToken(null);
      setStoredUserSnapshot(null, null);
    }
    return data;
  } catch {
    // Offline or network drop: keep logged-in session alive from local snapshot
    if (cached.user) {
      return {
        authenticated: true,
        offlineFallback: true,
        user: cached.user,
        credits: cached.credits,
        transactions: [],
      };
    }
    return { authenticated: false, user: null, credits: null, transactions: [] };
  }
}

export async function getLoginAuthorizeUrl(promptLogin = false): Promise<{
  url?: string;
  redirectUri: string;
  error?: string;
  message?: string;
}> {
  let shouldPromptLogin = promptLogin;
  try {
    if (!shouldPromptLogin && localStorage.getItem(FORCE_LOGIN_PROMPT_KEY) === '1') {
      shouldPromptLogin = true;
    }
  } catch {
    // Ignore storage access failure
  }

  const params = new URLSearchParams({
    origin: window.location.origin,
  });
  if (shouldPromptLogin) params.set('prompt', 'login');

  const res = await fetch(`/api/auth/url?${params.toString()}`, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const rawText = await res.text().catch(() => '');
  let data: any = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const cleanText = rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 160) : '';
    return {
      redirectUri: data.redirectUri || `${window.location.origin}/auth/callback`,
      error: data.error || 'LOGIN_ERROR',
      message:
        data.message ||
        cleanText ||
        `Login server returned HTTP ${res.status}.`,
    };
  }
  return data;
}

export async function mergeGuestPassSession(guestToken: string): Promise<{
  ok: boolean;
  mergedPaidChecks: number;
  bonusFreeChecksAwarded?: number;
  user?: AuthUser | null;
  credits?: CreditsSummary | null;
  transactions?: PaymentTransaction[];
  _sessionToken?: string;
}> {
  const res = await fetch('/api/auth/merge-guest', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ guestToken }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to combine guest pass checks.');
  }
  if (data._sessionToken) {
    setStoredSessionToken(data._sessionToken);
  }
  if (data.user) {
    setStoredUserSnapshot(data.user, data.credits ?? null);
  }
  return {
    ok: Boolean(data.ok),
    mergedPaidChecks: Number(data.mergedPaidChecks || 0),
    bonusFreeChecksAwarded: Number(data.bonusFreeChecksAwarded || 0),
    user: data.user,
    credits: data.credits,
    transactions: data.transactions,
    _sessionToken: data._sessionToken,
  };
}

export async function logoutSession(): Promise<void> {
  setStoredSessionToken(null);
  setStoredUserSnapshot(null, null);
  try {
    localStorage.setItem(FORCE_LOGIN_PROMPT_KEY, '1');
  } catch {
    // Ignore storage failures
  }
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  }).catch(() => {});
}

export async function initializePaystackPayment(
  checksCount = 2,
  guestEmail?: string,
  bulkTierId?: BulkPricingTier['id'],
  packId?: SingleCheckPack['id']
): Promise<{
  authorization_url: string;
  access_code: string;
  reference: string;
  amountKes: number;
  checksCount: number;
  purchaseType?: 'checks' | 'bulk_tier';
  bulkTierId?: string;
  isGuest: boolean;
}> {
  const res = await fetch('/api/payments/paystack/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      checksCount,
      bulkTierId,
      packId,
      email: guestEmail,
      origin: window.location.origin,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || 'Failed to initialize Paystack checkout.');
    err.code = data.error;
    throw err;
  }
  return data;
}

export async function initiateDirectMpesaStkPush(params: {
  phoneNumber: string;
  checksCount?: number;
  bulkTierId?: string;
  packId?: string;
  guestEmail?: string;
}): Promise<{
  ok: boolean;
  paid: boolean;
  reference: string;
  status: string;
  displayText: string;
  amountKes: number;
  checksCount: number;
  purchaseType?: 'checks' | 'bulk_tier';
  bulkTierId?: string;
  phone: string;
  isGuest?: boolean;
  bonusFreeChecksAwarded?: number;
  _sessionToken?: string;
  user?: AuthUser | null;
  credits?: CreditsSummary | null;
}> {
  const res = await fetch('/api/payments/paystack/stk-push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      phoneNumber: params.phoneNumber,
      checksCount: params.checksCount,
      bulkTierId: params.bulkTierId,
      packId: params.packId,
      email: params.guestEmail,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || 'Failed to send M-Pesa STK prompt.');
    err.code = data.error;
    throw err;
  }
  if (data._sessionToken) {
    setStoredSessionToken(data._sessionToken);
  }
  return data;
}

export async function initializeSiteLicensePayment(
  email: string,
  targetDomain: string
): Promise<{
  authorization_url: string;
  access_code: string;
  reference: string;
  amountKes: number;
  targetDomain: string;
}> {
  const res = await fetch('/api/payments/paystack/initialize-license', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      email,
      targetDomain,
      origin: window.location.origin,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || 'Failed to initialize site license checkout.');
    err.code = data.error;
    throw err;
  }
  return data;
}

export async function initializeApiKeyPayment(
  email: string,
  label: string
): Promise<{
  authorization_url: string;
  access_code: string;
  reference: string;
  amountKes: number;
  label: string;
}> {
  const res = await fetch('/api/payments/paystack/initialize-api-key', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      email,
      label,
      origin: window.location.origin,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || 'Failed to initialize annual API key checkout.');
    err.code = data.error;
    throw err;
  }
  return data;
}

export async function verifyPaystackPayment(
  reference: string,
  options?: { allowPending?: boolean }
): Promise<{
  ok: boolean;
  pending?: boolean;
  status?: string;
  alreadyProcessed?: boolean;
  purchaseType?: 'checks' | 'bulk_tier' | 'site_license' | 'api_key';
  checksAdded?: number;
  bonusFreeChecksAwarded?: number;
  transaction?: PaymentTransaction;
  _sessionToken?: string;
  guestToken?: string;
  user?: AuthUser | null;
  credits?: CreditsSummary | null;
  license?: SiteLicenseRecord;
  apiKeyRecord?: DeveloperApiKeyRecord;
  message?: string;
}> {
  const res = await fetch('/api/payments/paystack/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ reference, allowPending: Boolean(options?.allowPending) }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || data.error || 'Payment verification failed.');
    err.code = data.error;
    err.status = data.status;
    throw err;
  }
  if (data._sessionToken) {
    setStoredSessionToken(data._sessionToken);
  }
  return data;
}

export async function fetchPaymentHistory(): Promise<{
  credits: CreditsSummary;
  transactions: PaymentTransaction[];
}> {
  const res = await fetch('/api/payments/history', {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load payment history.');
  }
  return res.json();
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const res = await fetch('/api/admin/overview', {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to load administrator dashboard.');
  }
  return data;
}

export async function testAdminDatabaseSave(): Promise<DatabaseTestResult> {
  const res = await fetch('/api/admin/db-test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Database save test failed.');
  }
  return data;
}

// ==========================================
// Account KRA PIN Pocket (Max 10 PINs)
// ==========================================

export async function fetchPinPocket(): Promise<{ pocket: SavedPinRecord[]; maxPins: number }> {
  const res = await fetch('/api/user/pocket', {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.message || 'Failed to load KRA PIN Pocket.');
    err.code = data.error;
    throw err;
  }
  return data;
}

export async function savePinToPocket(payload: {
  idNumber?: string;
  taxpayerType?: TaxpayerType;
  mode?: 'live' | 'sandbox';
  pin?: string;
  name?: string;
  status?: string;
  obligations?: string[];
}): Promise<{
  ok: boolean;
  alreadySaved?: boolean;
  updated?: boolean;
  savedItem?: SavedPinRecord;
  pocket: SavedPinRecord[];
  maxPins: number;
  _credits?: CreditsSummary;
  _sessionToken?: string;
}> {
  const res = await fetch('/api/user/pocket', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (data._sessionToken) {
    setStoredSessionToken(data._sessionToken);
  }
  if (!res.ok) {
    if (res.status === 403 && (data.error === 'USER_BLOCKED' || data.blocked)) {
      setStoredSessionToken(null);
      setStoredUserSnapshot(null, null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('kra-user-blocked', {
            detail: { message: data.message || 'Your account has been suspended by the administrator.' },
          })
        );
      }
    }
    const err: any = new Error(data.message || 'Failed to save PIN to pocket.');
    err.code = data.error;
    err.status = res.status;
    err.credits = data.credits;
    throw err;
  }
  return data;
}

export async function syncPinPocket(items: SavedPinRecord[]): Promise<SavedPinRecord[]> {
  const res = await fetch('/api/user/pocket/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return items;
  return data.pocket || items;
}

export async function removePinFromPocket(pin: string): Promise<SavedPinRecord[]> {
  const res = await fetch(`/api/user/pocket/${encodeURIComponent(pin)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to remove PIN from pocket.');
  }
  return data.pocket || [];
}

// ==========================================
// Account-Synced Activity Log
// ==========================================

export async function fetchAccountActivityLogs(): Promise<ActivityCheckLog[]> {
  const res = await fetch('/api/user/activity', {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return data.logs || [];
}

export async function syncAccountActivityLogs(logs: ActivityCheckLog[]): Promise<ActivityCheckLog[]> {
  const res = await fetch('/api/user/activity/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ logs }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return logs;
  return data.logs || logs;
}

export async function clearAccountActivityLogs(): Promise<void> {
  await fetch('/api/user/activity', {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  }).catch(() => {});
}

// ==========================================
// Annual Developer API Keys (KSh 1,000 / year)
// ==========================================

export async function fetchUserDeveloperApiKeys(): Promise<DeveloperApiKeyRecord[]> {
  const res = await fetch('/api/user/api-keys', {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return data.apiKeys || [];
}

export async function regenerateUserApiKey(id: string): Promise<DeveloperApiKeyRecord> {
  const res = await fetch(`/api/user/api-keys/${encodeURIComponent(id)}/regenerate`, {
    method: 'POST',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.apiKeyRecord) {
    throw new Error(data.message || 'Failed to regenerate API key.');
  }
  return data.apiKeyRecord;
}

export async function revokeUserApiKey(id: string): Promise<void> {
  const res = await fetch(`/api/user/api-keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to revoke API key.');
  }
}

// ==========================================
// Admin Notifications & Permanent Log Deletion
// ==========================================

export async function fetchAdminNotifications(since?: string): Promise<{
  notifications: AdminNotificationRecord[];
  unreadCount: number;
}> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : '';
  const res = await fetch(`/api/admin/notifications${qs}`, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to load admin notifications.');
  }
  return {
    notifications: data.notifications || [],
    unreadCount: data.unreadCount || 0,
  };
}

export async function markAdminNotificationsReadApi(ids?: string[]): Promise<{
  notifications: AdminNotificationRecord[];
  unreadCount: number;
}> {
  const res = await fetch('/api/admin/notifications/read', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ ids }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to update notification read status.');
  }
  return {
    notifications: data.notifications || [],
    unreadCount: data.unreadCount || 0,
  };
}

export async function deleteAdminSystemEvent(id: string): Promise<void> {
  const res = await fetch(`/api/admin/logs/event/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to delete system event.');
}

export async function deleteAdminUserLog(sub: string, id: string): Promise<void> {
  const res = await fetch(
    `/api/admin/logs/activity/${encodeURIComponent(sub)}/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
      credentials: 'include',
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to delete user activity log.');
}

export async function clearAdminLogsApi(
  scope: 'events' | 'userLogs' | 'visitors' | 'serviceOrders' | 'all'
): Promise<void> {
  const res = await fetch('/api/admin/logs/clear', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ scope }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to delete logs.');
}

export async function recordKraServiceOrder(payload: {
  services: ServiceOrderLineItem[];
  source: KraServiceOrderSource;
  orderChannel?: 'online' | 'whatsapp';
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  pin?: string;
  taxpayerName?: string;
  idNumber?: string;
  note?: string;
}): Promise<{ ok: boolean; orderId?: string; message?: string }> {
  try {
    const res = await fetch('/api/services/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      keepalive: payload.orderChannel === 'whatsapp',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data.message || 'Could not submit service order.' };
    }
    return { ok: true, orderId: data.orderId, ...data };
  } catch {
    return { ok: false, message: 'Network error submitting service order.' };
  }
}

export async function deleteAdminServiceOrder(id: string): Promise<void> {
  const res = await fetch(`/api/admin/service-orders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to delete service order.');
}

export async function revokeAdminApiKey(id: string): Promise<void> {
  const res = await fetch(`/api/admin/api-keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to revoke API key.');
}

export async function updateVatExemptionLiveStatus(live: boolean): Promise<{
  ok: boolean;
  features: FeatureFlags;
}> {
  const res = await fetch('/api/admin/vat-exemption/status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ live }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to update VAT Exemption visibility status.');
  }
  return data;
}

export async function updateImportCertificateLiveStatus(live: boolean): Promise<{
  ok: boolean;
  features: FeatureFlags;
}> {
  const res = await fetch('/api/admin/import-certificate/status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ live }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to update Import Certificate visibility status.');
  }
  return data;
}

export async function updateTaxStationLiveStatus(live: boolean): Promise<{
  ok: boolean;
  features: FeatureFlags;
}> {
  const res = await fetch('/api/admin/tax-station/status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ live }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to update Tax Station visibility status.');
  }
  return data;
}

export async function adminSetUserBlocked(
  sub: string,
  blocked: boolean,
  reason?: string
): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(sub)}/block`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ blocked, reason }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to update user block status.');
  }
  return data;
}

export async function adminRevokeUserFreeChecks(
  sub: string,
  options?: { duplicateSuspected?: boolean; reason?: string }
): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(sub)}/revoke-free-checks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      duplicateSuspected: options?.duplicateSuspected ?? true,
      reason: options?.reason,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to remove free checks.');
  }
  return data;
}

export async function adminAwardUserFreeChecks(
  sub: string,
  count: number,
  mode: 'add' | 'set' = 'add'
): Promise<{ ok: boolean; freeChecksRemaining?: number }> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(sub)}/award-checks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ count, mode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Failed to award free checks.');
  }
  return data;
}
