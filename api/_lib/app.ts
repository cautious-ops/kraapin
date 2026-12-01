import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import {
  generateDeterministicTaxpayer,
  generateDeterministicPinVerification,
  generateDeterministicVatExemption,
  generateDeterministicImportCertificate,
  generateDeterministicTaxStation,
} from './kraMockData';
import {
  ADMIN_EMAIL,
  isAdminEmail,
  PRICE_PER_CHECK_KES,
  MIN_PAYSTACK_CHECKS,
  MIN_PAYSTACK_AMOUNT_KES,
  FREE_CHECKS_ALLOWANCE,
  FIRST_PURCHASE_FREE_BONUS_MIN_KES,
  SITE_LICENSE_PRICE_KES,
  API_KEY_ANNUAL_PRICE_KES,
  SINGLE_CHECK_PACKS,
  BULK_PRICING_TIERS,
  MAX_SAVED_PINS_IN_POCKET,
  getSingleCheckPackById,
  resolveSingleCheckPackAmountKes,
  getBulkTierById,
  UserRecord,
  DeveloperApiKeyRecord,
  upsertLoginUser,
  ensureGuestUser,
  mergeGuestUserIntoAccount,
  formatNairobiFullTimestamp,
  formatActorDisplayName,
  hydrateUserFromSession,
  findCanonicalLoginUser,
  getUserBySub,
  setUserBlockedStatus,
  revokeUserFreeChecks,
  awardUserFreeChecks,
  getUserCreditsSummary,
  consumeCheckCredit,
  createPendingTransaction,
  getTransaction,
  markTransactionVerified,
  markTransactionFailed,
  getUserTransactions,
  getAdminOverviewData,
  getUserPinPocket,
  savePinToUserPocket,
  removePinFromUserPocket,
  mergeUserPinPocket,
  getUserActivityLogs,
  addUserActivityLog,
  mergeUserActivityLogs,
  ensureStoreHydrated,
  flushPersistence,
  recordCustomerActivity,
  SystemEventRecord,
  findDeveloperApiKeyBySecret,
  recordDeveloperApiKeyUsage,
  getUserDeveloperApiKeys,
  getAllDeveloperApiKeys,
  regenerateDeveloperApiKey,
  revokeDeveloperApiKey,
  recordAdminNotification,
  subscribeAdminNotifications,
  getAdminNotifications,
  markAdminNotificationsRead,
  deleteAdminNotification,
  deleteSystemEventById,
  deleteUserActivityLog,
  clearAdminLogs,
  recordServiceOrder,
  deleteServiceOrderById,
  ServiceOrderLineItem,
  upsertPushSubscription,
  removePushSubscriptionByEndpoint,
  isCloudPersistenceConfigured,
  getDatabaseBackendInfo,
  getDatabaseSyncStatus,
  testDatabasePersistenceRoundtrip,
  getFeatureFlags,
  setVatExemptionLive,
  setImportCertificateLive,
  setTaxStationLive,
} from './store';
import {
  getOrCreateVapidKeys,
  notifyAdminsViaWebPush,
  sendWebPushToSubscriptions,
} from './push';
import {
  createSessionToken,
  verifySessionToken,
  createOAuthStateToken,
  verifyOAuthStateToken,
  generatePkcePair,
  extractSessionFromRequest,
  extractDeveloperApiKeyFromRequest,
  getConfiguredDeveloperKeys,
  setSessionCookie,
  clearSessionCookie,
} from './auth';

dotenv.config();

// Deliver every real-time Admin event (logins, KRA checks, payments) via Web Push to installed iOS/Android/PC Admin devices
subscribeAdminNotifications((notif) => {
  void notifyAdminsViaWebPush(notif);
});

const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Saved fallback KRA gateway credentials (Vercel / server env vars ALWAYS take priority)
const DEFAULT_KEYS = {
  ID_KEY: 'coj6mZALLuwJXAHNcZ3nXKxCdymRndlMoQoxX7YmAJWDnZ5w',
  ID_SECRET: 'cCjQ6zoDwQBjRMdQ1A3ZHq79HvCjDkULMsq40U3PfAUdHgEQfISAMIZqZTZPGodZ',
  PIN_KEY: 'lCogU8wvW7EcjFdCTWt6xZGtLCZIpyi50fAIBIjUUZ9rwfBj',
  PIN_SECRET: 'gvXDXZJRKmNqWqrte4NrQAaG0ibxogvhoRTsHMv8CHrqShKbjKoWvz0VkxJ3nlwt',
  DOMAIN: 'krachecker.mwashcyber.co.ke',
  APP_URL: 'http://localhost:3000',
};

function normalizeKraOrigin(rawUrl: string, fallback = 'https://api.kra.go.ke'): string {
  const cleaned = cleanEnvValue(rawUrl);
  if (!cleaned) return fallback;
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    return new URL(withProto).origin;
  } catch {
    return withProto.replace(/\/+$/, '');
  }
}

function getKraApiBaseUrl(): string {
  return normalizeKraOrigin(process.env.KRA_API_BASE_URL || 'https://api.kra.go.ke', 'https://api.kra.go.ke');
}

function isOwnerDeploymentHost(_req?: express.Request): boolean {
  if (cleanEnvValue(process.env.REQUIRE_CUSTOM_KRA_KEYS).toLowerCase() === 'true') {
    return false;
  }
  // Work seamlessly on any URL/domain the app is installed in unless REQUIRE_CUSTOM_KRA_KEYS=true is explicitly set
  return true;
}

function getKraCredentials(
  kind: 'id' | 'pin',
  req?: express.Request
): { key: string; secret: string; isCustomEnv: boolean } {
  const allowOwnerFallback = isOwnerDeploymentHost(req);

  if (kind === 'pin') {
    const envKey = cleanEnvValue(process.env.KRA_PIN_CONSUMER_KEY);
    const envSecret = cleanEnvValue(process.env.KRA_PIN_CONSUMER_SECRET);
    if (envKey && envSecret) {
      return { key: envKey, secret: envSecret, isCustomEnv: true };
    }
    if (!allowOwnerFallback) {
      return { key: '', secret: '', isCustomEnv: false };
    }
    return {
      key: DEFAULT_KEYS.PIN_KEY,
      secret: DEFAULT_KEYS.PIN_SECRET,
      isCustomEnv: false,
    };
  }
  const envKey = cleanEnvValue(process.env.KRA_ID_CONSUMER_KEY);
  const envSecret = cleanEnvValue(process.env.KRA_ID_CONSUMER_SECRET);
  if (envKey && envSecret) {
    return { key: envKey, secret: envSecret, isCustomEnv: true };
  }
  if (!allowOwnerFallback) {
    return { key: '', secret: '', isCustomEnv: false };
  }
  return {
    key: DEFAULT_KEYS.ID_KEY,
    secret: DEFAULT_KEYS.ID_SECRET,
    isCustomEnv: false,
  };
}

function cleanEnvValue(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/[\r\n\t\s]+/g, '')
    .trim();
}

function normalizeDomain(raw?: string | null): string {
  return cleanEnvValue(raw)
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

function getLoginConfig() {
  // Prefer complete matched credential triplets first so LOGIN_* and AUTH0_* never cross-pair
  const loginTriplet = {
    domain: normalizeDomain(process.env.LOGIN_DOMAIN || process.env.LOGIN_ISSUER_BASE_URL),
    clientId: cleanEnvValue(process.env.LOGIN_CLIENT_ID),
    clientSecret: cleanEnvValue(process.env.LOGIN_CLIENT_SECRET),
  };

  const auth0Triplet = {
    domain: normalizeDomain(process.env.AUTH0_DOMAIN || process.env.AUTH0_ISSUER_BASE_URL),
    clientId: cleanEnvValue(process.env.AUTH0_CLIENT_ID),
    clientSecret: cleanEnvValue(process.env.AUTH0_CLIENT_SECRET),
  };

  let domain = '';
  let clientId = '';
  let clientSecret = '';

  if (loginTriplet.domain && loginTriplet.clientId.length >= 24 && loginTriplet.clientSecret) {
    domain = loginTriplet.domain;
    clientId = loginTriplet.clientId;
    clientSecret = loginTriplet.clientSecret;
  } else if (auth0Triplet.domain && auth0Triplet.clientId.length >= 24 && auth0Triplet.clientSecret) {
    domain = auth0Triplet.domain;
    clientId = auth0Triplet.clientId;
    clientSecret = auth0Triplet.clientSecret;
  } else {
    const domainCandidates = [
      loginTriplet.domain,
      auth0Triplet.domain,
      normalizeDomain(process.env.VITE_LOGIN_DOMAIN),
      normalizeDomain(process.env.VITE_AUTH0_DOMAIN),
      normalizeDomain(process.env.NEXT_PUBLIC_LOGIN_DOMAIN),
      normalizeDomain(process.env.NEXT_PUBLIC_AUTH0_DOMAIN),
    ].filter(Boolean);

    const clientIdCandidates = [
      loginTriplet.clientId,
      auth0Triplet.clientId,
      cleanEnvValue(process.env.VITE_LOGIN_CLIENT_ID),
      cleanEnvValue(process.env.VITE_AUTH0_CLIENT_ID),
      cleanEnvValue(process.env.NEXT_PUBLIC_LOGIN_CLIENT_ID),
      cleanEnvValue(process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID),
    ].filter(Boolean);

    const clientSecretCandidates = [
      loginTriplet.clientSecret,
      auth0Triplet.clientSecret,
    ].filter(Boolean);

    domain = domainCandidates[0] || '';
    clientId = clientIdCandidates.find((id) => id.length >= 24) || clientIdCandidates[0] || '';
    clientSecret = clientSecretCandidates[0] || '';
  }

  const missing: string[] = [];
  if (!domain) missing.push('LOGIN_DOMAIN');
  if (!clientId) missing.push('LOGIN_CLIENT_ID');
  if (!clientSecret) missing.push('LOGIN_CLIENT_SECRET');
  return {
    domain,
    clientId,
    clientSecret,
    missing,
    configured: Boolean(domain && clientId && clientSecret),
  };
}

function getPaystackConfig() {
  const secretKey = cleanEnvValue(process.env.PAYSTACK_SECRET_KEY);
  const publicKey = cleanEnvValue(
    process.env.PAYSTACK_PUBLIC_KEY ||
      process.env.VITE_PAYSTACK_PUBLIC_KEY ||
      process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY
  );
  return {
    secretKey,
    publicKey,
    configured: Boolean(secretKey),
  };
}

function normalizeHostDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
}

function getAppDomain(req?: express.Request): string {
  const configured = normalizeHostDomain(process.env.APP_DOMAIN || '');
  if (configured) return configured;
  if (req) {
    const reqHost = ((req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0] || req.headers.host || '')
      .split(':')[0]
      .trim()
      .toLowerCase();
    if (reqHost) return reqHost;
  }
  return DEFAULT_KEYS.DOMAIN;
}

export { ADMIN_EMAIL };

function resolveBaseOrigin(req: express.Request, candidateOrigin?: unknown): string {
  const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const reqHost = forwardedHost || req.headers.host || '';
  const reqHostNoPort = reqHost.split(':')[0].toLowerCase();
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = protoHeader || (reqHostNoPort === 'localhost' || reqHostNoPort === '127.0.0.1' ? 'http' : 'https');

  const originCandidate =
    (typeof candidateOrigin === 'string' && candidateOrigin.startsWith('http') && candidateOrigin) ||
    (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('http') && req.headers.origin) ||
    '';

  // Work seamlessly on ANY deployed URL (Vercel, custom domain, clone, or localhost)
  if (originCandidate) {
    try {
      const parsed = new URL(originCandidate);
      const host = parsed.hostname.toLowerCase();
      const isHttps = parsed.protocol === 'https:';
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      const matchesRequestHost = Boolean(reqHostNoPort && host === reqHostNoPort);

      if (isHttps || isLocal || matchesRequestHost) {
        return parsed.origin;
      }
    } catch {
      // fall through to request host
    }
  }

  if (reqHost) {
    return `${proto}://${reqHost}`;
  }

  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl) {
    return configuredAppUrl;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  return DEFAULT_KEYS.APP_URL;
}

function issueUserSessionToken(user: UserRecord): string {
  return createSessionToken({
    sub: user.sub,
    email: user.email,
    name: user.name,
    picture: user.picture,
    isGuest: Boolean(user.isGuest),
    freeChecksRemaining: user.freeChecksRemaining,
    paidChecksRemaining: user.paidChecksRemaining,
    totalChecksUsed: user.totalChecksUsed,
    creditedRefs: user.creditedRefs,
    updatedAt: user.updatedAt,
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeJwtPayload(jwt: string): Record<string, any> | null {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return null;
    const padded = parts[1] + '='.repeat((4 - (parts[1].length % 4)) % 4);
    const json = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// Memory token cache for KRA OAuth
const tokenCache: Record<string, { token: string; expiresAt: number }> = {};

async function fetchTokenForPair(
  baseUrl: string,
  key: string,
  secret: string,
  forceRefresh = false
): Promise<{ token: string | null; error?: string; status?: number }> {
  const cacheKey = `${baseUrl}:${key}:${secret}`;
  const now = Date.now();

  if (forceRefresh) {
    delete tokenCache[cacheKey];
  }

  if (tokenCache[cacheKey] && tokenCache[cacheKey].expiresAt > now + 60000) {
    return { token: tokenCache[cacheKey].token };
  }

  try {
    const cleanOrigin = normalizeKraOrigin(baseUrl, 'https://api.kra.go.ke');
    const authHeader = `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
    const tokenUrl = `${cleanOrigin}/v1/token/generate?grant_type=client_credentials`;

    const response = await fetch(tokenUrl, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
        'User-Agent': 'KRA-PIN-Checker/1.4',
      },
      signal: AbortSignal.timeout(5500),
    });

    const rawText = await response.text();
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { raw: rawText.slice(0, 200) };
    }

    if (!response.ok) {
      const detail =
        data.error_description ||
        data.errorMessage ||
        data.ErrorMessage ||
        data.error ||
        data.message ||
        data.raw ||
        `HTTP ${response.status}`;
      console.warn(`[KRA Token] Failed (${response.status}): ${detail}`);
      return {
        token: null,
        status: response.status,
        error: `KRA OAuth rejected credentials (HTTP ${response.status}): ${detail}`,
      };
    }

    if (data && data.access_token) {
      const expiresIn = parseInt(data.expires_in, 10) || 3599;
      tokenCache[cacheKey] = {
        token: data.access_token,
        expiresAt: now + expiresIn * 1000,
      };
      return { token: data.access_token };
    }

    return {
      token: null,
      error: 'KRA OAuth response did not include an access_token.',
    };
  } catch (err: any) {
    console.warn('[KRA Token Error]', err.message);
    return {
      token: null,
      error: `Unable to reach KRA OAuth server: ${err.message || 'Network timeout'}`,
    };
  }
}

async function getKraAccessToken(
  kind: 'id' | 'pin',
  forceRefresh = false,
  useDefaultFallbackOnly = false,
  req?: express.Request
): Promise<{
  token: string | null;
  error?: string;
  code?: string;
  status?: number;
  usedDefaultFallback?: boolean;
  baseUrl?: string;
}> {
  const creds = getKraCredentials(kind, req);
  const allowOwnerFallback = isOwnerDeploymentHost(req);
  const baseUrl = getKraApiBaseUrl();

  const fallbackKey = kind === 'pin' ? DEFAULT_KEYS.PIN_KEY : DEFAULT_KEYS.ID_KEY;
  const fallbackSecret = kind === 'pin' ? DEFAULT_KEYS.PIN_SECRET : DEFAULT_KEYS.ID_SECRET;

  if (useDefaultFallbackOnly) {
    if (!allowOwnerFallback) {
      return {
        token: null,
        code: 'KRA_KEYS_REQUIRED',
        error:
          'KRA GavaConnect consumer keys are not configured for this deployment. Add KRA_ID_CONSUMER_KEY/SECRET and KRA_PIN_CONSUMER_KEY/SECRET in your server Environment Variables and redeploy.',
      };
    }
    const fallback = await fetchTokenForPair(baseUrl, fallbackKey, fallbackSecret, forceRefresh);
    return { ...fallback, usedDefaultFallback: true };
  }

  if (!creds.key || !creds.secret) {
    const envPrefix = kind === 'pin' ? 'KRA_PIN_CONSUMER_KEY / KRA_PIN_CONSUMER_SECRET' : 'KRA_ID_CONSUMER_KEY / KRA_ID_CONSUMER_SECRET';
    return {
      token: null,
      code: 'KRA_KEYS_REQUIRED',
      error: `KRA GavaConnect keys (${envPrefix}) are required for this installation. Add your own keys in Server Environment Variables and redeploy.`,
    };
  }

  const primary = await fetchTokenForPair(baseUrl, creds.key, creds.secret, forceRefresh);
  if (primary.token || !creds.isCustomEnv) {
    return { ...primary, usedDefaultFallback: !creds.isCustomEnv };
  }

  // Fallback to saved gateway credentials ONLY on the owner deployment host
  if (allowOwnerFallback && (fallbackKey !== creds.key || fallbackSecret !== creds.secret)) {
    const fallback = await fetchTokenForPair(baseUrl, fallbackKey, fallbackSecret, forceRefresh);
    if (fallback.token) return { ...fallback, usedDefaultFallback: true };
  }

  return primary;
}

function parseSimpleCookie(req: express.Request, name: string): string {
  const raw = req.headers.cookie;
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('=') || '');
    }
  }
  return '';
}

function extractClientIp(req: express.Request): string {
  const fwd = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  const realIp = (req.headers['x-real-ip'] as string | undefined)?.trim();
  return fwd || realIp || req.ip || req.socket?.remoteAddress || '';
}

function simplifyUserAgent(uaRaw: string): { summary: string; deviceType: 'mobile' | 'desktop' } {
  const ua = uaRaw || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Browser';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
    ? 'Chrome'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : /Safari\//i.test(ua)
    ? 'Safari'
    : 'Web';
  return {
    summary: `${os} · ${browser}`,
    deviceType: isMobile ? 'mobile' : 'desktop',
  };
}

function resolveVisitorId(req: express.Request): string {
  const headerVid = cleanEnvValue(req.headers['x-visitor-id'] as string | undefined);
  if (headerVid && headerVid.length >= 6) return headerVid.slice(0, 80);

  const bodyVid = typeof req.body?.visitorId === 'string' ? cleanEnvValue(req.body.visitorId) : '';
  if (bodyVid && bodyVid.length >= 6) return bodyVid.slice(0, 80);

  const cookieVid = cleanEnvValue(parseSimpleCookie(req, 'kra_vid'));
  if (cookieVid && cookieVid.length >= 6) return cookieVid.slice(0, 80);

  const ip = extractClientIp(req) || 'unknown';
  const ua = (req.headers['user-agent'] as string | undefined) || '';
  const digest = crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 12);
  return `fp:${digest}`;
}

function trackCustomerFromRequest(
  req: express.Request,
  opts: {
    user?: Pick<UserRecord, 'sub' | 'email' | 'name' | 'isGuest'> | null;
    action: SystemEventRecord['action'];
    input?: string;
    status?: string;
    detail?: string;
    path?: string;
    referrer?: string;
    standalone?: boolean;
    incrementVisit?: boolean;
    incrementAttempt?: boolean;
    incrementCompleted?: boolean;
  }
) {
  const visitorId = resolveVisitorId(req);
  const ip = extractClientIp(req);
  const uaRaw = (req.headers['user-agent'] as string | undefined) || '';
  const ua = simplifyUserAgent(uaRaw);
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host || '';

  return recordCustomerActivity({
    visitorId,
    user: opts.user,
    ip,
    userAgent: ua.summary,
    deviceType: opts.standalone ? 'pwa' : ua.deviceType,
    domain: host,
    referrer: opts.referrer || (req.headers.referer as string | undefined),
    path: opts.path || req.path,
    action: opts.action,
    input: opts.input,
    status: opts.status,
    detail: opts.detail,
    incrementVisit: opts.incrementVisit,
    incrementAttempt: opts.incrementAttempt,
    incrementCompleted: opts.incrementCompleted,
  });
}

const requestApiKeyMap = new WeakMap<express.Request, { id: string; label: string; email: string; isEnvKey: boolean }>();

function extractRawBearerOrApiKey(req: express.Request): string {
  const headerKey = (req.headers['x-api-key'] as string | undefined)?.trim();
  if (headerKey) return headerKey;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token && !token.includes('.')) return token;
  }
  return '';
}

function buildBlockedMessage(user: UserRecord): string {
  const rawReason = (user.blockedReason || '').trim();
  const safeReason = rawReason
    ? /\bip\b/i.test(rawReason)
      ? 'Account policy violation'
      : rawReason
    : '';
  const reason = safeReason ? ` Reason: ${safeReason}.` : '';
  return `Your account (${user.email}) has been suspended by the administrator.${reason} Contact support if you believe this is an error.`;
}

function sendBlockedUserResponse(
  req: express.Request,
  res: express.Response,
  user: UserRecord,
  clearCookie = true
): void {
  if (clearCookie) {
    clearSessionCookie(res, req);
  }
  res.status(403).json({
    error: 'USER_BLOCKED',
    blocked: true,
    message: buildBlockedMessage(user),
  });
}

function requireAuthenticatedUser(
  req: express.Request,
  res: express.Response,
  attemptedInput?: string
): UserRecord | null {
  // 1. Check owner-configured env developer keys
  const envDevApiKey = extractDeveloperApiKeyFromRequest(req);
  if (envDevApiKey) {
    const now = new Date().toISOString();
    requestApiKeyMap.set(req, {
      id: 'env-key',
      label: 'System API Key',
      email: ADMIN_EMAIL,
      isEnvKey: true,
    });
    return hydrateUserFromSession({
      sub: 'api:developer',
      email: ADMIN_EMAIL,
      name: 'External API Key',
      isGuest: false,
      freeChecksRemaining: 999999,
      paidChecksRemaining: 0,
      totalChecksUsed: 0,
      updatedAt: now,
      iat: Date.now(),
      exp: Date.now() + 86400000,
    });
  }

  // 2. Check Paystack-purchased annual Developer API Keys (KSh 1,000 / year)
  const rawKey = extractRawBearerOrApiKey(req);
  if (rawKey) {
    const matched = findDeveloperApiKeyBySecret(rawKey);
    if (matched) {
      if (matched.revoked) {
        res.status(401).json({
          error: 'API_KEY_REVOKED',
          message: 'This KRA Developer API Key has been revoked. Generate a new key in the API Keys portal.',
        });
        return null;
      }
      if (matched.expired) {
        res.status(402).json({
          error: 'API_KEY_EXPIRED',
          message: `This annual Developer API Key expired on ${new Date(matched.record.expiresAt).toLocaleDateString()}. Renew for KSh ${API_KEY_ANNUAL_PRICE_KES}/year via Paystack.`,
        });
        return null;
      }

      const keyOwner =
        findCanonicalLoginUser(matched.record.userSub, matched.record.email) ||
        (matched.record.userSub ? getUserBySub(matched.record.userSub) : null);
      if (keyOwner?.blocked) {
        sendBlockedUserResponse(req, res, keyOwner, false);
        return null;
      }

      recordDeveloperApiKeyUsage(matched.record.id);
      requestApiKeyMap.set(req, {
        id: matched.record.id,
        label: matched.record.label,
        email: matched.record.email,
        isEnvKey: false,
      });

      const now = new Date().toISOString();
      return hydrateUserFromSession({
        sub: matched.record.userSub || `apikey:${matched.record.email}`,
        email: matched.record.email,
        name: `API Key (${matched.record.label})`,
        isGuest: false,
        freeChecksRemaining: 999999,
        paidChecksRemaining: 0,
        totalChecksUsed: 0,
        updatedAt: now,
        iat: Date.now(),
        exp: Date.now() + 86400000,
      });
    }

    if (rawKey.startsWith('kra_live_')) {
      res.status(401).json({
        error: 'INVALID_API_KEY',
        message: 'Invalid Developer API Key. Verify your X-API-Key header or purchase an annual key for KSh 1,000/yr.',
      });
      return null;
    }
  }

  const session = extractSessionFromRequest(req);
  if (!session) {
    trackCustomerFromRequest(req, {
      action: 'auth_prompt',
      input: attemptedInput,
      status: 'AUTH_REQUIRED',
      detail: `Prompted to sign in / pay before ${req.path}`,
      incrementAttempt: Boolean(attemptedInput),
    });
    res.status(401).json({
      error: 'AUTH_REQUIRED',
      message: `Please login and buy from KSh ${FIRST_PURCHASE_FREE_BONUS_MIN_KES} to unlock ${FREE_CHECKS_ALLOWANCE} free checks, or pay directly via M-Pesa from KSh ${MIN_PAYSTACK_AMOUNT_KES} (${MIN_PAYSTACK_CHECKS} checks).`,
    });
    return null;
  }

  const hydrated = hydrateUserFromSession(session);
  if (hydrated.blocked) {
    trackCustomerFromRequest(req, {
      user: hydrated,
      action: 'auth_prompt',
      input: attemptedInput,
      status: 'USER_BLOCKED',
      detail: `Blocked account attempted ${req.path}`,
      incrementAttempt: Boolean(attemptedInput),
    });
    sendBlockedUserResponse(req, res, hydrated, true);
    return null;
  }

  return hydrated;
}

function requireCheckCredits(
  user: UserRecord,
  res: express.Response,
  req?: express.Request,
  attemptedInput?: string
): UserRecord | null {
  if (user.blocked) {
    if (req) {
      sendBlockedUserResponse(req, res, user, true);
    } else {
      res.status(403).json({
        error: 'USER_BLOCKED',
        blocked: true,
        message: buildBlockedMessage(user),
      });
    }
    return null;
  }
  if (req && requestApiKeyMap.has(req)) {
    return user;
  }
  if (!user.isGuest && isAdminEmail(user.email)) {
    return user;
  }

  const summary = getUserCreditsSummary(user);
  if (summary.totalRemaining < 1) {
    if (req) {
      trackCustomerFromRequest(req, {
        user,
        action: 'payment_prompt',
        input: attemptedInput,
        status: 'PAYMENT_REQUIRED',
        detail: user.freeChecksRevoked
          ? 'Free checks removed (duplicate account flag) — Paystack top-up prompted'
          : 'Check balance exhausted — Paystack top-up prompted',
        incrementAttempt: Boolean(attemptedInput),
      });
    }
    res.status(402).json({
      error: 'PAYMENT_REQUIRED',
      message: user.isGuest
        ? `Your paid check pass is used up. Top up from KSh ${MIN_PAYSTACK_AMOUNT_KES} (${MIN_PAYSTACK_CHECKS} checks) — purchases from KSh ${FIRST_PURCHASE_FREE_BONUS_MIN_KES} unlock +${FREE_CHECKS_ALLOWANCE} free checks when you sign in.`
        : user.freeChecksRevoked
        ? `Your complimentary free checks were removed because a duplicate account was flagged. Purchase checks from KSh ${MIN_PAYSTACK_AMOUNT_KES} (${MIN_PAYSTACK_CHECKS} checks at KSh ${PRICE_PER_CHECK_KES}/check) via Paystack.`
        : summary.firstPurchaseFreeBonusPending
        ? `New accounts unlock ${FREE_CHECKS_ALLOWANCE} free checks on your first purchase from KSh ${FIRST_PURCHASE_FREE_BONUS_MIN_KES} (6 paid + 10 free = 16 checks), or start from KSh ${MIN_PAYSTACK_AMOUNT_KES} (${MIN_PAYSTACK_CHECKS} checks).`
        : `Your check balance is used up. Purchase checks from KSh ${MIN_PAYSTACK_AMOUNT_KES} (${MIN_PAYSTACK_CHECKS} checks at KSh ${PRICE_PER_CHECK_KES}/check) via Paystack.`,
      credits: summary,
    });
    return null;
  }
  return user;
}

// Health check endpoint
app.get('/api/health', (_req, res) => {
  const dbBackend = getDatabaseBackendInfo();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'KRA PIN Checker Gateway',
    domain: getAppDomain(_req),
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
    persistence: dbBackend.kind,
    permanentStorage: dbBackend.permanent,
    version: '1.4.0',
  });
});

// Public configuration status (never exposes secrets; setup diagnostics gated to admin)
app.get('/api/auth/config', async (req, res) => {
  await ensureStoreHydrated();
  const loginCfg = getLoginConfig();
  const paystack = getPaystackConfig();
  const kraId = getKraCredentials('id', req);
  const kraPin = getKraCredentials('pin', req);
  const baseOrigin = resolveBaseOrigin(req, req.query.origin);
  const session = extractSessionFromRequest(req);
  const isAdmin = isAdminEmail(session?.email);
  const dbBackend = getDatabaseBackendInfo();

  const adsenseClientId =
    cleanEnvValue(process.env.ADSENSE_CLIENT_ID || process.env.VITE_ADSENSE_CLIENT_ID) ||
    'ca-pub-4696915371021515';

  res.json({
    loginConfigured: loginCfg.configured,
    loginDomain: isAdmin ? loginCfg.domain || null : null,
    paystackConfigured: paystack.configured,
    paystackPublicKey: paystack.publicKey || null,
    adsenseClientId,
    callbackUrl: `${baseOrigin}/auth/callback`,
    paymentCallbackUrl: `${baseOrigin}/payment/callback`,
    githubRepoUrl: (process.env.GITHUB_TEMPLATE_REPO || '').trim() || null,
    features: getFeatureFlags(),
    setupStatus: isAdmin
      ? {
          loginDomain: Boolean(loginCfg.domain),
          loginClientId: Boolean(loginCfg.clientId),
          loginClientSecret: Boolean(loginCfg.clientSecret),
          paystackSecretKey: Boolean(paystack.secretKey),
          paystackPublicKey: Boolean(paystack.publicKey),
          kraKeysSaved: Boolean(kraId.key && kraId.secret && kraPin.key && kraPin.secret),
          vatKeysSaved: Boolean(
            (cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY) &&
              cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_VAT_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_VAT_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_SECRET)) ||
              (kraPin.key && kraPin.secret)
          ),
          importCertKeysSaved: Boolean(
            (cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_KEY) &&
              cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_SECRET)) ||
              (kraPin.key && kraPin.secret)
          ),
          taxStationKeysSaved: Boolean(
            (cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_KEY) &&
              cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_STATION_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_STATION_CONSUMER_SECRET)) ||
              (cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_KEY) &&
                cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_SECRET)) ||
              (kraPin.key && kraPin.secret)
          ),
          developerApiKeys: getConfiguredDeveloperKeys().length > 0 || getAllDeveloperApiKeys().length > 0,
          cloudPersistence: isCloudPersistenceConfigured(),
          databaseBackend: dbBackend,
          databaseSyncStatus: getDatabaseSyncStatus(),
        }
      : undefined,
    pricing: {
      freeAllowance: FREE_CHECKS_ALLOWANCE,
      firstPurchaseBonusMinKes: FIRST_PURCHASE_FREE_BONUS_MIN_KES,
      pricePerCheckKes: PRICE_PER_CHECK_KES,
      minChecks: MIN_PAYSTACK_CHECKS,
      minAmountKes: MIN_PAYSTACK_AMOUNT_KES,
      siteLicensePriceKes: SITE_LICENSE_PRICE_KES,
      apiKeyAnnualPriceKes: API_KEY_ANNUAL_PRICE_KES,
      currency: 'KES',
      singlePacks: SINGLE_CHECK_PACKS,
      bulkTiers: BULK_PRICING_TIERS,
    },
  });
});

// Construct OAuth Authorization URL for Login
app.get('/api/auth/url', (req, res) => {
  const loginCfg = getLoginConfig();
  const baseOrigin = resolveBaseOrigin(req, req.query.origin);
  const redirectUri = `${baseOrigin}/auth/callback`;

  if (!loginCfg.configured) {
    return res.status(503).json({
      error: 'LOGIN_NOT_CONFIGURED',
      message: `Login service environment variables are not configured on this server yet (missing: ${loginCfg.missing.join(', ')}).`,
      missing: loginCfg.missing,
      redirectUri,
    });
  }

  const session = extractSessionFromRequest(req);
  const guestSub = session?.sub?.startsWith('guest:') ? session.sub : undefined;
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const state = createOAuthStateToken(redirectUri, codeVerifier, guestSub);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: loginCfg.clientId,
    redirect_uri: redirectUri,
    scope: 'openid profile email',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  if (req.query.prompt === 'login') {
    params.set('prompt', 'login');
  }

  const url = `https://${loginCfg.domain}/authorize?${params.toString()}`;
  return res.json({ url, redirectUri });
});

function renderBridgeCallbackHtml(options: {
  title: string;
  subtitle: string;
  isError?: boolean;
  payload: Record<string, any>;
  fallbackRedirectUrl: string;
}) {
  const safePayloadJson = JSON.stringify(options.payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  const safeRedirectJson = JSON.stringify(options.fallbackRedirectUrl).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(options.title)} — KRA PIN Checker</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
      .card { max-width: 380px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,0.4); }
      .badge { width: 48px; height: 48px; border-radius: 12px; background: ${options.isError ? '#7f1d1d' : '#065f46'}; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; margin-bottom: 12px; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 13px; color: #cbd5e1; margin: 0 0 16px; line-height: 1.5; }
      a.btn { display: inline-block; padding: 11px 18px; border-radius: 10px; background: #F6821F; color: #fff; text-decoration: none; font-weight: 700; font-size: 13px; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">${options.isError ? '!' : '✓'}</div>
      <h1>${escapeHtml(options.title)}</h1>
      <p>${escapeHtml(options.subtitle)}</p>
      <a class="btn" href="${escapeHtml(options.fallbackRedirectUrl)}">Return to KRA PIN Checker</a>
    </div>
    <script>
      (function() {
        var data = ${safePayloadJson};
        var redirectUrl = ${safeRedirectJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(data, '*');
            setTimeout(function() { window.close(); }, 180);
            return;
          }
        } catch (e) {}
        window.location.replace(redirectUrl);
      })();
    </script>
  </body>
</html>`;
}

async function exchangeAuthCodeForTokens(opts: {
  domain: string;
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  codeVerifier?: string;
}): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  const tokenUrl = `https://${opts.domain}/oauth/token`;
  const baseHeaders = {
    Accept: 'application/json',
    'User-Agent': 'KRA-PIN-Checker/1.4',
  };

  const makeForm = (optsForm: { includeClientId: boolean; includeSecret: boolean }) => {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: opts.code,
      redirect_uri: opts.redirectUri,
    });
    if (optsForm.includeClientId) {
      form.set('client_id', opts.clientId);
    }
    if (optsForm.includeSecret && opts.clientSecret) {
      form.set('client_secret', opts.clientSecret);
    }
    if (opts.codeVerifier) {
      form.set('code_verifier', opts.codeVerifier);
    }
    return form.toString();
  };

  type Attempt = {
    label: string;
    headers: Record<string, string>;
    body: string;
  };

  const attempts: Attempt[] = [
    {
      label: 'client_secret_post',
      headers: { ...baseHeaders, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: makeForm({ includeClientId: true, includeSecret: true }),
    },
    {
      label: 'client_secret_basic',
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${opts.clientId}:${opts.clientSecret}`).toString('base64')}`,
      },
      body: makeForm({ includeClientId: false, includeSecret: false }),
    },
  ];

  if (opts.codeVerifier) {
    attempts.push({
      label: 'pkce_public',
      headers: { ...baseHeaders, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: makeForm({ includeClientId: true, includeSecret: false }),
    });
  }

  attempts.push({
    label: 'json_post',
    headers: { ...baseHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      code: opts.code,
      redirect_uri: opts.redirectUri,
      ...(opts.codeVerifier ? { code_verifier: opts.codeVerifier } : {}),
    }),
  });

  let primaryJsonError: string | null = null;
  let lastError = 'Failed to exchange authorization code.';

  for (const attempt of attempts) {
    try {
      const tokenRes = await fetch(tokenUrl, {
        method: 'POST',
        headers: attempt.headers,
        body: attempt.body,
        signal: AbortSignal.timeout(15000),
      });

      const rawText = await tokenRes.text().catch(() => '');
      let tokenData: any = {};
      if (rawText) {
        try {
          tokenData = JSON.parse(rawText);
        } catch {
          tokenData = {};
        }
      }

      if (tokenRes.ok && (tokenData.access_token || tokenData.id_token)) {
        return { ok: true, data: tokenData };
      }

      const rawSnippet = rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 140) : '';
      const jsonErr = tokenData.error_description || tokenData.error || '';
      const detail =
        jsonErr ||
        rawSnippet ||
        `Auth0 token endpoint returned HTTP ${tokenRes.status}`;

      if (jsonErr && !primaryJsonError) {
        primaryJsonError = `${jsonErr} (HTTP ${tokenRes.status})`;
      }
      lastError = detail;
      console.warn(`[OAuth Token Attempt: ${attempt.label}] HTTP ${tokenRes.status}: ${detail}`);

      // Do not consume/burn retry attempts if Auth0 explicitly rejected the authorization code itself
      if (tokenData.error === 'invalid_grant') {
        break;
      }
    } catch (err: any) {
      lastError = err?.message || 'Network error contacting Auth0 token endpoint.';
      console.warn(`[OAuth Token Attempt: ${attempt.label}] Error:`, lastError);
    }
  }

  return { ok: false, error: primaryJsonError || lastError };
}

// OAuth Callback (Supports BOTH Popup/WebView postMessage AND top-level redirect)
const handleAuthCallback: express.RequestHandler = async (req, res) => {
  const { code, state, error, error_description } = req.query as Record<string, string | undefined>;

  const respondAuthError = (message: string) => {
    const html = renderBridgeCallbackHtml({
      title: 'Login Could Not Complete',
      subtitle: message,
      isError: true,
      payload: { type: 'KRA_AUTH_ERROR', error: message },
      fallbackRedirectUrl: `/?auth_error=${encodeURIComponent(message)}`,
    });
    return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
  };

  if (error) {
    return respondAuthError(error_description || error || 'Login was cancelled.');
  }

  if (!code || !state) {
    return respondAuthError('Missing authorization code or state parameter.');
  }

  const verifiedState = verifyOAuthStateToken(state);
  if (!verifiedState) {
    return respondAuthError('Invalid or expired login state. Please try logging in again.');
  }

  const loginCfg = getLoginConfig();
  if (!loginCfg.configured) {
    return respondAuthError('Login service is not configured on the server.');
  }

  try {
    const exchange = await exchangeAuthCodeForTokens({
      domain: loginCfg.domain,
      clientId: loginCfg.clientId,
      clientSecret: loginCfg.clientSecret,
      code,
      redirectUri: verifiedState.redirectUri,
      codeVerifier: verifiedState.codeVerifier,
    });

    if (exchange.ok === false) {
      return respondAuthError(exchange.error);
    }

    const tokenData = exchange.data;
    let profile: Record<string, any> | null = null;

    if (tokenData.access_token) {
      try {
        const userInfoRes = await fetch(`https://${loginCfg.domain}/userinfo`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          signal: AbortSignal.timeout(10000),
        });
        if (userInfoRes.ok) {
          profile = (await userInfoRes.json()) as Record<string, any>;
        }
      } catch {
        // Fallback to id_token payload
      }
    }

    if (!profile && tokenData.id_token) {
      profile = decodeJwtPayload(tokenData.id_token);
    }

    if (!profile || !profile.sub) {
      return respondAuthError('Could not retrieve user profile from login provider.');
    }

    await ensureStoreHydrated(true);

    const clientIp = extractClientIp(req);
    const sanitizedSub = String(profile.sub || 'user')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 48);
    const email = profile.email || `${sanitizedSub}@krachecker.mwashcyber.co.ke`;
    const displayName = formatActorDisplayName(
      profile.name || profile.nickname,
      'KRA Checker User',
      email
    );
    const user = upsertLoginUser({
      sub: profile.sub,
      email,
      name: displayName,
      picture: profile.picture,
      ip: clientIp,
    });

    if (user.blocked) {
      clearSessionCookie(res, req);
      trackCustomerFromRequest(req, {
        user,
        action: 'login',
        status: 'BLOCKED',
        detail: `Blocked account denied login: ${user.email}`,
      });
      await flushPersistence();
      return respondAuthError(buildBlockedMessage(user));
    }

    const sessionBeforeLogin = extractSessionFromRequest(req);
    const guestSubToMerge =
      verifiedState.guestSub ||
      (sessionBeforeLogin?.sub?.startsWith('guest:') ? sessionBeforeLogin.sub : undefined);
    let mergedGuestChecks = 0;
    let bonusFreeChecksAwarded = 0;
    if (guestSubToMerge) {
      if (sessionBeforeLogin && sessionBeforeLogin.sub === guestSubToMerge) {
        hydrateUserFromSession(sessionBeforeLogin);
      }
      const mergedResult = mergeGuestUserIntoAccount(guestSubToMerge, user);
      mergedGuestChecks = mergedResult.mergedPaidChecks;
      bonusFreeChecksAwarded = mergedResult.bonusFreeChecksAwarded || 0;
    }

    const sessionToken = issueUserSessionToken(user);
    setSessionCookie(res, sessionToken, req);
    trackCustomerFromRequest(req, {
      user,
      action: 'login',
      status: 'SUCCESS',
      detail:
        mergedGuestChecks > 0
          ? `Signed in (${displayName}) and combined +${mergedGuestChecks} Guest Pass check(s)${bonusFreeChecksAwarded > 0 ? ` + ${bonusFreeChecksAwarded} free bonus` : ''}`
          : `Signed in (${displayName})`,
    });
    recordAdminNotification({
      type: 'login',
      title: mergedGuestChecks > 0 ? 'Guest Pass Combined & Signed In' : 'User Signed In',
      message:
        mergedGuestChecks > 0
          ? `${displayName} logged in & combined +${mergedGuestChecks} guest check(s)${bonusFreeChecksAwarded > 0 ? ` + ${bonusFreeChecksAwarded} free bonus` : ''}`
          : `${displayName} logged in`,
      actorName: displayName,
      actorEmail: user.email,
      actorSub: user.sub,
      status: 'SUCCESS',
    });
    await flushPersistence();

    const safeUser = {
      sub: user.sub,
      email: user.email,
      name: user.name,
      picture: user.picture,
      isGuest: Boolean(user.isGuest),
      isAdmin: isAdminEmail(user.email),
    };

    const redirectQuery = new URLSearchParams({ auth_status: 'success' });
    if (mergedGuestChecks > 0) {
      redirectQuery.set('merged_checks', String(mergedGuestChecks));
    }
    if (bonusFreeChecksAwarded > 0) {
      redirectQuery.set('bonus_free', String(bonusFreeChecksAwarded));
    }

    const html = renderBridgeCallbackHtml({
      title: 'Login Successful',
      subtitle:
        mergedGuestChecks > 0
          ? `Verified! Combined +${mergedGuestChecks} paid check(s)${bonusFreeChecksAwarded > 0 ? ` + ${bonusFreeChecksAwarded} free bonus` : ''} with your account.`
          : 'Your account has been verified. Returning you to KRA PIN Checker...',
      payload: {
        type: 'KRA_AUTH_SUCCESS',
        token: sessionToken,
        user: safeUser,
        credits: getUserCreditsSummary(user),
        mergedGuestChecks,
        bonusFreeChecksAwarded,
      },
      fallbackRedirectUrl: `/?${redirectQuery.toString()}#auth_token=${encodeURIComponent(sessionToken)}`,
    });

    return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
  } catch (err: any) {
    console.error('[Login Callback Error]', err);
    return respondAuthError(err.message || 'Unexpected error during login.');
  }
};

app.get(['/auth/callback', '/auth/callback/'], handleAuthCallback);

app.post('/api/auth/merge-guest', async (req, res) => {
  await ensureStoreHydrated(true);
  const session = extractSessionFromRequest(req);
  if (!session || session.isGuest || session.sub.startsWith('guest:')) {
    return res.status(401).json({
      error: 'AUTH_REQUIRED',
      message: 'Please log in with your customer account first.',
    });
  }

  const user = hydrateUserFromSession(session);
  if (user.blocked) {
    sendBlockedUserResponse(req, res, user, true);
    return;
  }

  const rawGuestToken = typeof req.body?.guestToken === 'string' ? req.body.guestToken.trim() : '';
  const guestSession = rawGuestToken ? verifySessionToken(rawGuestToken) : null;
  if (!guestSession || !guestSession.sub.startsWith('guest:')) {
    return res.json({
      ok: true,
      merged: false,
      mergedPaidChecks: 0,
      user: {
        sub: user.sub,
        email: user.email,
        name: user.name,
        picture: user.picture,
        isGuest: Boolean(user.isGuest),
        isAdmin: isAdminEmail(user.email),
      },
      credits: getUserCreditsSummary(user),
      transactions: getUserTransactions(user.sub),
    });
  }

  hydrateUserFromSession(guestSession);
  const mergedResult = mergeGuestUserIntoAccount(guestSession.sub, user);
  const refreshedToken = issueUserSessionToken(user);
  setSessionCookie(res, refreshedToken, req);

  if (mergedResult.merged) {
    const actorDisplay = formatActorDisplayName(user.name, 'Customer', user.email);
    trackCustomerFromRequest(req, {
      user,
      action: 'login',
      status: 'GUEST_MERGED',
      detail: `Combined +${mergedResult.mergedPaidChecks} guest check(s) into ${actorDisplay}`,
    });
    recordAdminNotification({
      type: 'login',
      title: 'Guest Pass Upgraded to Customer',
      message: `${actorDisplay} combined +${mergedResult.mergedPaidChecks} guest check(s) with customer account`,
      actorName: actorDisplay,
      actorEmail: user.email,
      actorSub: user.sub,
      status: 'SUCCESS',
    });
  }

  await flushPersistence();
  return res.json({
    ok: true,
    merged: mergedResult.merged,
    mergedPaidChecks: mergedResult.mergedPaidChecks,
    bonusFreeChecksAwarded: mergedResult.bonusFreeChecksAwarded || 0,
    _sessionToken: refreshedToken,
    user: {
      sub: user.sub,
      email: user.email,
      name: user.name,
      picture: user.picture,
      isGuest: Boolean(user.isGuest),
      isAdmin: isAdminEmail(user.email),
    },
    credits: getUserCreditsSummary(user),
    transactions: getUserTransactions(user.sub),
  });
});

app.get('/sitemap.xml', async (_req, res) => {
  await ensureStoreHydrated();
  const flags = getFeatureFlags();
  const baseUrl = `https://${DEFAULT_KEYS.DOMAIN}`;
  const today = new Date().toISOString().slice(0, 10);
  const urls: Array<{ loc: string; changefreq: string; priority: string }> = [
    { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${baseUrl}/verify-pin`, changefreq: 'daily', priority: '1.0' },
    { loc: `${baseUrl}/tax-obligations`, changefreq: 'weekly', priority: '0.9' },
    ...(flags.vatExemptionLive
      ? [{ loc: `${baseUrl}/vat-exemption`, changefreq: 'weekly', priority: '0.8' }]
      : []),
    ...(flags.importCertificateLive
      ? [{ loc: `${baseUrl}/import-certificate`, changefreq: 'weekly', priority: '0.8' }]
      : []),
    ...(flags.taxStationLive
      ? [{ loc: `${baseUrl}/tax-station`, changefreq: 'weekly', priority: '0.8' }]
      : []),
    { loc: `${baseUrl}/bulk-checker`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/kra-services`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/sitemap`, changefreq: 'weekly', priority: '0.6' },
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    '</urlset>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(xml);
});

// Record every customer/visitor opening or interacting with the app (not only logged-in users)
app.post('/api/analytics/visit', async (req, res) => {
  await ensureStoreHydrated();
  const session = extractSessionFromRequest(req);
  const user = session ? hydrateUserFromSession(session) : null;
  const { visitorId: clientVid, path: visitPath, referrer, standalone, action, detail } = req.body || {};

  const vid =
    (typeof clientVid === 'string' && clientVid.trim().length >= 6 && clientVid.trim().slice(0, 80)) ||
    resolveVisitorId(req);

  res.cookie('kra_vid', vid, {
    httpOnly: false,
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    sameSite: 'lax',
    maxAge: 365 * 24 * 60 * 60 * 1000,
    path: '/',
  });

  const record = recordCustomerActivity({
    visitorId: vid,
    user,
    ip: extractClientIp(req),
    userAgent: simplifyUserAgent((req.headers['user-agent'] as string | undefined) || '').summary,
    deviceType: standalone
      ? 'pwa'
      : simplifyUserAgent((req.headers['user-agent'] as string | undefined) || '').deviceType,
    domain: (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host || '',
    referrer: typeof referrer === 'string' ? referrer.slice(0, 200) : (req.headers.referer as string | undefined),
    path: typeof visitPath === 'string' ? visitPath.slice(0, 100) : '/',
    action: action || 'visit',
    detail: typeof detail === 'string' ? detail.slice(0, 140) : 'Opened KRA PIN Checker',
    incrementVisit: action !== 'heartbeat',
  });

  await flushPersistence();
  return res.json({ ok: true, visitorId: record.visitorId });
});

// Current session (Logged-in user OR Paid Check Guest Pass)
app.get('/api/auth/me', async (req, res) => {
  await ensureStoreHydrated(true);
  const session = extractSessionFromRequest(req);
  if (!session) {
    trackCustomerFromRequest(req, {
      action: 'visit',
      detail: 'Visited app (not logged in)',
      incrementVisit: false,
    });
    await flushPersistence();
    return res.json({ authenticated: false, user: null, credits: null, transactions: [] });
  }

  const user = hydrateUserFromSession(session);
  if (user.blocked) {
    clearSessionCookie(res, req);
    await flushPersistence();
    return res.status(403).json({
      authenticated: false,
      blocked: true,
      error: 'USER_BLOCKED',
      message: buildBlockedMessage(user),
      user: null,
      credits: null,
      transactions: [],
    });
  }

  const refreshedToken = issueUserSessionToken(user);
  setSessionCookie(res, refreshedToken, req);
  trackCustomerFromRequest(req, {
    user,
    action: 'visit',
    detail: 'Session active',
    incrementVisit: false,
  });
  await flushPersistence();

  return res.json({
    authenticated: true,
    _sessionToken: refreshedToken,
    user: {
      sub: user.sub,
      email: user.email,
      name: user.name,
      picture: user.picture,
      isGuest: Boolean(user.isGuest),
      isAdmin: isAdminEmail(user.email),
    },
    credits: getUserCreditsSummary(user),
    transactions: getUserTransactions(user.sub),
  });
});

// Admin Overview (Strictly restricted to ADMIN_EMAIL: martin.mbuco@gmail.com)
app.get('/api/admin/overview', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  if (!isAdminEmail(user.email)) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is restricted.',
    });
  }

  const loginCfg = getLoginConfig();
  const paystack = getPaystackConfig();
  const kraId = getKraCredentials('id', req);
  const kraPin = getKraCredentials('pin', req);
  const dbBackend = getDatabaseBackendInfo();

  return res.json({
    adminEmail: ADMIN_EMAIL,
    domain: getAppDomain(),
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
    setupStatus: {
      loginDomain: Boolean(loginCfg.domain),
      loginClientId: Boolean(loginCfg.clientId),
      loginClientSecret: Boolean(loginCfg.clientSecret),
      paystackSecretKey: Boolean(paystack.secretKey),
      paystackPublicKey: Boolean(paystack.publicKey),
      kraKeysSaved: Boolean(kraId.key && kraId.secret && kraPin.key && kraPin.secret),
      vatKeysSaved: Boolean(
        (cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY) &&
          cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_VAT_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_VAT_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_SECRET)) ||
          (kraPin.key && kraPin.secret)
      ),
      importCertKeysSaved: Boolean(
        (cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_KEY) &&
          cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_SECRET)) ||
          (kraPin.key && kraPin.secret)
      ),
      taxStationKeysSaved: Boolean(
        (cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_KEY) &&
          cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_STATION_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_STATION_CONSUMER_SECRET)) ||
          (cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_KEY) &&
            cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_SECRET)) ||
          (kraPin.key && kraPin.secret)
      ),
      developerApiKeys: getConfiguredDeveloperKeys().length > 0 || getAllDeveloperApiKeys().length > 0,
      cloudPersistence: isCloudPersistenceConfigured(),
      databaseBackend: dbBackend,
      databaseSyncStatus: getDatabaseSyncStatus(),
    },
    overview: getAdminOverviewData(),
  });
});

// Live Database Save & Read-Back Diagnostic Test (Admin Only)
app.post('/api/admin/db-test', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  if (!isAdminEmail(user.email)) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is restricted.',
    });
  }

  const result = await testDatabasePersistenceRoundtrip();
  return res.json({
    ...result,
    syncStatus: getDatabaseSyncStatus(),
  });
});

// Toggle VAT Exemption Checker pre-live / public status (Admin Only)
app.post('/api/admin/vat-exemption/status', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  if (!isAdminEmail(user.email)) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is restricted.',
    });
  }

  const nextLive = Boolean(req.body?.live);
  const updated = setVatExemptionLive(nextLive, user.email);
  trackCustomerFromRequest(req, {
    user,
    action: 'vat_exemption',
    status: nextLive ? 'LIVE_ENABLED' : 'ADMIN_TEST_ONLY',
    detail: nextLive
      ? 'Admin published VAT Exemption Checker live for all users'
      : 'Admin switched VAT Exemption Checker back to Admin-only testing',
  });
  await flushPersistence();
  return res.json({
    ok: true,
    features: updated,
  });
});

// Toggle Import Certificate Checker pre-live / public status (Admin Only)
app.post('/api/admin/import-certificate/status', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  if (!isAdminEmail(user.email)) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is restricted.',
    });
  }

  const nextLive = Boolean(req.body?.live);
  const updated = setImportCertificateLive(nextLive, user.email);
  trackCustomerFromRequest(req, {
    user,
    action: 'import_certificate',
    status: nextLive ? 'LIVE_ENABLED' : 'ADMIN_TEST_ONLY',
    detail: nextLive
      ? 'Admin published Import Certificate Checker live for all users'
      : 'Admin switched Import Certificate Checker back to Admin-only testing',
  });
  await flushPersistence();
  return res.json({
    ok: true,
    features: updated,
  });
});

// Toggle Tax Station Checker pre-live / public status (Admin Only)
app.post('/api/admin/tax-station/status', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  if (!isAdminEmail(user.email)) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is restricted.',
    });
  }

  const nextLive = Boolean(req.body?.live);
  const updated = setTaxStationLive(nextLive, user.email);
  trackCustomerFromRequest(req, {
    user,
    action: 'tax_station',
    status: nextLive ? 'LIVE_ENABLED' : 'ADMIN_TEST_ONLY',
    detail: nextLive
      ? 'Admin published Know KRA Tax Service Office (Tax Station) live for all users'
      : 'Admin switched Tax Station Checker back to Admin-only testing',
  });
  await flushPersistence();
  return res.json({
    ok: true,
    features: updated,
  });
});

// ==================================================
// Real-Time Admin Notifications (SSE + Polling) & Admin Log Deletion
// ==================================================

function resolveAdminFromSseOrRequest(req: express.Request): UserRecord | null {
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const session = (queryToken ? verifySessionToken(queryToken) : null) || extractSessionFromRequest(req);
  if (!session || !isAdminEmail(session.email)) {
    return null;
  }
  return hydrateUserFromSession(session);
}

app.get('/api/admin/notifications/stream', async (req, res) => {
  await ensureStoreHydrated();
  const adminUser = resolveAdminFromSseOrRequest(req);
  if (!adminUser) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const initial = getAdminNotifications();
  res.write(
    `event: snapshot\ndata: ${JSON.stringify({
      notifications: initial.notifications.slice(0, 20),
      unreadCount: initial.unreadCount,
    })}\n\n`
  );

  const unsubscribe = subscribeAdminNotifications((notif) => {
    try {
      res.write(`event: notification\ndata: ${JSON.stringify(notif)}\n\n`);
    } catch {
      // Ignore closed stream
    }
  });

  const keepalive = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}\n\n`);
    } catch {
      clearInterval(keepalive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepalive);
    unsubscribe();
  });
});

app.get('/api/admin/notifications', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const since = typeof req.query.since === 'string' ? req.query.since : undefined;
  return res.json(getAdminNotifications(since));
});

app.post('/api/admin/notifications/read', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const ids = Array.isArray(req.body?.ids) ? req.body.ids : undefined;
  const result = markAdminNotificationsRead(ids);
  await flushPersistence();
  return res.json(result);
});

app.delete('/api/admin/notifications/:id', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  deleteAdminNotification(req.params.id);
  await flushPersistence();
  return res.json({ ok: true });
});

// ==================================================
// Installed Device Web Push Notifications (iOS / Android / PC)
// ==================================================

app.get('/api/notifications/vapid-public-key', async (_req, res) => {
  await ensureStoreHydrated();
  const keys = getOrCreateVapidKeys();
  await flushPersistence();
  return res.json({ publicKey: keys.publicKey });
});

app.post('/api/notifications/subscribe', async (req, res) => {
  await ensureStoreHydrated();
  const session = extractSessionFromRequest(req);
  const { subscription, platform = 'pc', installed = false } = req.body || {};

  if (
    !subscription ||
    typeof subscription.endpoint !== 'string' ||
    !subscription.keys?.p256dh ||
    !subscription.keys?.auth
  ) {
    return res.status(400).json({
      error: 'INVALID_SUBSCRIPTION',
      message: 'Valid PushSubscription object with endpoint and keys is required.',
    });
  }

  const normalizedPlatform: 'ios' | 'android' | 'pc' =
    platform === 'ios' || platform === 'android' ? platform : 'pc';

  const saved = upsertPushSubscription({
    subscription: {
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime ?? null,
      keys: {
        p256dh: String(subscription.keys.p256dh),
        auth: String(subscription.keys.auth),
      },
    },
    userSub: session?.sub,
    email: session?.email,
    isAdmin: session ? isAdminEmail(session.email) : false,
    platform: normalizedPlatform,
    installed: Boolean(installed),
  });

  await flushPersistence();
  return res.json({
    ok: true,
    id: saved.id,
    platform: saved.platform,
    installed: saved.installed,
    isAdmin: saved.isAdmin,
  });
});

app.post('/api/notifications/unsubscribe', async (req, res) => {
  await ensureStoreHydrated();
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (endpoint) {
    removePushSubscriptionByEndpoint(endpoint);
    await flushPersistence();
  }
  return res.json({ ok: true });
});

app.post('/api/notifications/test', async (req, res) => {
  await ensureStoreHydrated();
  const session = extractSessionFromRequest(req);
  const { subscription } = req.body || {};
  if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return res.status(400).json({
      error: 'INVALID_SUBSCRIPTION',
      message: 'Active push subscription is required to send a test push.',
    });
  }

  const result = await sendWebPushToSubscriptions(
    [
      {
        id: 'test-self',
        endpoint: subscription.endpoint,
        subscription,
        userSub: session?.sub,
        email: session?.email,
        isAdmin: session ? isAdminEmail(session.email) : false,
        platform: 'pc',
        installed: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    {
      title: 'KRA PIN Checker Alerts Active',
      body: 'You will receive instant verification notifications on this device.',
      tag: `test-${Date.now()}`,
      url: session && isAdminEmail(session.email) ? '/?notif_view=admin-activity' : '/?notif_view=result',
    }
  );

  return res.json({ ok: result.sent > 0, ...result });
});

app.delete('/api/admin/logs/event/:id', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  deleteSystemEventById(req.params.id);
  await flushPersistence();
  return res.json({ ok: true });
});

app.delete('/api/admin/logs/activity/:sub/:id', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  deleteUserActivityLog(decodeURIComponent(req.params.sub), decodeURIComponent(req.params.id));
  await flushPersistence();
  return res.json({ ok: true });
});

app.post('/api/admin/logs/clear', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const scope = req.body?.scope;
  if (!['events', 'userLogs', 'visitors', 'serviceOrders', 'all'].includes(scope)) {
    return res.status(400).json({ error: 'INVALID_SCOPE', message: 'Invalid log clear scope.' });
  }

  clearAdminLogs(scope);
  await flushPersistence();
  return res.json({ ok: true });
});

// Admin User Moderation: Block/Unblock, Revoke 10 Free Checks (Duplicate Account), and Award Free Checks
app.post('/api/admin/users/:sub/block', async (req, res) => {
  await ensureStoreHydrated(true);
  const admin = requireAuthenticatedUser(req, res);
  if (!admin) return;
  if (!isAdminEmail(admin.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const targetSub = decodeURIComponent(req.params.sub || '');
  const blocked = Boolean(req.body?.blocked);
  const reason =
    typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : undefined;
  const result = setUserBlockedStatus(targetSub, blocked, reason, admin.email);
  if (result.ok === false) {
    return res.status(result.status).json({ error: 'MODERATION_FAILED', message: result.error });
  }

  trackCustomerFromRequest(req, {
    user: result.user,
    action: 'login',
    status: blocked ? 'BLOCKED' : 'UNBLOCKED',
    detail: blocked
      ? `Admin blocked ${result.user.email}${result.user.blockedReason ? ` (${result.user.blockedReason})` : ''}`
      : `Admin unblocked ${result.user.email}`,
  });

  await flushPersistence();
  return res.json({ ok: true, user: result.user });
});

app.post('/api/admin/users/:sub/revoke-free-checks', async (req, res) => {
  await ensureStoreHydrated(true);
  const admin = requireAuthenticatedUser(req, res);
  if (!admin) return;
  if (!isAdminEmail(admin.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const targetSub = decodeURIComponent(req.params.sub || '');
  const duplicateSuspected =
    req.body?.duplicateSuspected === undefined ? true : Boolean(req.body.duplicateSuspected);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
  const result = revokeUserFreeChecks(targetSub, {
    duplicateSuspected,
    reason,
    adminEmail: admin.email,
  });
  if (result.ok === false) {
    return res.status(result.status).json({ error: 'MODERATION_FAILED', message: result.error });
  }

  trackCustomerFromRequest(req, {
    user: result.user,
    action: 'payment_prompt',
    status: 'FREE_CHECKS_REVOKED',
    detail: `Admin removed 10 free checks for ${result.user.email} (${
      duplicateSuspected ? 'Duplicate suspected' : 'Admin adjustment'
    })`,
  });

  await flushPersistence();
  return res.json({ ok: true, user: result.user });
});

app.post('/api/admin/users/:sub/award-checks', async (req, res) => {
  await ensureStoreHydrated(true);
  const admin = requireAuthenticatedUser(req, res);
  if (!admin) return;
  if (!isAdminEmail(admin.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const targetSub = decodeURIComponent(req.params.sub || '');
  const count = Number(req.body?.count);
  const mode: 'add' | 'set' = req.body?.mode === 'set' ? 'set' : 'add';
  const result = awardUserFreeChecks(targetSub, count, mode, admin.email);
  if (result.ok === false) {
    return res.status(result.status).json({ error: 'INVALID_AWARD', message: result.error });
  }

  trackCustomerFromRequest(req, {
    user: result.user,
    action: 'payment',
    status: 'AWARDED_FREE_CHECKS',
    detail: `Admin ${mode === 'set' ? 'set free balance to' : 'awarded'} ${Math.floor(count)} free check(s) for ${result.user.email} (Balance: ${result.freeChecksRemaining})`,
  });

  await flushPersistence();
  return res.json({
    ok: true,
    user: result.user,
    freeChecksRemaining: result.freeChecksRemaining,
  });
});

app.post('/api/services/order', async (req, res) => {
  await ensureStoreHydrated();
  const session = extractSessionFromRequest(req);
  const user = session ? hydrateUserFromSession(session) : null;
  const visitorId = resolveVisitorId(req);
  const ip = extractClientIp(req);
  const ua = simplifyUserAgent((req.headers['user-agent'] as string | undefined) || '');

  const rawSource = String(req.body?.source || '').trim();
  const source: 'post_verify' | 'invalid_pin_prompt' | 'services_portal' =
    rawSource === 'post_verify' || rawSource === 'invalid_pin_prompt' || rawSource === 'services_portal'
      ? rawSource
      : 'services_portal';

  const rawServices = Array.isArray(req.body?.services) ? req.body.services : [];
  const cleanServices: ServiceOrderLineItem[] = rawServices
    .slice(0, 20)
    .filter((s: any) => s && typeof s === 'object')
    .map((s: any) => ({
      id: String(s.id || 'kra-service').trim().slice(0, 64),
      title: String(s.title || s.shortLabel || 'KRA e-Service').trim().slice(0, 160),
      shortLabel: s.shortLabel ? String(s.shortLabel).trim().slice(0, 80) : undefined,
      priceAmount: Math.max(0, Math.round(Number(s.priceAmount) || 0)),
    }))
    .filter((s: ServiceOrderLineItem) => s.title.length > 0);

  const cleanPin = typeof req.body?.pin === 'string' ? req.body.pin.trim().toUpperCase().slice(0, 16) : '';
  const cleanTaxpayerName =
    typeof req.body?.taxpayerName === 'string' ? req.body.taxpayerName.trim().slice(0, 140) : '';
  const cleanIdNumber =
    typeof req.body?.idNumber === 'string' ? req.body.idNumber.trim().slice(0, 32) : '';
  const cleanCustomerName =
    typeof req.body?.customerName === 'string' ? req.body.customerName.trim().slice(0, 140) : '';
  const cleanCustomerEmail =
    typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim().slice(0, 160) : '';
  const cleanCustomerPhone =
    typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim().slice(0, 32) : '';
  const cleanNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
  const rawOrderChannel = String(req.body?.orderChannel || '').trim().toLowerCase();
  const orderChannel: 'online' | 'whatsapp' = rawOrderChannel === 'whatsapp' ? 'whatsapp' : 'online';

  if (cleanServices.length === 0 && !cleanPin && !cleanIdNumber && !cleanNote) {
    return res.status(400).json({
      error: 'EMPTY_ORDER',
      message: 'Please select a service or enter your details before placing your order.',
    });
  }

  if (orderChannel === 'online') {
    const phoneDigits = cleanCustomerPhone.replace(/\D/g, '');
    if (phoneDigits.length < 9 && !cleanCustomerEmail && !user?.email) {
      return res.status(400).json({
        error: 'PHONE_REQUIRED',
        message: 'Please enter a valid phone number so we can process your online KRA service order.',
      });
    }
  }

  const totalKes = cleanServices.reduce((sum, s) => sum + s.priceAmount, 0);
  const { order } = recordServiceOrder({
    visitorId,
    user,
    customerName: cleanCustomerName || undefined,
    customerEmail: cleanCustomerEmail || undefined,
    customerPhone: cleanCustomerPhone || undefined,
    pin: cleanPin || undefined,
    taxpayerName: cleanTaxpayerName || undefined,
    idNumber: cleanIdNumber || undefined,
    services: cleanServices,
    totalKes,
    note: cleanNote || undefined,
    source,
    orderChannel,
    ip,
    deviceType: ua.deviceType,
  });

  const summaryNames =
    order.services.length > 0
      ? order.services.map((s) => s.shortLabel || s.title).join(', ')
      : 'General KRA Assistance';

  trackCustomerFromRequest(req, {
    user,
    action: 'service_order',
    input: order.pin || order.idNumber || order.customerPhone || undefined,
    status: `${orderChannel === 'online' ? 'ONLINE' : 'WHATSAPP'} · KES ${order.totalKes}`,
    detail: `${summaryNames} [${order.source}]`,
  });

  await flushPersistence();
  return res.json({ ok: true, orderId: order.id, order });
});

app.delete('/api/admin/service-orders/:id', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  deleteServiceOrderById(decodeURIComponent(req.params.id));
  await flushPersistence();
  return res.json({ ok: true });
});

app.delete('/api/admin/api-keys/:id', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  if (!isAdminEmail(user.email)) {
    return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator access is restricted.' });
  }

  const ok = revokeDeveloperApiKey(req.params.id, { sub: user.sub, email: user.email, isAdmin: true });
  await flushPersistence();
  return res.json({ ok });
});

app.post('/api/auth/logout', async (req, res) => {
  await ensureStoreHydrated();
  const session = extractSessionFromRequest(req);
  if (session) {
    const user = hydrateUserFromSession(session);
    trackCustomerFromRequest(req, {
      user,
      action: 'logout',
      status: 'LOGGED_OUT',
      detail: `Signed out (${user.email}) — audit logs preserved permanently`,
    });
    await flushPersistence();
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// Shared Paystack Verification helper
async function verifyPaystackReference(reference: string, sessionUserSub?: string) {
  await ensureStoreHydrated();
  const paystack = getPaystackConfig();
  if (!paystack.configured) {
    throw new Error('PAYSTACK_NOT_CONFIGURED');
  }

  const verifyRes = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${paystack.secretKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  const json: any = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !json.status || !json.data) {
    throw new Error(json.message || 'Unable to verify Paystack transaction.');
  }

  const txData = json.data;
  if (txData.status !== 'success') {
    const rawStatus = String(txData.status || '').toLowerCase();
    const isTerminalFailure = rawStatus === 'failed' || rawStatus === 'abandoned' || rawStatus === 'reversed';
    if (isTerminalFailure) {
      markTransactionFailed(reference, txData.status);
    }
    return {
      paid: false,
      pending: !isTerminalFailure,
      paystackStatus: txData.status,
      gatewayResponse:
        txData.gateway_response ||
        (isTerminalFailure
          ? `Payment was ${rawStatus}. Please try again.`
          : `Waiting for M-Pesa confirmation (${txData.status || 'pending'})...`),
    };
  }

  const existingTx = getTransaction(reference);
  const metadata = txData.metadata || {};
  const purchaseType: 'checks' | 'bulk_tier' | 'site_license' | 'api_key' =
    existingTx?.purchaseType || metadata.purchaseType || 'checks';

  const bulkTierId = existingTx?.bulkTierId || metadata.bulkTierId;
  const bulkTier = purchaseType === 'bulk_tier' ? getBulkTierById(bulkTierId) : null;
  const metaPack = purchaseType === 'checks' ? getSingleCheckPackById(metadata.packId) : null;

  const checksCount =
    purchaseType === 'site_license' || purchaseType === 'api_key'
      ? 0
      : typeof existingTx?.checksCount === 'number' && existingTx.checksCount > 0
      ? existingTx.checksCount
      : Number(metadata.checksCount) > 0
      ? Number(metadata.checksCount)
      : bulkTier
      ? bulkTier.checksGranted
      : metaPack
      ? metaPack.checks
      : MIN_PAYSTACK_CHECKS;

  const expectedAmountKes =
    typeof existingTx?.amountKes === 'number' && existingTx.amountKes > 0
      ? existingTx.amountKes
      : purchaseType === 'site_license'
      ? SITE_LICENSE_PRICE_KES
      : purchaseType === 'api_key'
      ? API_KEY_ANNUAL_PRICE_KES
      : bulkTier
      ? bulkTier.amountKes
      : metaPack
      ? metaPack.amountKes
      : resolveSingleCheckPackAmountKes(checksCount);

  if (txData.currency && txData.currency !== 'KES') {
    throw new Error(`Invalid currency ${txData.currency}. Expected KES.`);
  }

  if (Number(txData.amount) < expectedAmountKes * 100) {
    throw new Error('Paid amount is less than the required KES total.');
  }

  const resolvedUserSub = existingTx?.userSub || metadata.userSub || sessionUserSub;

  if (typeof metadata.userSnapshot === 'string' && metadata.userSnapshot) {
    const snapSession = verifySessionToken(metadata.userSnapshot);
    if (snapSession) {
      hydrateUserFromSession(snapSession);
    }
  }

  const result = markTransactionVerified(reference, {
    userSub: resolvedUserSub,
    email: txData.customer?.email || existingTx?.email,
    purchaseType,
    bulkTierId: bulkTier?.id || bulkTierId,
    amountKes: Number(txData.amount) / 100,
    checksCount,
    targetDomain: existingTx?.targetDomain || metadata.targetDomain,
    apiKeyLabel: existingTx?.apiKeyLabel || metadata.apiKeyLabel,
    paystackStatus: txData.status,
    channel: txData.channel,
  });

  let issuedToken: string | undefined;
  if (result.user) {
    issuedToken = issueUserSessionToken(result.user);
  }

  return {
    paid: true,
    alreadyProcessed: result.alreadyProcessed,
    bonusFreeChecksAwarded: result.bonusFreeChecksAwarded || 0,
    transaction: result.transaction,
    user: result.user,
    credits: result.user ? getUserCreditsSummary(result.user) : null,
    license: result.license,
    apiKeyRecord: result.apiKeyRecord,
    sessionToken: issuedToken,
    guestToken: result.user?.isGuest ? issuedToken : undefined,
  };
}

// Initialize Paystack checkout for Check Credits OR Bulk Processing Tiers
app.post('/api/payments/paystack/initialize', async (req, res) => {
  await ensureStoreHydrated();
  const paystack = getPaystackConfig();
  if (!paystack.configured) {
    return res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured in server environment variables.',
    });
  }

  const session = extractSessionFromRequest(req);
  let user = session ? hydrateUserFromSession(session) : null;
  if (user?.blocked) {
    sendBlockedUserResponse(req, res, user, true);
    return;
  }

  const defaultGuestEmail = (
    process.env.DEFAULT_GUEST_EMAIL || 'guest@krachecker.mwashcyber.co.ke'
  ).trim();
  const rawGuestEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const guestEmail = rawGuestEmail || defaultGuestEmail;
  if (!user) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
      return res.status(400).json({
        error: 'EMAIL_REQUIRED',
        message: 'Enter a valid email address for your Paystack receipt.',
      });
    }
    const existingByEmail = findCanonicalLoginUser(undefined, guestEmail);
    if (existingByEmail?.blocked) {
      sendBlockedUserResponse(req, res, existingByEmail, false);
      return;
    }
    const guestSub = `guest:${crypto.randomBytes(8).toString('hex')}`;
    user = ensureGuestUser(guestSub, guestEmail, 'Paid Guest Pass');
  }

  const requestedTier = getBulkTierById(req.body?.bulkTierId);
  const requestedPack = getSingleCheckPackById(req.body?.packId);
  let purchaseType: 'checks' | 'bulk_tier' = 'checks';
  let checksCount = MIN_PAYSTACK_CHECKS;
  let amountKes = MIN_PAYSTACK_AMOUNT_KES;
  let productLabel = '';

  if (requestedTier) {
    purchaseType = 'bulk_tier';
    checksCount = requestedTier.checksGranted;
    amountKes = requestedTier.amountKes;
    productLabel = `KRA PIN Checker Bulk (${requestedTier.label})`;
  } else if (requestedPack) {
    purchaseType = 'checks';
    checksCount = requestedPack.checks;
    amountKes = requestedPack.amountKes;
    productLabel = `KRA PIN Checker — ${requestedPack.checks} Checks (${requestedPack.label})`;
  } else {
    const rawRequested = req.body?.checksCount;
    const requestedChecks =
      rawRequested === undefined || rawRequested === null || rawRequested === ''
        ? MIN_PAYSTACK_CHECKS
        : parseInt(String(rawRequested), 10);

    if (!Number.isFinite(requestedChecks) || requestedChecks < MIN_PAYSTACK_CHECKS) {
      return res.status(400).json({
        error: 'MINIMUM_PAYMENT_REQUIRED',
        message: `Minimum payment is KSh ${MIN_PAYSTACK_AMOUNT_KES} for ${MIN_PAYSTACK_CHECKS} checks (KSh ${PRICE_PER_CHECK_KES}/check).`,
      });
    }

    checksCount = Math.min(1000, requestedChecks);
    amountKes = resolveSingleCheckPackAmountKes(checksCount);
    productLabel = `KRA PIN Checker — ${checksCount} Check(s)`;
  }

  const amountSubunits = amountKes * 100;
  const baseOrigin = resolveBaseOrigin(req, req.body?.origin);
  const callbackUrl = `${baseOrigin}/payment/callback`;
  const reference = `KPC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  try {
    const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystack.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: user.email,
        amount: amountSubunits,
        currency: 'KES',
        reference,
        callback_url: callbackUrl,
        metadata: {
          purchaseType,
          bulkTierId: requestedTier?.id,
          userSub: user.sub,
          userName: user.name,
          isGuest: Boolean(user.isGuest),
          checksCount,
          userSnapshot: issueUserSessionToken(user),
          product: productLabel,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    const initJson: any = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initJson.status || !initJson.data?.authorization_url) {
      return res.status(502).json({
        error: 'PAYSTACK_INIT_FAILED',
        message: initJson.message || 'Failed to initialize Paystack checkout.',
      });
    }

    createPendingTransaction({
      reference,
      userSub: user.sub,
      email: user.email,
      purchaseType,
      bulkTierId: requestedTier?.id,
      checksCount,
      amountKes,
    });

    trackCustomerFromRequest(req, {
      user,
      action: 'payment',
      input: reference,
      status: 'PENDING',
      detail: `Started Paystack checkout (KSh ${amountKes} · ${checksCount} checks)`,
    });

    await flushPersistence();

    return res.json({
      authorization_url: initJson.data.authorization_url,
      access_code: initJson.data.access_code,
      reference,
      amountKes,
      checksCount,
      purchaseType,
      bulkTierId: requestedTier?.id,
      isGuest: Boolean(user.isGuest),
    });
  } catch (err: any) {
    console.error('[Paystack Init Error]', err);
    return res.status(500).json({
      error: 'PAYSTACK_ERROR',
      message: err.message || 'Error communicating with Paystack gateway.',
    });
  }
});

function normalizeKenyanMpesaPhone(rawPhone: string): { e164: string; digits: string } | null {
  const cleaned = String(rawPhone || '').replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  let normalized = cleaned;
  if (normalized.startsWith('+')) {
    normalized = normalized.slice(1);
  }
  if (/^0[17]\d{8}$/.test(normalized)) {
    normalized = `254${normalized.slice(1)}`;
  } else if (/^[17]\d{8}$/.test(normalized)) {
    normalized = `254${normalized}`;
  }
  if (!/^254[17]\d{8}$/.test(normalized)) {
    return null;
  }
  return {
    e164: `+${normalized}`,
    digits: normalized,
  };
}

// Direct M-Pesa STK Push via Paystack Charge API (phone number only — no Paystack modal/redirect)
app.post('/api/payments/paystack/stk-push', async (req, res) => {
  await ensureStoreHydrated();
  const paystack = getPaystackConfig();
  if (!paystack.configured) {
    return res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured in server environment variables.',
    });
  }

  const parsedPhone = normalizeKenyanMpesaPhone(req.body?.phoneNumber || req.body?.phone || '');
  if (!parsedPhone) {
    return res.status(400).json({
      error: 'INVALID_MPESA_PHONE',
      message: 'Enter a valid Kenyan M-Pesa phone number (e.g. 0712345678 or 0112345678).',
    });
  }

  const session = extractSessionFromRequest(req);
  let user = session ? hydrateUserFromSession(session) : null;
  if (user?.blocked) {
    sendBlockedUserResponse(req, res, user, true);
    return;
  }

  if (!user) {
    const rawOptionalEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const guestEmail =
      rawOptionalEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawOptionalEmail)
        ? rawOptionalEmail
        : `mpesa.${parsedPhone.digits}@krachecker.mwashcyber.co.ke`;
    const existingByEmail = findCanonicalLoginUser(undefined, guestEmail);
    if (existingByEmail?.blocked) {
      sendBlockedUserResponse(req, res, existingByEmail, false);
      return;
    }
    const guestSub = `guest:mpesa:${parsedPhone.digits}`;
    user = ensureGuestUser(guestSub, guestEmail, `M-Pesa Guest (${parsedPhone.e164})`);
  }

  const requestedTier = getBulkTierById(req.body?.bulkTierId);
  const requestedPack = getSingleCheckPackById(req.body?.packId);
  let purchaseType: 'checks' | 'bulk_tier' = 'checks';
  let checksCount = MIN_PAYSTACK_CHECKS;
  let amountKes = MIN_PAYSTACK_AMOUNT_KES;
  let productLabel = '';

  if (requestedTier) {
    purchaseType = 'bulk_tier';
    checksCount = requestedTier.checksGranted;
    amountKes = requestedTier.amountKes;
    productLabel = `KRA PIN Checker Bulk (${requestedTier.label})`;
  } else if (requestedPack) {
    purchaseType = 'checks';
    checksCount = requestedPack.checks;
    amountKes = requestedPack.amountKes;
    productLabel = `KRA PIN Checker — ${requestedPack.checks} Checks (${requestedPack.label})`;
  } else {
    const rawRequested = req.body?.checksCount;
    const requestedChecks =
      rawRequested === undefined || rawRequested === null || rawRequested === ''
        ? MIN_PAYSTACK_CHECKS
        : parseInt(String(rawRequested), 10);

    if (!Number.isFinite(requestedChecks) || requestedChecks < MIN_PAYSTACK_CHECKS) {
      return res.status(400).json({
        error: 'MINIMUM_PAYMENT_REQUIRED',
        message: `Minimum payment is KSh ${MIN_PAYSTACK_AMOUNT_KES} for ${MIN_PAYSTACK_CHECKS} checks.`,
      });
    }

    checksCount = Math.min(1000, requestedChecks);
    amountKes = resolveSingleCheckPackAmountKes(checksCount);
    productLabel = `KRA PIN Checker — ${checksCount} Check(s)`;
  }

  const amountSubunits = amountKes * 100;
  const reference = `KPCSTK-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  try {
    const chargeRes = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystack.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: user.email,
        amount: amountSubunits,
        currency: 'KES',
        reference,
        mobile_money: {
          phone: parsedPhone.e164,
          provider: 'mpesa',
        },
        metadata: {
          purchaseType,
          bulkTierId: requestedTier?.id,
          packId: requestedPack?.id,
          userSub: user.sub,
          userName: user.name,
          isGuest: Boolean(user.isGuest),
          checksCount,
          phone: parsedPhone.e164,
          userSnapshot: issueUserSessionToken(user),
          product: productLabel,
        },
      }),
      signal: AbortSignal.timeout(20000),
    });

    const chargeJson: any = await chargeRes.json().catch(() => ({}));
    if (!chargeRes.ok || !chargeJson.status || !chargeJson.data) {
      return res.status(chargeRes.status >= 400 && chargeRes.status < 500 ? 400 : 502).json({
        error: 'STK_PUSH_FAILED',
        message:
          chargeJson.message ||
          chargeJson.data?.message ||
          'Unable to send M-Pesa STK prompt. Please check your phone number and try again.',
      });
    }

    const chargeData = chargeJson.data;
    createPendingTransaction({
      reference,
      userSub: user.sub,
      email: user.email,
      purchaseType,
      bulkTierId: requestedTier?.id,
      checksCount,
      amountKes,
      channel: 'mpesa_stk',
    });

    trackCustomerFromRequest(req, {
      user,
      action: 'payment',
      input: reference,
      status: 'STK_SENT',
      detail: `Sent M-Pesa STK Push to ${parsedPhone.e164} (KSh ${amountKes} · ${checksCount} checks)`,
    });

    if (chargeData.status === 'success') {
      const verified = markTransactionVerified(reference, {
        userSub: user.sub,
        email: user.email,
        purchaseType,
        bulkTierId: requestedTier?.id,
        amountKes,
        checksCount,
        paystackStatus: 'success',
        channel: chargeData.channel || 'mobile_money',
      });
      const issuedToken = verified.user ? issueUserSessionToken(verified.user) : undefined;
      if (issuedToken) setSessionCookie(res, issuedToken, req);
      if (!verified.alreadyProcessed) {
        const actorDisplay = formatActorDisplayName(user.name, parsedPhone.e164, user.email);
        recordAdminNotification({
          type: 'payment',
          title: 'M-Pesa STK Payment Confirmed',
          message: `${actorDisplay} (${parsedPhone.e164}) paid KSh ${amountKes}`,
          actorName: actorDisplay,
          actorEmail: user.email,
          actorSub: user.sub,
          input: reference,
          status: 'SUCCESS',
        });
      }
      await flushPersistence();
      return res.json({
        ok: true,
        paid: true,
        reference,
        status: 'success',
        displayText: 'M-Pesa payment received!',
        amountKes,
        checksCount,
        bonusFreeChecksAwarded: verified.bonusFreeChecksAwarded || 0,
        phone: parsedPhone.e164,
        _sessionToken: issuedToken,
        user: verified.user
          ? {
              sub: verified.user.sub,
              email: verified.user.email,
              name: verified.user.name,
              picture: verified.user.picture,
              isGuest: Boolean(verified.user.isGuest),
              isAdmin: isAdminEmail(verified.user.email),
            }
          : null,
        credits: verified.user ? getUserCreditsSummary(verified.user) : null,
      });
    }

    await flushPersistence();

    return res.json({
      ok: true,
      paid: false,
      reference,
      status: chargeData.status || 'pay_offline',
      displayText:
        chargeData.display_text ||
        `STK prompt sent to ${parsedPhone.e164}. Enter your M-Pesa PIN on your phone to complete payment.`,
      amountKes,
      checksCount,
      purchaseType,
      bulkTierId: requestedTier?.id,
      phone: parsedPhone.e164,
      isGuest: Boolean(user.isGuest),
    });
  } catch (err: any) {
    console.error('[Paystack STK Push Error]', err);
    return res.status(500).json({
      error: 'STK_PUSH_ERROR',
      message: err.message || 'Error sending M-Pesa STK prompt.',
    });
  }
});

// Initialize Paystack checkout for Commercial Site Clone License
app.post('/api/payments/paystack/initialize-license', async (req, res) => {
  await ensureStoreHydrated();
  const paystack = getPaystackConfig();
  if (!paystack.configured) {
    return res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured in server environment variables.',
    });
  }

  const session = extractSessionFromRequest(req);
  const authedUser = session ? hydrateUserFromSession(session) : null;
  if (authedUser?.blocked) {
    sendBlockedUserResponse(req, res, authedUser, true);
    return;
  }
  const email = (typeof req.body?.email === 'string' && req.body.email.trim()) || authedUser?.email || '';
  const targetDomain = (typeof req.body?.targetDomain === 'string' && req.body.targetDomain.trim()) || 'custom-domain';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      error: 'EMAIL_REQUIRED',
      message: 'Please enter a valid email address to receive your site clone license.',
    });
  }
  const existingLicenseOwner = findCanonicalLoginUser(undefined, email);
  if (existingLicenseOwner?.blocked) {
    sendBlockedUserResponse(req, res, existingLicenseOwner, false);
    return;
  }

  const amountKes = SITE_LICENSE_PRICE_KES;
  const amountSubunits = amountKes * 100;
  const baseOrigin = resolveBaseOrigin(req, req.body?.origin);
  const callbackUrl = `${baseOrigin}/payment/callback`;
  const reference = `KPCLIC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  try {
    const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystack.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: amountSubunits,
        currency: 'KES',
        reference,
        callback_url: callbackUrl,
        metadata: {
          purchaseType: 'site_license',
          userSub: authedUser?.sub || `license:${email}`,
          targetDomain,
          product: 'KRA PIN Checker Commercial Clone License',
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    const initJson: any = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initJson.status || !initJson.data?.authorization_url) {
      return res.status(502).json({
        error: 'PAYSTACK_INIT_FAILED',
        message: initJson.message || 'Failed to initialize Paystack checkout.',
      });
    }

    createPendingTransaction({
      reference,
      userSub: authedUser?.sub || `license:${email}`,
      email,
      purchaseType: 'site_license',
      checksCount: 0,
      amountKes,
      targetDomain,
    });
    await flushPersistence();

    return res.json({
      authorization_url: initJson.data.authorization_url,
      access_code: initJson.data.access_code,
      reference,
      amountKes,
      targetDomain,
    });
  } catch (err: any) {
    console.error('[Paystack License Init Error]', err);
    return res.status(500).json({
      error: 'PAYSTACK_ERROR',
      message: err.message || 'Error communicating with Paystack gateway.',
    });
  }
});

// Initialize Paystack checkout for Annual Developer API Key (KSh 1,000 / year)
app.post('/api/payments/paystack/initialize-api-key', async (req, res) => {
  await ensureStoreHydrated();
  const paystack = getPaystackConfig();
  if (!paystack.configured) {
    return res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message:
        'Paystack secret key (PAYSTACK_SECRET_KEY) is not configured in server environment variables.',
    });
  }

  const session = extractSessionFromRequest(req);
  const authedUser = session ? hydrateUserFromSession(session) : null;
  if (authedUser?.blocked) {
    sendBlockedUserResponse(req, res, authedUser, true);
    return;
  }
  const email = (
    (typeof req.body?.email === 'string' && req.body.email.trim()) ||
    authedUser?.email ||
    ''
  ).toLowerCase();
  const label =
    (typeof req.body?.label === 'string' && req.body.label.trim().slice(0, 60)) ||
    'Production API Key';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      error: 'EMAIL_REQUIRED',
      message: 'Please enter a valid email address to issue and manage your annual API key.',
    });
  }
  const existingApiKeyOwner = findCanonicalLoginUser(undefined, email);
  if (existingApiKeyOwner?.blocked) {
    sendBlockedUserResponse(req, res, existingApiKeyOwner, false);
    return;
  }

  const amountKes = API_KEY_ANNUAL_PRICE_KES;
  const amountSubunits = amountKes * 100;
  const baseOrigin = resolveBaseOrigin(req, req.body?.origin);
  const callbackUrl = `${baseOrigin}/payment/callback`;
  const reference = `KPCAPI-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const ownerSub = authedUser?.sub || `apikey:${email}`;

  try {
    const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystack.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: amountSubunits,
        currency: 'KES',
        reference,
        callback_url: callbackUrl,
        metadata: {
          purchaseType: 'api_key',
          userSub: ownerSub,
          apiKeyLabel: label,
          userSnapshot: authedUser ? issueUserSessionToken(authedUser) : undefined,
          product: `KRA PIN Checker Annual API Key (${label})`,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    const initJson: any = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initJson.status || !initJson.data?.authorization_url) {
      return res.status(502).json({
        error: 'PAYSTACK_INIT_FAILED',
        message: initJson.message || 'Failed to initialize Paystack checkout.',
      });
    }

    createPendingTransaction({
      reference,
      userSub: ownerSub,
      email,
      purchaseType: 'api_key',
      checksCount: 0,
      amountKes,
      apiKeyLabel: label,
    });

    trackCustomerFromRequest(req, {
      user: authedUser || undefined,
      action: 'api_key',
      input: reference,
      status: 'PENDING',
      detail: `Started Paystack KSh ${amountKes}/yr API key checkout (${label})`,
    });
    await flushPersistence();

    return res.json({
      authorization_url: initJson.data.authorization_url,
      access_code: initJson.data.access_code,
      reference,
      amountKes,
      label,
    });
  } catch (err: any) {
    console.error('[Paystack API Key Init Error]', err);
    return res.status(500).json({
      error: 'PAYSTACK_ERROR',
      message: err.message || 'Error communicating with Paystack gateway.',
    });
  }
});

// Paystack callback handler (Supports BOTH Popup/WebView postMessage AND top-level redirect)
const handlePaystackCallback: express.RequestHandler = async (req, res) => {
  await ensureStoreHydrated(true);
  const reference = (req.query.reference || req.query.trxref) as string | undefined;

  const respondPaymentError = (message: string, ref?: string) => {
    const params = new URLSearchParams({
      payment_status: 'error',
      payment_error: message,
    });
    if (ref) params.set('reference', ref);

    const html = renderBridgeCallbackHtml({
      title: 'Payment Not Completed',
      subtitle: message,
      isError: true,
      payload: { type: 'KRA_PAYMENT_ERROR', error: message, reference: ref },
      fallbackRedirectUrl: `/?${params.toString()}`,
    });
    return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
  };

  if (!reference) {
    return respondPaymentError('Missing Paystack transaction reference.');
  }

  try {
    const session = extractSessionFromRequest(req);
    if (session) hydrateUserFromSession(session);

    const verification = await verifyPaystackReference(reference, session?.sub);
    if (!verification.paid) {
      return respondPaymentError(verification.gatewayResponse || 'Payment was not completed.', reference);
    }

    if (verification.sessionToken) {
      setSessionCookie(res, verification.sessionToken, req);
    }

    const purchaseType = verification.transaction?.purchaseType || 'checks';
    trackCustomerFromRequest(req, {
      user: verification.user || undefined,
      action: purchaseType === 'api_key' ? 'api_key' : 'payment',
      input: reference,
      status: 'SUCCESS',
      detail:
        purchaseType === 'api_key'
          ? `Issued annual Developer API key (${verification.apiKeyRecord?.label || 'API Key'}) · KSh ${verification.transaction?.amountKes || API_KEY_ANNUAL_PRICE_KES}`
          : `Paid KSh ${verification.transaction?.amountKes || 0} (${purchaseType})`,
    });

    if (!verification.alreadyProcessed) {
      const actorDisplay = formatActorDisplayName(
        verification.user?.name,
        purchaseType === 'api_key' ? 'Developer' : 'Customer',
        verification.transaction?.email || verification.user?.email
      );
      recordAdminNotification({
        type: purchaseType === 'api_key' ? 'api_key' : 'payment',
        title: purchaseType === 'api_key' ? 'Annual API Key Purchased' : 'Paystack Payment Confirmed',
        message:
          purchaseType === 'api_key'
            ? `${actorDisplay} purchased KSh ${verification.transaction?.amountKes || API_KEY_ANNUAL_PRICE_KES}/yr API key`
            : `${actorDisplay} paid KSh ${verification.transaction?.amountKes || 0} (${purchaseType})`,
        actorName: actorDisplay,
        actorEmail: verification.transaction?.email || verification.user?.email,
        actorSub: verification.user?.sub,
        input: reference,
        status: 'SUCCESS',
      });
    }

    await flushPersistence();

    const checksAdded = verification.transaction?.checksCount || 0;
    const bonusFreeChecksAwarded = verification.bonusFreeChecksAwarded || 0;
    const params = new URLSearchParams({
      payment_status: 'success',
      purchase_type: purchaseType,
      reference,
      checks_added: String(checksAdded),
    });
    if (bonusFreeChecksAwarded > 0) {
      params.set('bonus_free', String(bonusFreeChecksAwarded));
    }
    if (verification.license?.licenseKey) {
      params.set('license_key', verification.license.licenseKey);
    }
    if (verification.apiKeyRecord?.id) {
      params.set('api_key_id', verification.apiKeyRecord.id);
    }

    const hash = verification.sessionToken
      ? `#auth_token=${encodeURIComponent(verification.sessionToken)}`
      : '';

    const safeUser = verification.user
      ? {
          sub: verification.user.sub,
          email: verification.user.email,
          name: verification.user.name,
          picture: verification.user.picture,
          isGuest: Boolean(verification.user.isGuest),
          isAdmin: isAdminEmail(verification.user.email),
        }
      : null;

    const html = renderBridgeCallbackHtml({
      title: 'Payment Confirmed',
      subtitle:
        purchaseType === 'site_license'
          ? 'Your site clone license is ready!'
          : purchaseType === 'api_key'
          ? 'Your Annual Developer API Key (1 Year) is active!'
          : bonusFreeChecksAwarded > 0
          ? `+${checksAdded} paid check(s) + ${bonusFreeChecksAwarded} free bonus checks credited to your account!`
          : `+${checksAdded} check(s) credited to your account.`,
      payload: {
        type: 'KRA_PAYMENT_SUCCESS',
        purchaseType,
        checksAdded,
        bonusFreeChecksAwarded,
        reference,
        token: verification.sessionToken || null,
        user: safeUser,
        credits: verification.credits || null,
        license: verification.license || null,
        apiKeyRecord: verification.apiKeyRecord || null,
      },
      fallbackRedirectUrl: `/?${params.toString()}${hash}`,
    });

    return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
  } catch (err: any) {
    return respondPaymentError(err.message || 'Unable to verify Paystack transaction.', reference);
  }
};

app.get(['/payment/callback', '/payment/callback/'], handlePaystackCallback);

// Manual / polling verification endpoint from modal
app.post('/api/payments/paystack/verify', async (req, res) => {
  await ensureStoreHydrated(true);
  const { reference } = req.body || {};
  if (!reference || typeof reference !== 'string') {
    return res.status(400).json({ error: 'Transaction reference is required.' });
  }

  const cleanRef = reference.trim();
  const existingTx = getTransaction(cleanRef);
  const session = extractSessionFromRequest(req);
  if (session) hydrateUserFromSession(session);

  if (
    existingTx &&
    existingTx.userSub &&
    !existingTx.userSub.startsWith('guest:') &&
    !existingTx.userSub.startsWith('license:') &&
    !existingTx.userSub.startsWith('apikey:')
  ) {
    if (!session || session.sub !== existingTx.userSub) {
      return res.status(403).json({ error: 'This transaction belongs to another user account.' });
    }
  }

  try {
    const verification = await verifyPaystackReference(cleanRef, session?.sub);
    if (!verification.paid) {
      const allowPending = Boolean(req.body?.allowPending);
      if (allowPending && verification.pending) {
        return res.status(200).json({
          ok: false,
          pending: true,
          status: verification.paystackStatus,
          message: verification.gatewayResponse || 'Waiting for M-Pesa confirmation...',
        });
      }
      return res.status(402).json({
        ok: false,
        pending: Boolean(verification.pending),
        status: verification.paystackStatus,
        message: verification.gatewayResponse || 'Payment has not succeeded yet.',
      });
    }

    if (verification.sessionToken) {
      setSessionCookie(res, verification.sessionToken, req);
    }

    const purchaseType = verification.transaction?.purchaseType || 'checks';
    trackCustomerFromRequest(req, {
      user: verification.user || undefined,
      action: purchaseType === 'api_key' ? 'api_key' : 'payment',
      input: cleanRef,
      status: 'SUCCESS',
      detail:
        purchaseType === 'api_key'
          ? `Verified Annual API Key KSh ${verification.transaction?.amountKes || API_KEY_ANNUAL_PRICE_KES}`
          : `Verified payment KSh ${verification.transaction?.amountKes || 0}`,
    });

    if (!verification.alreadyProcessed) {
      const actorDisplay = formatActorDisplayName(
        verification.user?.name,
        purchaseType === 'api_key' ? 'Developer' : 'Customer',
        verification.transaction?.email || verification.user?.email
      );
      recordAdminNotification({
        type: purchaseType === 'api_key' ? 'api_key' : 'payment',
        title: purchaseType === 'api_key' ? 'Annual API Key Purchased' : 'Paystack Payment Confirmed',
        message:
          purchaseType === 'api_key'
            ? `${actorDisplay} activated KSh ${verification.transaction?.amountKes || API_KEY_ANNUAL_PRICE_KES}/yr API key`
            : `${actorDisplay} paid KSh ${verification.transaction?.amountKes || 0}`,
        actorName: actorDisplay,
        actorEmail: verification.transaction?.email || verification.user?.email,
        actorSub: verification.user?.sub,
        input: cleanRef,
        status: 'SUCCESS',
      });
    }

    await flushPersistence();

    return res.json({
      ok: true,
      alreadyProcessed: verification.alreadyProcessed,
      purchaseType,
      checksAdded: verification.transaction?.checksCount || 0,
      bonusFreeChecksAwarded: verification.bonusFreeChecksAwarded || 0,
      transaction: verification.transaction,
      _sessionToken: verification.sessionToken,
      guestToken: verification.guestToken,
      user: verification.user
        ? {
            sub: verification.user.sub,
            email: verification.user.email,
            name: verification.user.name,
            picture: verification.user.picture,
            isGuest: Boolean(verification.user.isGuest),
            isAdmin: isAdminEmail(verification.user.email),
          }
        : null,
      credits: verification.credits,
      license: verification.license,
      apiKeyRecord: verification.apiKeyRecord,
    });
  } catch (err: any) {
    if (err.message === 'PAYSTACK_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'PAYSTACK_NOT_CONFIGURED',
        message: 'Paystack secret key is not configured on the server.',
      });
    }
    return res.status(500).json({
      error: 'PAYSTACK_VERIFY_FAILED',
      message: err.message || 'Failed to verify payment with Paystack.',
    });
  }
});

app.get('/api/payments/history', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  return res.json({
    credits: getUserCreditsSummary(user),
    transactions: getUserTransactions(user.sub),
  });
});

// ==================================================
// User Annual Developer API Key Management
// ==================================================

app.get('/api/user/api-keys', async (req, res) => {
  await ensureStoreHydrated(true);
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.json({ apiKeys: [] });
  }
  const user = hydrateUserFromSession(session);
  const apiKeys = getUserDeveloperApiKeys({ sub: user.sub, email: user.email });
  return res.json({ apiKeys });
});

app.post('/api/user/api-keys/:id/regenerate', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  const updated = regenerateDeveloperApiKey(req.params.id, {
    sub: user.sub,
    email: user.email,
    isAdmin: isAdminEmail(user.email),
  });
  if (!updated) {
    return res.status(404).json({
      error: 'API_KEY_NOT_FOUND',
      message: 'Active API key not found for your account.',
    });
  }
  await flushPersistence();
  return res.json({ ok: true, apiKeyRecord: updated });
});

app.delete('/api/user/api-keys/:id', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  const ok = revokeDeveloperApiKey(req.params.id, {
    sub: user.sub,
    email: user.email,
    isAdmin: isAdminEmail(user.email),
  });
  if (!ok) {
    return res.status(404).json({
      error: 'API_KEY_NOT_FOUND',
      message: 'API key not found for your account.',
    });
  }
  await flushPersistence();
  return res.json({ ok: true });
});

async function callKraEndpointWithRetry(
  kind: 'id' | 'pin',
  pathSuffix: string,
  bodyPayload: Record<string, any>,
  req?: express.Request
): Promise<{ response: Response; rawText: string; data: any }> {
  const apiUrl = `${getKraApiBaseUrl()}${pathSuffix}`;
  const allowOwnerFallback = isOwnerDeploymentHost(req);
  let useDefaultFallback = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    const tokenResult = await getKraAccessToken(kind, attempt > 0, useDefaultFallback, req);
    if (!tokenResult.token) {
      const err = new Error(tokenResult.error || 'Failed to obtain KRA OAuth access token.');
      if (tokenResult.code) {
        (err as any).code = tokenResult.code;
      }
      throw err;
    }

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'KRA-PIN-Checker/1.4',
        Authorization: `Bearer ${tokenResult.token}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(7500),
    });

    if ((response.status === 401 || response.status === 403) && attempt < 2) {
      if (!tokenResult.usedDefaultFallback && allowOwnerFallback) {
        useDefaultFallback = true;
      }
      continue;
    }

    if (response.status >= 502 && response.status <= 504 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 250));
      continue;
    }

    const rawText = await response.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new Error(`KRA gateway returned non-JSON response (HTTP ${response.status}).`);
    }

    if (data?.fault?.faultstring && attempt < 2 && !tokenResult.usedDefaultFallback && allowOwnerFallback) {
      useDefaultFallback = true;
      continue;
    }

    return { response, rawText, data };
  }

  throw new Error('Failed to authenticate request with KRA gateway.');
}

// Live KRA ID-to-PIN lookup (never silently falls back to mock data when mode === 'live')
async function performIdLookup(
  idNumber: string,
  taxpayerType: 'KE' | 'NKE' | 'NKENR' | 'COMP',
  mode: 'live' | 'sandbox',
  req?: express.Request
) {
  if (mode === 'sandbox') {
    await new Promise((r) => setTimeout(r, 250));
    return generateDeterministicTaxpayer(idNumber, taxpayerType);
  }

  const { response, data } = await callKraEndpointWithRetry(
    'id',
    '/checker/v1/pin',
    {
      TaxpayerType: taxpayerType,
      TaxpayerID: idNumber,
    },
    req
  );

  if (data?.fault?.faultstring) {
    throw new Error(`KRA gateway error: ${data.fault.faultstring}`);
  }

  // Gateway auth/server errors should NOT consume a check credit
  if (response.status === 401 || response.status === 403 || response.status >= 500) {
    const errDetail = data.ErrorMessage || data.errorMessage || data.message || data.error || `HTTP ${response.status}`;
    throw new Error(`KRA API gateway error (${response.status}): ${errDetail}`);
  }

  const payload = data?.data || data?.response || data || {};
  const errorCode = payload.ErrorCode || payload.errorCode || data?.ErrorCode;
  const errorMessage = payload.ErrorMessage || payload.errorMessage || data?.ErrorMessage || (!response.ok ? payload.message || data?.message : undefined);
  const pin =
    payload.TaxpayerPIN ||
    payload.taxpayerPin ||
    payload.taxpayer_pin ||
    payload.KRAPIN ||
    payload.kraPin ||
    payload.PIN ||
    payload.pin ||
    '';

  let status = payload.Status || payload.status || payload.StatusOfPIN || payload.statusOfPin || (pin ? 'Active' : undefined);

  // Best-effort live enrichment: check /checker/v1/pinbypin for StatusOfPIN without failing primary lookup
  if (pin && !errorCode && !errorMessage) {
    try {
      const pinToken = await getKraAccessToken('pin', false, false, req);
      if (pinToken.token) {
        const pinRes = await fetch(`${getKraApiBaseUrl()}/checker/v1/pinbypin`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'KRA-PIN-Checker/1.4',
            Authorization: `Bearer ${pinToken.token}`,
          },
          body: JSON.stringify({ KRAPIN: pin }),
          signal: AbortSignal.timeout(3200),
        });
        if (pinRes.ok) {
          const pinJson = (await pinRes.json().catch(() => null)) as any;
          const pinPayload = pinJson?.data || pinJson?.response || pinJson || {};
          const enrichedStatus =
            pinPayload.StatusOfPIN || pinPayload.statusOfPin || pinPayload.Status || pinPayload.status;
          if (typeof enrichedStatus === 'string' && enrichedStatus.trim()) {
            status = enrichedStatus.trim();
          }
        }
      }
    } catch {
      // Ignore enrichment timeout
    }
  }

  if (!response.ok && !errorCode && !errorMessage && !pin) {
    throw new Error(`KRA API returned HTTP ${response.status}.`);
  }

  return {
    TaxpayerPIN: pin,
    TaxpayerName:
      payload.TaxpayerName ||
      payload.taxpayerName ||
      payload.taxpayer_name ||
      payload.Name ||
      payload.name ||
      (pin ? 'KENYA TAXPAYER' : ''),
    TaxpayerType: payload.TaxpayerType || payload.taxpayerType || taxpayerType,
    TaxpayerID: payload.TaxpayerID || payload.taxpayerId || idNumber,
    Status: status,
    ErrorCode: errorCode,
    ErrorMessage: errorMessage,
    isSimulated: false,
  };
}

// Live KRA PIN verification (never silently falls back to mock data when mode === 'live')
async function performPinVerify(cleanPin: string, mode: 'live' | 'sandbox', req?: express.Request) {
  if (mode === 'sandbox') {
    await new Promise((r) => setTimeout(r, 250));
    return generateDeterministicPinVerification(cleanPin);
  }

  const { response, data } = await callKraEndpointWithRetry(
    'pin',
    '/checker/v1/pinbypin',
    {
      KRAPIN: cleanPin,
    },
    req
  );

  if (data?.fault?.faultstring) {
    throw new Error(`KRA gateway error: ${data.fault.faultstring}`);
  }

  if (response.status === 401 || response.status === 403 || response.status >= 500) {
    const errDetail = data.ErrorMessage || data.errorMessage || data.Message || data.message || data.error || `HTTP ${response.status}`;
    throw new Error(`KRA API gateway error (${response.status}): ${errDetail}`);
  }

  const payload = data?.data || data?.response || data || {};
  const rawObligations = payload.Obligations || payload.obligations || payload.Obligation;
  let obligations: string[] | undefined;
  if (Array.isArray(rawObligations)) {
    obligations = rawObligations
      .map((item: any) =>
        typeof item === 'string'
          ? item
          : item?.obligationName || item?.ObligationName || item?.name || item?.Name || ''
      )
      .filter(Boolean);
  } else if (typeof rawObligations === 'string' && rawObligations.trim()) {
    obligations = [rawObligations.trim()];
  }

  const errorCode = payload.ErrorCode || payload.errorCode || data?.ErrorCode;
  const message =
    payload.Message ||
    payload.message ||
    payload.ErrorMessage ||
    payload.errorMessage ||
    data?.ErrorMessage;

  if (!response.ok && !errorCode && !message) {
    throw new Error(`KRA API returned HTTP ${response.status}.`);
  }

  return {
    KRAPIN: payload.KRAPIN || payload.kraPin || payload.TaxpayerPIN || payload.pin || cleanPin,
    Name: payload.Name || payload.name || payload.TaxpayerName || payload.taxpayerName || 'TAXPAYER',
    StatusOfPIN:
      payload.StatusOfPIN ||
      payload.statusOfPin ||
      payload.Status ||
      payload.status ||
      (errorCode ? 'Invalid' : 'Active'),
    Obligations: obligations && obligations.length > 0 ? obligations : ['Income Tax - Resident Individual'],
    TaxpayerType:
      payload.TaxpayerType ||
      payload.taxpayerType ||
      (cleanPin.startsWith('P') ? 'Non-Individual / Company' : 'Individual Resident'),
    ErrorCode: errorCode,
    Message: message,
    isSimulated: false,
  };
}

// ID to PIN Lookup endpoint (Logged-in OR Guest Paid Check Metered)
app.post('/api/kra/id-lookup', async (req, res) => {
  await ensureStoreHydrated();
  const { idNumber, taxpayerType = 'KE', mode = 'live' } = req.body || {};
  const cleanId = typeof idNumber === 'string' ? idNumber.trim() : '';

  const authedUser = requireAuthenticatedUser(req, res, cleanId);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  if (!cleanId) {
    return res.status(400).json({ error: 'ID Number is required' });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanId)) {
    await flushPersistence();
    return;
  }

  const resolvedMode = mode === 'sandbox' ? 'sandbox' : 'live';

  try {
    const result = await performIdLookup(cleanId, taxpayerType, resolvedMode, req);
    const apiKeyMeta = requestApiKeyMap.get(req);

    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const lookupData = result as any;
    const ok = Boolean(lookupData.TaxpayerPIN && !lookupData.ErrorCode && !lookupData.ErrorMessage);

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'id',
      input: cleanId,
      status: ok ? 'SUCCESS' : 'FAILED',
      detail: ok
        ? `${lookupData.TaxpayerPIN} · ${lookupData.TaxpayerName || 'Verified'}${apiKeyMeta ? ` (${apiKeyMeta.label})` : ''}`
        : lookupData.ErrorMessage || 'Not Found',
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const idActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'id_check',
      title: apiKeyMeta ? 'API ID Lookup Check' : 'User ID Lookup Check',
      message: `${idActorName} checked ID ${cleanId} → ${ok ? lookupData.TaxpayerPIN : 'Not Found'}`,
      actorName: idActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanId,
      status: ok ? 'SUCCESS' : 'FAILED',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'id',
      input: cleanId,
      taxpayerType,
      success: ok,
      resultTitle: ok ? `PIN: ${lookupData.TaxpayerPIN}` : 'ID Lookup Failed',
      resultDetail: ok
        ? `${lookupData.TaxpayerName || 'Verified Taxpayer'}${apiKeyMeta ? ` · via ${apiKeyMeta.label}` : ''}`
        : lookupData.ErrorMessage || 'Record not found',
      pin: lookupData.TaxpayerPIN || undefined,
      taxpayerName: lookupData.TaxpayerName || undefined,
      status: lookupData.Status || (ok ? 'Active' : 'Not Found'),
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();
    return res.json({
      ...result,
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('ID Lookup Error:', err.message);
    const msg = err.message || 'Error communicating with KRA server';
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'id',
      input: cleanId,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: msg,
      incrementAttempt: true,
    });
    await flushPersistence();
    return res
      .status(isMissingKeys ? 503 : 502)
      .json({ error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR', message: msg });
  }
});

// PIN Verification endpoint (Logged-in OR Guest Paid Check Metered)
app.post('/api/kra/pin-verify', async (req, res) => {
  await ensureStoreHydrated();
  const { pin, mode = 'live' } = req.body || {};
  const cleanPin = typeof pin === 'string' ? pin.trim().toUpperCase() : '';

  const authedUser = requireAuthenticatedUser(req, res, cleanPin);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  if (!cleanPin) {
    return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'KRA PIN is required' });
  }

  if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Invalid KRA PIN format. Expected format: A012345678Z or P051234567X',
    });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanPin)) {
    await flushPersistence();
    return;
  }

  try {
    const result = await performPinVerify(cleanPin, mode === 'sandbox' ? 'sandbox' : 'live', req);
    const apiKeyMeta = requestApiKeyMap.get(req);

    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const isInvalid = Boolean(
      result.ErrorCode || (result.StatusOfPIN && result.StatusOfPIN.toLowerCase().includes('invalid'))
    );

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'pin',
      input: cleanPin,
      status: isInvalid ? 'INVALID' : 'SUCCESS',
      detail: !isInvalid
        ? `${result.Name}${apiKeyMeta ? ` (${apiKeyMeta.label})` : ''}`
        : result.Message || 'Verification failed',
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const pinActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'pin_check',
      title: apiKeyMeta ? 'API KRA PIN Check' : 'User Checked KRA PIN',
      message: `${pinActorName} verified ${cleanPin} → ${!isInvalid ? result.Name : 'Invalid PIN'}`,
      actorName: pinActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanPin,
      status: isInvalid ? 'INVALID' : 'SUCCESS',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'pin',
      input: cleanPin,
      success: !isInvalid,
      resultTitle: !isInvalid ? `${result.Name} (${result.StatusOfPIN || 'Active'})` : 'PIN Invalid',
      resultDetail: !isInvalid
        ? `Obligations: ${(result.Obligations || []).join(', ') || 'Income Tax'}${apiKeyMeta ? ` · via ${apiKeyMeta.label}` : ''}`
        : result.Message || 'Verification failed',
      pin: result.KRAPIN || cleanPin,
      taxpayerName: result.Name,
      status: result.StatusOfPIN || (isInvalid ? 'Invalid' : 'Active'),
      obligations: result.Obligations,
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();
    return res.json({
      ...result,
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('PIN Verify Error:', err.message);
    const msg = err.message || 'Error communicating with KRA server';
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'pin',
      input: cleanPin,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: msg,
      incrementAttempt: true,
    });
    await flushPersistence();
    return res
      .status(isMissingKeys ? 503 : 502)
      .json({ error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR', message: msg });
  }
});

// Dedicated Tax Obligations Solo Check endpoint
app.post('/api/kra/obligations', async (req, res) => {
  await ensureStoreHydrated();
  const { pin, mode = 'live' } = req.body || {};
  const cleanPin = typeof pin === 'string' ? pin.trim().toUpperCase() : '';

  const authedUser = requireAuthenticatedUser(req, res, cleanPin);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  if (!cleanPin) {
    return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'KRA PIN is required to check tax obligations.' });
  }

  if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Invalid KRA PIN format. Expected format: A012345678Z or P051234567X',
    });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanPin)) {
    await flushPersistence();
    return;
  }

  try {
    const result = await performPinVerify(cleanPin, mode === 'sandbox' ? 'sandbox' : 'live', req);
    const apiKeyMeta = requestApiKeyMap.get(req);

    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const isInvalid = Boolean(
      result.ErrorCode || (result.StatusOfPIN && result.StatusOfPIN.toLowerCase().includes('invalid'))
    );

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'obligations',
      input: cleanPin,
      status: isInvalid ? 'INVALID' : 'SUCCESS',
      detail: !isInvalid
        ? `${result.Name} (${(result.Obligations || []).length} obligations)`
        : result.Message || 'KRA PIN not active',
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const obActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'obligations_check',
      title: apiKeyMeta ? 'API Tax Obligations Check' : 'User Checked Tax Obligations',
      message: `${obActorName} checked obligations for ${cleanPin} → ${!isInvalid ? result.Name : 'Invalid PIN'}`,
      actorName: obActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanPin,
      status: isInvalid ? 'INVALID' : 'SUCCESS',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'obligations',
      input: cleanPin,
      success: !isInvalid,
      resultTitle: !isInvalid
        ? `${result.Name} — ${(result.Obligations || []).length} Obligation(s)`
        : 'Obligations Check Failed',
      resultDetail: !isInvalid
        ? (result.Obligations || []).join(', ')
        : result.Message || 'KRA PIN not active',
      pin: result.KRAPIN || cleanPin,
      taxpayerName: result.Name,
      status: result.StatusOfPIN || (isInvalid ? 'Invalid' : 'Active'),
      obligations: result.Obligations,
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();
    return res.json({
      ...result,
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('Obligations Check Error:', err.message);
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'obligations',
      input: cleanPin,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: err.message || 'Gateway error',
      incrementAttempt: true,
    });
    await flushPersistence();
    return res.status(isMissingKeys ? 503 : 502).json({
      error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR',
      message: err.message || 'Error communicating with KRA server',
    });
  }
});

// Resolve credentials for KRA VAT Exemption Checker (supports Sandbox & Production)
function getVatExemptionCredentials(
  targetEnv: 'sandbox' | 'production',
  customKey?: string,
  customSecret?: string,
  req?: express.Request
): { key: string; secret: string; source: 'custom' | 'env-vat' | 'env-sandbox' | 'env-pin' | 'default' | 'none' } {
  const cleanedCustomKey = cleanEnvValue(customKey);
  const cleanedCustomSecret = cleanEnvValue(customSecret);
  if (cleanedCustomKey && cleanedCustomSecret) {
    return { key: cleanedCustomKey, secret: cleanedCustomSecret, source: 'custom' };
  }

  if (targetEnv === 'sandbox') {
    const sbxVatKey =
      cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY) ||
      cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_KEY);
    const sbxVatSecret =
      cleanEnvValue(process.env.KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_SECRET) ||
      cleanEnvValue(process.env.KRA_SANDBOX_VAT_CONSUMER_SECRET);
    if (sbxVatKey && sbxVatSecret) {
      return { key: sbxVatKey, secret: sbxVatSecret, source: 'env-sandbox' };
    }
    const sbxKey = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_KEY);
    const sbxSecret = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_SECRET);
    if (sbxKey && sbxSecret) {
      return { key: sbxKey, secret: sbxSecret, source: 'env-sandbox' };
    }
  }

  const vatKey =
    cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY) ||
    cleanEnvValue(process.env.KRA_VAT_CONSUMER_KEY);
  const vatSecret =
    cleanEnvValue(process.env.KRA_VAT_EXEMPTION_PROD_CONSUMER_SECRET) ||
    cleanEnvValue(process.env.KRA_VAT_CONSUMER_SECRET);
  if (vatKey && vatSecret) {
    return { key: vatKey, secret: vatSecret, source: 'env-vat' };
  }

  const pinCreds = getKraCredentials('pin', req);
  if (pinCreds.key && pinCreds.secret) {
    return {
      key: pinCreds.key,
      secret: pinCreds.secret,
      source: pinCreds.isCustomEnv ? 'env-pin' : 'default',
    };
  }

  return { key: '', secret: '', source: 'none' };
}

async function performVatExemptionCheck(opts: {
  certNo: string;
  targetEnv: 'sandbox' | 'production' | 'simulator';
  customKey?: string;
  customSecret?: string;
  req?: express.Request;
}) {
  const cleanCert = opts.certNo.trim().toUpperCase();
  const startedAt = Date.now();

  if (opts.targetEnv === 'simulator') {
    await new Promise((r) => setTimeout(r, 220));
    const simResult = generateDeterministicVatExemption(cleanCert);
    const isValid = simResult.response_code === '83000' || simResult.response_status === 'OK';
    return {
      ...simResult,
      isValid,
      _diagnostics: {
        targetEnv: 'simulator' as const,
        endpointUrl: 'local://kra-vat-exemption-simulator',
        tokenOrigin: 'local-simulator',
        credentialSource: 'simulator',
        httpStatus: 200,
        latencyMs: Date.now() - startedAt,
        rawResponse: simResult,
      },
    };
  }

  const baseOrigin =
    opts.targetEnv === 'sandbox'
      ? normalizeKraOrigin(process.env.KRA_SANDBOX_BASE_URL || 'https://sbx.kra.go.ke', 'https://sbx.kra.go.ke')
      : getKraApiBaseUrl();
  const endpointUrl = `${baseOrigin}/checker/v1/vatexemption`;

  const creds = getVatExemptionCredentials(
    opts.targetEnv,
    opts.customKey,
    opts.customSecret,
    opts.req
  );

  if (!creds.key || !creds.secret) {
    const err = new Error(
      opts.targetEnv === 'sandbox'
        ? 'KRA VAT Exemption Sandbox keys required: KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_KEY & KRA_VAT_EXEMPTION_SANDBOX_CONSUMER_SECRET (or paste temporary keys in the Admin tester).'
        : 'KRA VAT Exemption Production keys required: KRA_VAT_EXEMPTION_PROD_CONSUMER_KEY & KRA_VAT_EXEMPTION_PROD_CONSUMER_SECRET.'
    );
    (err as any).code = 'KRA_KEYS_REQUIRED';
    throw err;
  }

  let lastGatewayError: Error | null = null;
  const allowOwnerFallback = isOwnerDeploymentHost(opts.req) && creds.source !== 'custom';
  let useDefaultPair = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const activeKey = useDefaultPair ? DEFAULT_KEYS.PIN_KEY : creds.key;
    const activeSecret = useDefaultPair ? DEFAULT_KEYS.PIN_SECRET : creds.secret;
    const tokenRes = await fetchTokenForPair(baseOrigin, activeKey, activeSecret, attempt > 0);
    if (!tokenRes.token) {
      lastGatewayError = new Error(
        tokenRes.error || `Failed to generate KRA ${opts.targetEnv} OAuth Bearer token.`
      );
      if (allowOwnerFallback && !useDefaultPair && (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'KRA-PIN-Checker/1.4',
        Authorization: `Bearer ${tokenRes.token}`,
      },
      body: JSON.stringify({
        VatExemptionCertificateNo: cleanCert,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      if (response.status === 401 || response.status === 403) {
        lastGatewayError = new Error(`KRA ${opts.targetEnv} gateway rejected Bearer token (HTTP ${response.status}).`);
        continue;
      }
      throw new Error(`KRA ${opts.targetEnv} gateway returned non-JSON response (HTTP ${response.status}).`);
    }

    if (data?.fault?.faultstring) {
      lastGatewayError = new Error(`KRA gateway error: ${data.fault.faultstring}`);
      if (allowOwnerFallback && !useDefaultPair) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const payload = data?.data || data?.response || data || {};
    const responseCode = String(
      payload.response_code ?? payload.responseCode ?? payload.ErrorCode ?? data?.response_code ?? data?.ErrorCode ?? ''
    ).trim();
    const responseStatus = String(
      payload.response_status ?? payload.responseStatus ?? (responseCode === '83000' ? 'OK' : responseCode ? 'NOK' : '')
    ).trim();
    const responseMessage = String(
      payload.response_message ??
        payload.responseMessage ??
        payload.ErrorMessage ??
        payload.errorMessage ??
        payload.message ??
        data?.message ??
        ''
    ).trim();

    // Retry once on gateway auth failure if token cached stale or fallback available
    if ((response.status === 401 || response.status === 403) && !responseCode && attempt === 0) {
      if (allowOwnerFallback && !useDefaultPair && (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)) {
        useDefaultPair = true;
      }
      continue;
    }

    if ((response.status === 401 || response.status === 403 || response.status >= 500) && !responseCode) {
      const errDetail = responseMessage || data?.error || `HTTP ${response.status}`;
      throw new Error(`KRA ${opts.targetEnv} API gateway error (${response.status}): ${errDetail}`);
    }

    const detailsObj =
      payload.vatExemptionCertificateDetails ||
      payload.VatExemptionCertificateDetails ||
      data?.vatExemptionCertificateDetails ||
      null;

    const rawList = Array.isArray(detailsObj?.vatExemptionCheckerDtls)
      ? detailsObj.vatExemptionCheckerDtls
      : Array.isArray(detailsObj?.VatExemptionCheckerDtls)
      ? detailsObj.VatExemptionCheckerDtls
      : [];

    const normalizedDetails = detailsObj
      ? {
          taxPayerName: String(
            detailsObj.taxPayerName || detailsObj.TaxPayerName || detailsObj.taxpayerName || ''
          ).trim(),
          pinNo: String(detailsObj.pinNo || detailsObj.PinNo || detailsObj.pin || '').trim(),
          vatExemptionCheckerDtls: rawList.map((row: any) => ({
            certiNo: String(row?.certiNo ?? row?.CertiNo ?? '').trim(),
            issueDt: String(row?.issueDt ?? row?.IssueDt ?? '').trim(),
            statusFlag: String(row?.statusFlag ?? row?.StatusFlag ?? '').trim(),
          })),
        }
      : null;

    const isValid = responseCode === '83000' || (responseStatus.toUpperCase() === 'OK' && responseCode !== '83002');
    const resolvedCode = responseCode || (isValid ? '83000' : response.ok ? '83002' : String(response.status));
    const resolvedStatus = responseStatus || (isValid ? 'OK' : 'NOK');
    const resolvedMessage =
      responseMessage ||
      (isValid ? 'Valid VAT Exemption Certificate' : 'Invalid VAT Exemption Certificate');

    return {
      response_message: resolvedMessage,
      response_code: resolvedCode,
      response_status: resolvedStatus,
      vatExemptionCertificateDetails: normalizedDetails,
      VatExemptionCertificateNo: cleanCert,
      isValid,
      isSimulated: false,
      _diagnostics: {
        targetEnv: opts.targetEnv,
        endpointUrl,
        tokenOrigin: baseOrigin,
        credentialSource: useDefaultPair ? 'default-fallback' : creds.source,
        httpStatus: response.status,
        latencyMs: Date.now() - startedAt,
        rawResponse: data,
      },
    };
  }

  throw lastGatewayError || new Error(`Failed to query KRA VAT Exemption Checker (${opts.targetEnv}).`);
}

// KRA VAT Exemption Certificate Checker (Admin-only pre-live testing until Admin enables Go Live)
app.post('/api/kra/vat-exemption', async (req, res) => {
  await ensureStoreHydrated(true);
  const {
    certificateNo,
    VatExemptionCertificateNo,
    mode = 'live',
    targetEnv,
    consumerKey,
    consumerSecret,
  } = req.body || {};

  const rawCert =
    typeof VatExemptionCertificateNo === 'string' && VatExemptionCertificateNo.trim()
      ? VatExemptionCertificateNo
      : typeof certificateNo === 'string'
      ? certificateNo
      : '';
  const cleanCert = rawCert.trim().toUpperCase();

  const authedUser = requireAuthenticatedUser(req, res, cleanCert);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  const isAdmin = !authedUser.isGuest && isAdminEmail(authedUser.email);
  const featureFlags = getFeatureFlags();

  if (!featureFlags.vatExemptionLive && !isAdmin) {
    return res.status(403).json({
      error: 'FEATURE_IN_ADMIN_TEST',
      message:
        'VAT Exemption Certificate Checker is currently in Administrator pre-live testing and will be enabled for all users once approved.',
    });
  }

  if (!cleanCert) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'VAT Exemption Certificate Number is required.',
    });
  }

  if (cleanCert.length < 4 || cleanCert.length > 40 || !/^[A-Z0-9_-]+$/.test(cleanCert)) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Enter a valid VAT Exemption Certificate number (letters and numbers, e.g. 7434R22801A3K46).',
    });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanCert)) {
    await flushPersistence();
    return;
  }

  let resolvedTargetEnv: 'sandbox' | 'production' | 'simulator' = mode === 'sandbox' ? 'simulator' : 'production';
  if (isAdmin && (targetEnv === 'sandbox' || targetEnv === 'production' || targetEnv === 'simulator')) {
    resolvedTargetEnv = targetEnv;
  }

  try {
    const result = await performVatExemptionCheck({
      certNo: cleanCert,
      targetEnv: resolvedTargetEnv,
      customKey: isAdmin && typeof consumerKey === 'string' ? consumerKey : undefined,
      customSecret: isAdmin && typeof consumerSecret === 'string' ? consumerSecret : undefined,
      req,
    });

    const apiKeyMeta = requestApiKeyMap.get(req);
    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const ok = Boolean(result.isValid);
    const taxpayerName = result.vatExemptionCertificateDetails?.taxPayerName || undefined;
    const pinNo = result.vatExemptionCertificateDetails?.pinNo || undefined;
    const certCount = result.vatExemptionCertificateDetails?.vatExemptionCheckerDtls?.length || 0;

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'vat_exemption',
      input: cleanCert,
      status: ok ? 'VALID_83000' : `INVALID_${result.response_code || '83002'}`,
      detail: ok
        ? `${taxpayerName || 'Verified'} (${pinNo || 'PIN'}) · ${certCount} cert(s) [${resolvedTargetEnv}]`
        : `${result.response_message} (${result.response_code}) [${resolvedTargetEnv}]`,
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const vatActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'vat_exemption_check',
      title: isAdmin
        ? `Admin VAT Exemption Test (${resolvedTargetEnv.toUpperCase()})`
        : apiKeyMeta
        ? 'API VAT Exemption Check'
        : 'User Checked VAT Exemption',
      message: `${vatActorName} checked cert ${cleanCert} → ${
        ok ? `${taxpayerName || 'Valid'} (${pinNo || 'OK'})` : result.response_message
      }`,
      actorName: vatActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanCert,
      status: ok ? 'SUCCESS' : 'INVALID',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'vat-exemption',
      input: cleanCert,
      success: ok,
      resultTitle: ok
        ? `${taxpayerName || 'Valid VAT Exemption'} (${result.response_code})`
        : `Invalid Certificate (${result.response_code})`,
      resultDetail: ok
        ? `${pinNo ? `PIN: ${pinNo} · ` : ''}${certCount} exemption record(s)${apiKeyMeta ? ` · via ${apiKeyMeta.label}` : ''}`
        : result.response_message,
      pin: pinNo,
      taxpayerName,
      status: result.response_status,
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();

    const { _diagnostics, ...publicResult } = result;
    return res.json({
      ...publicResult,
      ...(isAdmin ? { _diagnostics } : {}),
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('VAT Exemption Check Error:', err.message);
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'vat_exemption',
      input: cleanCert,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: `${err.message || 'Gateway error'} [${resolvedTargetEnv}]`,
      incrementAttempt: true,
    });
    await flushPersistence();
    return res.status(isMissingKeys ? 503 : 502).json({
      error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR',
      message: err.message || 'Error communicating with KRA VAT Exemption server',
    });
  }
});

// Resolve credentials for KRA Import Certificate Checker by PIN (supports Sandbox & Production)
function getImportCertificateCredentials(
  targetEnv: 'sandbox' | 'production',
  customKey?: string,
  customSecret?: string,
  req?: express.Request
): {
  key: string;
  secret: string;
  source: 'custom' | 'env-import' | 'env-sandbox' | 'env-pin' | 'default' | 'none';
} {
  const cleanedCustomKey = cleanEnvValue(customKey);
  const cleanedCustomSecret = cleanEnvValue(customSecret);
  if (cleanedCustomKey && cleanedCustomSecret) {
    return { key: cleanedCustomKey, secret: cleanedCustomSecret, source: 'custom' };
  }

  if (targetEnv === 'sandbox') {
    const sbxImportKey =
      cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_KEY) ||
      cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_KEY);
    const sbxImportSecret =
      cleanEnvValue(process.env.KRA_IMPORT_CERT_SANDBOX_CONSUMER_SECRET) ||
      cleanEnvValue(process.env.KRA_SANDBOX_IMPORT_CONSUMER_SECRET);
    if (sbxImportKey && sbxImportSecret) {
      return { key: sbxImportKey, secret: sbxImportSecret, source: 'env-sandbox' };
    }
    const sbxKey = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_KEY);
    const sbxSecret = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_SECRET);
    if (sbxKey && sbxSecret) {
      return { key: sbxKey, secret: sbxSecret, source: 'env-sandbox' };
    }
  }

  const importKey =
    cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_KEY) ||
    cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_KEY);
  const importSecret =
    cleanEnvValue(process.env.KRA_IMPORT_CERT_PROD_CONSUMER_SECRET) ||
    cleanEnvValue(process.env.KRA_IMPORT_CONSUMER_SECRET);
  if (importKey && importSecret) {
    return { key: importKey, secret: importSecret, source: 'env-import' };
  }

  const pinCreds = getKraCredentials('pin', req);
  if (pinCreds.key && pinCreds.secret) {
    return {
      key: pinCreds.key,
      secret: pinCreds.secret,
      source: pinCreds.isCustomEnv ? 'env-pin' : 'default',
    };
  }

  return { key: '', secret: '', source: 'none' };
}

async function performImportCertificateCheck(opts: {
  pinNo: string;
  targetEnv: 'sandbox' | 'production' | 'simulator';
  customKey?: string;
  customSecret?: string;
  req?: express.Request;
}) {
  const cleanPin = opts.pinNo.trim().toUpperCase();
  const startedAt = Date.now();

  if (opts.targetEnv === 'simulator') {
    await new Promise((r) => setTimeout(r, 220));
    const simResult = generateDeterministicImportCertificate(cleanPin);
    const isValid = simResult.response_code === '83000' || simResult.response_status === 'OK';
    return {
      ...simResult,
      isValid,
      _diagnostics: {
        targetEnv: 'simulator' as const,
        endpointUrl: 'local://kra-import-certificate-simulator',
        tokenOrigin: 'local-simulator',
        credentialSource: 'simulator',
        httpStatus: 200,
        latencyMs: Date.now() - startedAt,
        rawResponse: simResult,
      },
    };
  }

  const baseOrigin =
    opts.targetEnv === 'sandbox'
      ? normalizeKraOrigin(process.env.KRA_SANDBOX_BASE_URL || 'https://sbx.kra.go.ke', 'https://sbx.kra.go.ke')
      : getKraApiBaseUrl();
  const endpointUrl = `${baseOrigin}/cbc/checker/v1/importcertificate/pin`;

  const creds = getImportCertificateCredentials(
    opts.targetEnv,
    opts.customKey,
    opts.customSecret,
    opts.req
  );

  if (!creds.key || !creds.secret) {
    const err = new Error(
      opts.targetEnv === 'sandbox'
        ? 'KRA Import Certificate Sandbox keys required: KRA_IMPORT_CERT_SANDBOX_CONSUMER_KEY & KRA_IMPORT_CERT_SANDBOX_CONSUMER_SECRET (or paste temporary keys in the Admin tester).'
        : 'KRA Import Certificate Production keys required: KRA_IMPORT_CERT_PROD_CONSUMER_KEY & KRA_IMPORT_CERT_PROD_CONSUMER_SECRET.'
    );
    (err as any).code = 'KRA_KEYS_REQUIRED';
    throw err;
  }

  let lastGatewayError: Error | null = null;
  const allowOwnerFallback = isOwnerDeploymentHost(opts.req) && creds.source !== 'custom';
  let useDefaultPair = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const activeKey = useDefaultPair ? DEFAULT_KEYS.PIN_KEY : creds.key;
    const activeSecret = useDefaultPair ? DEFAULT_KEYS.PIN_SECRET : creds.secret;
    const tokenRes = await fetchTokenForPair(baseOrigin, activeKey, activeSecret, attempt > 0);
    if (!tokenRes.token) {
      lastGatewayError = new Error(
        tokenRes.error || `Failed to generate KRA ${opts.targetEnv} OAuth Bearer token.`
      );
      if (
        allowOwnerFallback &&
        !useDefaultPair &&
        (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)
      ) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'KRA-PIN-Checker/1.4',
        Authorization: `Bearer ${tokenRes.token}`,
      },
      body: JSON.stringify({
        pin_no: cleanPin,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      if (response.status === 401 || response.status === 403) {
        lastGatewayError = new Error(
          `KRA ${opts.targetEnv} gateway rejected Bearer token (HTTP ${response.status}).`
        );
        continue;
      }
      throw new Error(`KRA ${opts.targetEnv} gateway returned non-JSON response (HTTP ${response.status}).`);
    }

    if (data?.fault?.faultstring) {
      lastGatewayError = new Error(`KRA gateway error: ${data.fault.faultstring}`);
      if (allowOwnerFallback && !useDefaultPair) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const payload = data?.data || data?.response || data || {};
    const responseCode = String(
      payload.response_code ?? payload.responseCode ?? payload.ErrorCode ?? data?.response_code ?? data?.ErrorCode ?? ''
    ).trim();
    const responseStatus = String(
      payload.response_status ?? payload.responseStatus ?? (responseCode === '83000' ? 'OK' : responseCode ? 'NOK' : '')
    ).trim();
    const responseMessage = String(
      payload.response_message ??
        payload.responseMessage ??
        payload.ErrorMessage ??
        payload.errorMessage ??
        payload.message ??
        data?.message ??
        ''
    ).trim();

    if ((response.status === 401 || response.status === 403) && !responseCode && attempt === 0) {
      if (
        allowOwnerFallback &&
        !useDefaultPair &&
        (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)
      ) {
        useDefaultPair = true;
      }
      continue;
    }

    if ((response.status === 401 || response.status === 403 || response.status >= 500) && !responseCode) {
      const errDetail = responseMessage || data?.error || `HTTP ${response.status}`;
      throw new Error(`KRA ${opts.targetEnv} API gateway error (${response.status}): ${errDetail}`);
    }

    const detailsObj =
      payload.importCertificate_Dtls ||
      payload.importCertificateDtls ||
      payload.ImportCertificate_Dtls ||
      data?.importCertificate_Dtls ||
      null;

    const rawList = Array.isArray(detailsObj?.importCertDtls)
      ? detailsObj.importCertDtls
      : Array.isArray(detailsObj?.ImportCertDtls)
      ? detailsObj.ImportCertDtls
      : [];

    const normalizedDetails = detailsObj
      ? {
          taxPayerName: String(
            detailsObj.taxPayerName || detailsObj.TaxPayerName || detailsObj.taxpayerName || ''
          ).trim(),
          pinNo: String(detailsObj.pinNo || detailsObj.PinNo || detailsObj.pin_no || cleanPin).trim(),
          importCertDtls: rawList.map((row: any) => ({
            certiNo: String(row?.certiNo ?? row?.CertiNo ?? '').trim(),
            issueDt: String(row?.issueDt ?? row?.IssueDt ?? '').trim(),
            statusFlag: String(row?.statusFlag ?? row?.StatusFlag ?? '').trim(),
            productCode: String(row?.productCode ?? row?.ProductCode ?? '').trim(),
          })),
        }
      : null;

    const isValid =
      responseCode === '83000' || (responseStatus.toUpperCase() === 'OK' && responseCode !== '83002');
    const resolvedCode = responseCode || (isValid ? '83000' : response.ok ? '83002' : String(response.status));
    const resolvedStatus = responseStatus || (isValid ? 'OK' : 'NOK');
    const resolvedMessage =
      responseMessage ||
      (isValid ? 'Valid Import Certificate' : 'Invalid Import Certificate');

    return {
      response_message: resolvedMessage,
      response_code: resolvedCode,
      response_status: resolvedStatus,
      importCertificate_Dtls: normalizedDetails,
      pin_no: cleanPin,
      isValid,
      isSimulated: false,
      _diagnostics: {
        targetEnv: opts.targetEnv,
        endpointUrl,
        tokenOrigin: baseOrigin,
        credentialSource: useDefaultPair ? 'default-fallback' : creds.source,
        httpStatus: response.status,
        latencyMs: Date.now() - startedAt,
        rawResponse: data,
      },
    };
  }

  throw lastGatewayError || new Error(`Failed to query KRA Import Certificate Checker (${opts.targetEnv}).`);
}

// KRA Import Certificate Checker by PIN (Admin-only pre-live testing until Admin enables Go Live)
app.post('/api/kra/import-certificate', async (req, res) => {
  await ensureStoreHydrated(true);
  const {
    pin_no,
    pinNo,
    pin,
    mode = 'live',
    targetEnv,
    consumerKey,
    consumerSecret,
  } = req.body || {};

  const rawPin =
    typeof pin_no === 'string' && pin_no.trim()
      ? pin_no
      : typeof pinNo === 'string' && pinNo.trim()
      ? pinNo
      : typeof pin === 'string'
      ? pin
      : '';
  const cleanPin = rawPin.trim().toUpperCase();

  const authedUser = requireAuthenticatedUser(req, res, cleanPin);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  const isAdmin = !authedUser.isGuest && isAdminEmail(authedUser.email);
  const featureFlags = getFeatureFlags();

  if (!featureFlags.importCertificateLive && !isAdmin) {
    return res.status(403).json({
      error: 'FEATURE_IN_ADMIN_TEST',
      message:
        'Import Certificate Checker is currently in Administrator pre-live testing and will be enabled for all users once approved.',
    });
  }

  if (!cleanPin) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'KRA PIN number (pin_no) is required.',
    });
  }

  if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Enter a valid 11-character KRA PIN starting with A or P (e.g. P560500026Y).',
    });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanPin)) {
    await flushPersistence();
    return;
  }

  let resolvedTargetEnv: 'sandbox' | 'production' | 'simulator' = mode === 'sandbox' ? 'simulator' : 'production';
  if (isAdmin && (targetEnv === 'sandbox' || targetEnv === 'production' || targetEnv === 'simulator')) {
    resolvedTargetEnv = targetEnv;
  }

  try {
    const result = await performImportCertificateCheck({
      pinNo: cleanPin,
      targetEnv: resolvedTargetEnv,
      customKey: isAdmin && typeof consumerKey === 'string' ? consumerKey : undefined,
      customSecret: isAdmin && typeof consumerSecret === 'string' ? consumerSecret : undefined,
      req,
    });

    const apiKeyMeta = requestApiKeyMap.get(req);
    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const ok = Boolean(result.isValid);
    const taxpayerName = result.importCertificate_Dtls?.taxPayerName || undefined;
    const pinOut = result.importCertificate_Dtls?.pinNo || cleanPin;
    const certCount = result.importCertificate_Dtls?.importCertDtls?.length || 0;

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'import_certificate',
      input: cleanPin,
      status: ok ? 'VALID_83000' : `INVALID_${result.response_code || '83002'}`,
      detail: ok
        ? `${taxpayerName || 'Verified'} (${pinOut}) · ${certCount} import cert(s) [${resolvedTargetEnv}]`
        : `${result.response_message} (${result.response_code}) [${resolvedTargetEnv}]`,
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const impActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'import_certificate_check',
      title: isAdmin
        ? `Admin Import Certificate Test (${resolvedTargetEnv.toUpperCase()})`
        : apiKeyMeta
        ? 'API Import Certificate Check'
        : 'User Checked Import Certificate',
      message: `${impActorName} checked PIN ${cleanPin} → ${
        ok ? `${taxpayerName || 'Valid'} (${certCount} certs)` : result.response_message
      }`,
      actorName: impActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanPin,
      status: ok ? 'SUCCESS' : 'INVALID',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'import-certificate',
      input: cleanPin,
      success: ok,
      resultTitle: ok
        ? `${taxpayerName || 'Valid Import Certificate'} (${result.response_code})`
        : `Invalid Import Certificate (${result.response_code})`,
      resultDetail: ok
        ? `${certCount} import certificate(s) found${apiKeyMeta ? ` · via ${apiKeyMeta.label}` : ''}`
        : result.response_message,
      pin: pinOut,
      taxpayerName,
      status: result.response_status,
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();

    const { _diagnostics, ...publicResult } = result;
    return res.json({
      ...publicResult,
      ...(isAdmin ? { _diagnostics } : {}),
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('Import Certificate Check Error:', err.message);
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'import_certificate',
      input: cleanPin,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: `${err.message || 'Gateway error'} [${resolvedTargetEnv}]`,
      incrementAttempt: true,
    });
    await flushPersistence();
    return res.status(isMissingKeys ? 503 : 502).json({
      error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR',
      message: err.message || 'Error communicating with KRA Import Certificate server',
    });
  }
});

// Resolve credentials for KRA Know Tax Service Office / Station Checker (supports Sandbox & Production)
function getTaxStationCredentials(
  targetEnv: 'sandbox' | 'production',
  customKey?: string,
  customSecret?: string,
  req?: express.Request
): {
  key: string;
  secret: string;
  source: 'custom' | 'env-station' | 'env-sandbox' | 'env-pin' | 'default' | 'none';
} {
  const cleanedCustomKey = cleanEnvValue(customKey);
  const cleanedCustomSecret = cleanEnvValue(customSecret);
  if (cleanedCustomKey && cleanedCustomSecret) {
    return { key: cleanedCustomKey, secret: cleanedCustomSecret, source: 'custom' };
  }

  if (targetEnv === 'sandbox') {
    const sbxStationKey =
      cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_KEY) ||
      cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_KEY);
    const sbxStationSecret =
      cleanEnvValue(process.env.KRA_TAX_STATION_SANDBOX_CONSUMER_SECRET) ||
      cleanEnvValue(process.env.KRA_SANDBOX_STATION_CONSUMER_SECRET);
    if (sbxStationKey && sbxStationSecret) {
      return { key: sbxStationKey, secret: sbxStationSecret, source: 'env-sandbox' };
    }
    const sbxKey = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_KEY);
    const sbxSecret = cleanEnvValue(process.env.KRA_SANDBOX_CONSUMER_SECRET);
    if (sbxKey && sbxSecret) {
      return { key: sbxKey, secret: sbxSecret, source: 'env-sandbox' };
    }
  }

  const stationKey =
    cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_KEY) ||
    cleanEnvValue(process.env.KRA_STATION_CONSUMER_KEY);
  const stationSecret =
    cleanEnvValue(process.env.KRA_TAX_STATION_PROD_CONSUMER_SECRET) ||
    cleanEnvValue(process.env.KRA_STATION_CONSUMER_SECRET);
  if (stationKey && stationSecret) {
    return { key: stationKey, secret: stationSecret, source: 'env-station' };
  }

  const pinCreds = getKraCredentials('pin', req);
  if (pinCreds.key && pinCreds.secret) {
    return {
      key: pinCreds.key,
      secret: pinCreds.secret,
      source: pinCreds.isCustomEnv ? 'env-pin' : 'default',
    };
  }

  return { key: '', secret: '', source: 'none' };
}

async function performTaxStationCheck(opts: {
  kraPin: string;
  targetEnv: 'sandbox' | 'production' | 'simulator';
  customKey?: string;
  customSecret?: string;
  req?: express.Request;
}) {
  const cleanPin = opts.kraPin.trim().toUpperCase();
  const startedAt = Date.now();

  if (opts.targetEnv === 'simulator') {
    await new Promise((r) => setTimeout(r, 220));
    const simResult = generateDeterministicTaxStation(cleanPin);
    const isValid = simResult.ResponseCode === '84000' || simResult.Status === 'OK';
    return {
      ...simResult,
      isValid,
      _diagnostics: {
        targetEnv: 'simulator' as const,
        endpointUrl: 'local://kra-tax-station-simulator',
        tokenOrigin: 'local-simulator',
        credentialSource: 'simulator',
        httpStatus: 200,
        latencyMs: Date.now() - startedAt,
        rawResponse: simResult,
      },
    };
  }

  const baseOrigin =
    opts.targetEnv === 'sandbox'
      ? normalizeKraOrigin(process.env.KRA_SANDBOX_BASE_URL || 'https://sbx.kra.go.ke', 'https://sbx.kra.go.ke')
      : getKraApiBaseUrl();
  const endpointUrl = `${baseOrigin}/dtd/checker/v1/station`;

  const creds = getTaxStationCredentials(
    opts.targetEnv,
    opts.customKey,
    opts.customSecret,
    opts.req
  );

  if (!creds.key || !creds.secret) {
    const err = new Error(
      opts.targetEnv === 'sandbox'
        ? 'KRA Tax Station Sandbox keys required: KRA_TAX_STATION_SANDBOX_CONSUMER_KEY & KRA_TAX_STATION_SANDBOX_CONSUMER_SECRET (or paste temporary keys in the Admin tester).'
        : 'KRA Tax Station Production keys required: KRA_TAX_STATION_PROD_CONSUMER_KEY & KRA_TAX_STATION_PROD_CONSUMER_SECRET.'
    );
    (err as any).code = 'KRA_KEYS_REQUIRED';
    throw err;
  }

  let lastGatewayError: Error | null = null;
  const allowOwnerFallback = isOwnerDeploymentHost(opts.req) && creds.source !== 'custom';
  let useDefaultPair = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const activeKey = useDefaultPair ? DEFAULT_KEYS.PIN_KEY : creds.key;
    const activeSecret = useDefaultPair ? DEFAULT_KEYS.PIN_SECRET : creds.secret;
    const tokenRes = await fetchTokenForPair(baseOrigin, activeKey, activeSecret, attempt > 0);
    if (!tokenRes.token) {
      lastGatewayError = new Error(
        tokenRes.error || `Failed to generate KRA ${opts.targetEnv} OAuth Bearer token.`
      );
      if (
        allowOwnerFallback &&
        !useDefaultPair &&
        (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)
      ) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'KRA-PIN-Checker/1.4',
        Authorization: `Bearer ${tokenRes.token}`,
      },
      body: JSON.stringify({
        kraPin: cleanPin,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      if (response.status === 401 || response.status === 403) {
        lastGatewayError = new Error(
          `KRA ${opts.targetEnv} gateway rejected Bearer token (HTTP ${response.status}).`
        );
        continue;
      }
      throw new Error(`KRA ${opts.targetEnv} gateway returned non-JSON response (HTTP ${response.status}).`);
    }

    if (data?.fault?.faultstring) {
      lastGatewayError = new Error(`KRA gateway error: ${data.fault.faultstring}`);
      if (allowOwnerFallback && !useDefaultPair) {
        useDefaultPair = true;
        continue;
      }
      throw lastGatewayError;
    }

    const payload = data?.data || data?.response || data || {};
    const responseCode = String(
      payload.ResponseCode ??
        payload.responseCode ??
        payload.response_code ??
        payload.ErrorCode ??
        data?.ResponseCode ??
        data?.ErrorCode ??
        ''
    ).trim();
    const responseStatus = String(
      payload.Status ??
        payload.status ??
        payload.response_status ??
        (responseCode === '84000' ? 'OK' : responseCode ? 'NOK' : '')
    ).trim();
    const responseMessage = String(
      payload.Message ??
        payload.message ??
        payload.ErrorMessage ??
        payload.errorMessage ??
        payload.response_message ??
        data?.Message ??
        data?.ErrorMessage ??
        data?.message ??
        ''
    ).trim();

    if ((response.status === 401 || response.status === 403) && !responseCode && attempt === 0) {
      if (
        allowOwnerFallback &&
        !useDefaultPair &&
        (activeKey !== DEFAULT_KEYS.PIN_KEY || activeSecret !== DEFAULT_KEYS.PIN_SECRET)
      ) {
        useDefaultPair = true;
      }
      continue;
    }

    if ((response.status === 401 || response.status === 403 || response.status >= 500) && !responseCode) {
      const errDetail = responseMessage || data?.error || `HTTP ${response.status}`;
      throw new Error(`KRA ${opts.targetEnv} API gateway error (${response.status}): ${errDetail}`);
    }

    const stationObj =
      payload.STATIONDATA ||
      payload.stationData ||
      payload.StationData ||
      data?.STATIONDATA ||
      null;

    const normalizedStation = stationObj
      ? {
          kraPin: String(stationObj.kraPin || stationObj.KRAPIN || stationObj.pinNo || cleanPin).trim(),
          stationName: String(stationObj.stationName || stationObj.StationName || stationObj.station || '').trim(),
        }
      : null;

    const isValid =
      responseCode === '84000' || (responseStatus.toUpperCase() === 'OK' && responseCode !== '84002');
    const resolvedCode = responseCode || (isValid ? '84000' : response.ok ? '84002' : String(response.status));
    const resolvedStatus = responseStatus || (isValid ? 'OK' : 'NOK');
    const resolvedMessage =
      responseMessage ||
      (isValid ? 'Station Name is sent successfully' : 'Inactive / Wrong PIN');

    return {
      ResponseCode: resolvedCode,
      Message: resolvedMessage,
      Status: resolvedStatus,
      STATIONDATA: normalizedStation,
      kraPin: cleanPin,
      isValid,
      isSimulated: false,
      _diagnostics: {
        targetEnv: opts.targetEnv,
        endpointUrl,
        tokenOrigin: baseOrigin,
        credentialSource: useDefaultPair ? 'default-fallback' : creds.source,
        httpStatus: response.status,
        latencyMs: Date.now() - startedAt,
        rawResponse: data,
      },
    };
  }

  throw lastGatewayError || new Error(`Failed to query KRA Tax Station Checker (${opts.targetEnv}).`);
}

// KRA Know Tax Service Office / Station Checker (Admin-only pre-live testing until Admin enables Go Live)
app.post('/api/kra/tax-station', async (req, res) => {
  await ensureStoreHydrated(true);
  const {
    kraPin,
    pin,
    pin_no,
    mode = 'live',
    targetEnv,
    consumerKey,
    consumerSecret,
  } = req.body || {};

  const rawPin =
    typeof kraPin === 'string' && kraPin.trim()
      ? kraPin
      : typeof pin === 'string' && pin.trim()
      ? pin
      : typeof pin_no === 'string'
      ? pin_no
      : '';
  const cleanPin = rawPin.trim().toUpperCase();

  const authedUser = requireAuthenticatedUser(req, res, cleanPin);
  if (!authedUser) {
    await flushPersistence();
    return;
  }

  const isAdmin = !authedUser.isGuest && isAdminEmail(authedUser.email);
  const featureFlags = getFeatureFlags();

  if (!featureFlags.taxStationLive && !isAdmin) {
    return res.status(403).json({
      error: 'FEATURE_IN_ADMIN_TEST',
      message:
        'Tax Station Checker is currently in Administrator pre-live testing and will be enabled for all users once approved.',
    });
  }

  if (!cleanPin) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'KRA PIN number (kraPin) is required.',
    });
  }

  if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Enter a valid 11-character KRA PIN starting with A or P (e.g. A744610021G).',
    });
  }

  if (!requireCheckCredits(authedUser, res, req, cleanPin)) {
    await flushPersistence();
    return;
  }

  let resolvedTargetEnv: 'sandbox' | 'production' | 'simulator' = mode === 'sandbox' ? 'simulator' : 'production';
  if (isAdmin && (targetEnv === 'sandbox' || targetEnv === 'production' || targetEnv === 'simulator')) {
    resolvedTargetEnv = targetEnv;
  }

  try {
    const result = await performTaxStationCheck({
      kraPin: cleanPin,
      targetEnv: resolvedTargetEnv,
      customKey: isAdmin && typeof consumerKey === 'string' ? consumerKey : undefined,
      customSecret: isAdmin && typeof consumerSecret === 'string' ? consumerSecret : undefined,
      req,
    });

    const apiKeyMeta = requestApiKeyMap.get(req);
    let updatedUser = authedUser;
    if (!apiKeyMeta) {
      const deduction = consumeCheckCredit(authedUser.sub, 1);
      updatedUser = deduction.ok ? deduction.user : authedUser;
    }
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    if (!apiKeyMeta) {
      setSessionCookie(res, refreshedToken, req);
    }

    const ok = Boolean(result.isValid);
    const stationName = result.STATIONDATA?.stationName || undefined;
    const pinOut = result.STATIONDATA?.kraPin || cleanPin;

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: apiKeyMeta ? 'api_check' : 'tax_station',
      input: cleanPin,
      status: ok ? 'VALID_84000' : `INVALID_${result.ResponseCode || '84002'}`,
      detail: ok
        ? `${pinOut} → ${stationName || 'Station Verified'} [${resolvedTargetEnv}]`
        : `${result.Message} (${result.ResponseCode}) [${resolvedTargetEnv}]`,
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const stActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: apiKeyMeta ? 'api_check' : 'tax_station_check',
      title: isAdmin
        ? `Admin Tax Station Test (${resolvedTargetEnv.toUpperCase()})`
        : apiKeyMeta
        ? 'API Tax Station Check'
        : 'User Checked Tax Station',
      message: `${stActorName} checked PIN ${cleanPin} → ${
        ok ? stationName || 'Station found' : result.Message
      }`,
      actorName: stActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanPin,
      status: ok ? 'SUCCESS' : 'INVALID',
    });

    addUserActivityLog(updatedUser.sub, {
      mode: 'tax-station',
      input: cleanPin,
      success: ok,
      resultTitle: ok
        ? `${stationName || 'Tax Station Found'} (${result.ResponseCode})`
        : `Invalid / Inactive PIN (${result.ResponseCode})`,
      resultDetail: ok
        ? `KRA Tax Service Office: ${stationName || 'Verified'}${apiKeyMeta ? ` · via ${apiKeyMeta.label}` : ''}`
        : result.Message,
      pin: pinOut,
      taxpayerName: stationName ? `Tax Station: ${stationName}` : undefined,
      status: result.Status,
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();

    const { _diagnostics, ...publicResult } = result;
    return res.json({
      ...publicResult,
      ...(isAdmin ? { _diagnostics } : {}),
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    console.error('Tax Station Check Error:', err.message);
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    trackCustomerFromRequest(req, {
      user: authedUser,
      action: 'tax_station',
      input: cleanPin,
      status: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'ERROR',
      detail: `${err.message || 'Gateway error'} [${resolvedTargetEnv}]`,
      incrementAttempt: true,
    });
    await flushPersistence();
    return res.status(isMissingKeys ? 503 : 502).json({
      error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR',
      message: err.message || 'Error communicating with KRA Tax Station server',
    });
  }
});

// ==================================================
// KRA PIN Pocket (Max 10 Saved PINs per Account)
// ==================================================

app.get('/api/user/pocket', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) {
    await flushPersistence();
    return;
  }
  return res.json({
    pocket: getUserPinPocket(user.sub),
    maxPins: MAX_SAVED_PINS_IN_POCKET,
  });
});

app.post('/api/user/pocket', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) {
    await flushPersistence();
    return;
  }

  const {
    idNumber,
    taxpayerType = 'KE',
    mode = 'live',
    pin,
    name,
    status,
    obligations,
  } = req.body || {};

  // Case 1: Save already-verified PIN directly to pocket (no duplicate charge)
  if (typeof pin === 'string' && pin.trim()) {
    const cleanPin = pin.trim().toUpperCase();
    if (!/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid KRA PIN format.' });
    }
    const saved = savePinToUserPocket(user.sub, {
      pin: cleanPin,
      name: typeof name === 'string' && name.trim() ? name.trim() : 'Verified Taxpayer',
      idNumber: typeof idNumber === 'string' ? idNumber.trim() : '',
      taxpayerType,
      status: typeof status === 'string' && status.trim() ? status.trim() : 'Active',
      obligations: Array.isArray(obligations) ? obligations : undefined,
    });
    if (saved.ok === false) {
      return res.status(400).json({ error: 'POCKET_FULL', message: saved.error, pocket: saved.pocket });
    }
    await flushPersistence();
    return res.json({ ok: true, updated: saved.updated, pocket: saved.pocket, maxPins: MAX_SAVED_PINS_IN_POCKET });
  }

  // Case 2: User enters only National ID -> lookup KRA PIN & save into PIN Pocket
  if (!idNumber || typeof idNumber !== 'string' || !idNumber.trim()) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Enter your ID number to retrieve and save your KRA PIN.',
    });
  }

  const cleanId = idNumber.trim();
  const currentPocket = getUserPinPocket(user.sub);
  const existingById = currentPocket.find((item) => item.idNumber === cleanId && item.taxpayerType === taxpayerType);
  if (existingById) {
    return res.json({
      ok: true,
      alreadySaved: true,
      savedItem: existingById,
      pocket: currentPocket,
      maxPins: MAX_SAVED_PINS_IN_POCKET,
    });
  }

  if (currentPocket.length >= MAX_SAVED_PINS_IN_POCKET) {
    return res.status(400).json({
      error: 'POCKET_FULL',
      message: `Your KRA PIN Pocket is full (maximum ${MAX_SAVED_PINS_IN_POCKET} saved PINs). Remove an older PIN first.`,
      pocket: currentPocket,
    });
  }

  if (!requireCheckCredits(user, res, req, cleanId)) {
    await flushPersistence();
    return;
  }

  try {
    const result = (await performIdLookup(cleanId, taxpayerType, mode === 'sandbox' ? 'sandbox' : 'live', req)) as any;
    const deduction = consumeCheckCredit(user.sub, 1);
    const updatedUser = deduction.ok ? deduction.user : user;
    const updatedCredits = getUserCreditsSummary(updatedUser);
    const refreshedToken = issueUserSessionToken(updatedUser);
    setSessionCookie(res, refreshedToken, req);

    if (result.ErrorCode || result.ErrorMessage || !result.TaxpayerPIN) {
      trackCustomerFromRequest(req, {
        user: updatedUser,
        action: 'pocket',
        input: cleanId,
        status: 'FAILED',
        detail: result.ErrorMessage || 'PIN not found for ID',
        incrementAttempt: true,
        incrementCompleted: true,
      });
      await flushPersistence();
      return res.status(404).json({
        error: 'PIN_NOT_FOUND',
        message: result.ErrorMessage || 'No KRA PIN was found for that ID number.',
        _credits: updatedCredits,
        _sessionToken: refreshedToken,
      });
    }

    const saveResult = savePinToUserPocket(user.sub, {
      pin: result.TaxpayerPIN,
      name: result.TaxpayerName || 'Verified Taxpayer',
      idNumber: result.TaxpayerID || cleanId,
      taxpayerType,
      status: result.Status || 'Active',
    });

    if (saveResult.ok === false) {
      return res.status(400).json({ error: 'POCKET_FULL', message: saveResult.error, pocket: saveResult.pocket });
    }

    trackCustomerFromRequest(req, {
      user: updatedUser,
      action: 'pocket',
      input: cleanId,
      status: 'SUCCESS',
      detail: `Saved to Pocket: ${result.TaxpayerPIN} · ${result.TaxpayerName || 'Taxpayer'}`,
      incrementAttempt: true,
      incrementCompleted: true,
    });

    const pkActorName = formatActorDisplayName(updatedUser.name, 'Customer', updatedUser.email);
    recordAdminNotification({
      type: 'pocket_check',
      title: 'User Checked PIN for Pocket',
      message: `${pkActorName} retrieved ID ${cleanId} → ${result.TaxpayerPIN}`,
      actorName: pkActorName,
      actorEmail: updatedUser.email,
      actorSub: updatedUser.sub,
      input: cleanId,
      status: 'SUCCESS',
    });

    addUserActivityLog(user.sub, {
      mode: 'pocket',
      input: cleanId,
      taxpayerType,
      success: true,
      resultTitle: `Saved to Pocket: ${result.TaxpayerPIN}`,
      resultDetail: `${result.TaxpayerName || 'Taxpayer'}`,
      pin: result.TaxpayerPIN,
      taxpayerName: result.TaxpayerName,
      status: result.Status || 'Active',
      timestamp: formatNairobiFullTimestamp(),
    });

    await flushPersistence();
    return res.json({
      ok: true,
      savedItem: saveResult.pocket.find((i) => i.pin === result.TaxpayerPIN.toUpperCase()),
      pocket: saveResult.pocket,
      maxPins: MAX_SAVED_PINS_IN_POCKET,
      _credits: updatedCredits,
      _sessionToken: refreshedToken,
    });
  } catch (err: any) {
    const isMissingKeys = err?.code === 'KRA_KEYS_REQUIRED';
    return res.status(isMissingKeys ? 503 : 502).json({
      error: isMissingKeys ? 'KRA_KEYS_REQUIRED' : 'KRA_GATEWAY_ERROR',
      message: err.message || 'Error retrieving KRA PIN for pocket.',
    });
  }
});

app.post('/api/user/pocket/sync', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
  const merged = mergeUserPinPocket(user.sub, incoming);
  await flushPersistence();
  return res.json({ pocket: merged, maxPins: MAX_SAVED_PINS_IN_POCKET });
});

app.delete('/api/user/pocket/:pin', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  const next = removePinFromUserPocket(user.sub, req.params.pin || '');
  await flushPersistence();
  return res.json({ ok: true, pocket: next, maxPins: MAX_SAVED_PINS_IN_POCKET });
});

// ==================================================
// Account-Synced Activity Log Endpoints
// ==================================================

app.get('/api/user/activity', async (req, res) => {
  await ensureStoreHydrated(true);
  const user = requireAuthenticatedUser(req, res);
  if (!user) {
    await flushPersistence();
    return;
  }
  return res.json({ logs: getUserActivityLogs(user.sub) });
});

app.post('/api/user/activity', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  const body = req.body || {};
  if (!body.input) {
    return res.status(400).json({ error: 'Activity input is required.' });
  }
  const logs = addUserActivityLog(user.sub, {
    id: body.id,
    mode: body.mode || 'id',
    input: String(body.input),
    taxpayerType: body.taxpayerType,
    success: Boolean(body.success),
    resultTitle: body.resultTitle,
    resultDetail: body.resultDetail,
    pin: body.pin,
    taxpayerName: body.taxpayerName,
    status: body.status,
    obligations: Array.isArray(body.obligations) ? body.obligations : undefined,
    timestamp: body.timestamp,
    createdAt: body.createdAt,
  });
  trackCustomerFromRequest(req, {
    user,
    action: body.mode || 'id',
    input: String(body.input),
    status: body.success ? 'SUCCESS' : 'FAILED',
    detail: body.resultDetail || body.resultTitle || 'User check logged',
    incrementAttempt: false,
    incrementCompleted: false,
  });
  await flushPersistence();
  return res.json({ ok: true, logs });
});

app.post('/api/user/activity/sync', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;
  const incoming = Array.isArray(req.body?.logs) ? req.body.logs : [];
  const logs = mergeUserActivityLogs(user.sub, incoming);
  await flushPersistence();
  return res.json({ logs });
});

app.delete('/api/user/activity', async (req, res) => {
  await ensureStoreHydrated();
  const user = requireAuthenticatedUser(req, res);
  if (!user) return;

  // Permanent audit log protection: regular users cannot erase permanent audit records.
  if (isAdminEmail(user.email)) {
    clearAdminLogs('userLogs');
    await flushPersistence();
    return res.json({ ok: true, logs: [] });
  }

  return res.status(403).json({
    error: 'PERMANENT_AUDIT_LOG',
    message:
      'Audit logs are permanently retained for Kenya Data Protection Act compliance and security unless deleted by the System Administrator.',
    logs: getUserActivityLogs(user.sub),
  });
});

// Return clean JSON 404 for unknown API endpoints instead of HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'API endpoint not found.' });
});

// Global JSON error guard for Express routes (prevents HTML 500 crashes on Vercel)
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', req.path, err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({
    error: 'INTERNAL_ERROR',
    message: err?.message || 'Unexpected server error.',
  });
});

export default app;
