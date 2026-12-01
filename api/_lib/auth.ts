import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import type { Request, Response } from 'express';

dotenv.config();

const SESSION_COOKIE_NAME = 'kra_checker_session';
const LEGACY_SESSION_COOKIE_NAME = 'openkra_session';
// Keep app login active until explicit user logout (overriding shorter Auth0 session lifetimes)
const SESSION_TTL_MS = 10 * 365 * 24 * 60 * 60 * 1000; // 10 years (sliding-renewed on activity)
const COOKIE_MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000; // Browser maximum 400 days (renewed on every session check)
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

let cachedSigningSecret: string | null = null;

function getSigningSecret(): string {
  if (cachedSigningSecret) return cachedSigningSecret;

  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    cachedSigningSecret = process.env.SESSION_SECRET.trim();
    return cachedSigningSecret;
  }

  // On Vercel or serverless environments, avoid writing to read-only process.cwd()/data
  // and derive a deterministic secret across all cold starts from configured server env vars.
  if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const dataDir = path.join(process.cwd(), 'data');
    const secretFile = path.join(dataDir, '.session-secret');
    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      if (fs.existsSync(secretFile)) {
        const existing = fs.readFileSync(secretFile, 'utf8').trim();
        if (existing.length >= 32) {
          cachedSigningSecret = existing;
          return cachedSigningSecret;
        }
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretFile, generated, 'utf8');
      cachedSigningSecret = generated;
      return cachedSigningSecret;
    } catch {
      // Fall through to deterministic env-derived secret
    }
  }

  const entropy = [
    process.env.LOGIN_CLIENT_SECRET || process.env.AUTH0_CLIENT_SECRET,
    process.env.PAYSTACK_SECRET_KEY,
    process.env.KRA_ID_CONSUMER_SECRET,
    process.env.KRA_PIN_CONSUMER_SECRET,
    process.env.VERCEL_PROJECT_ID,
    process.env.APP_DOMAIN,
    'kra-pin-checker-signing-fallback-v1',
  ]
    .filter(Boolean)
    .join('|');

  cachedSigningSecret = crypto.createHash('sha256').update(entropy).digest('hex');
  return cachedSigningSecret;
}

export interface SessionPayload {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  isGuest?: boolean;
  freeChecksRemaining?: number;
  paidChecksRemaining?: number;
  totalChecksUsed?: number;
  creditedRefs?: string[];
  updatedAt?: string;
  iat: number;
  exp: number;
}

export interface SessionTokenInput {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  isGuest?: boolean;
  freeChecksRemaining?: number;
  paidChecksRemaining?: number;
  totalChecksUsed?: number;
  creditedRefs?: string[];
  updatedAt?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function signEncoded(encodedPayload: string): string {
  return base64UrlEncode(
    crypto.createHmac('sha256', getSigningSecret()).update(encodedPayload).digest()
  );
}

function verifySignature(encodedPayload: string, signature: string): boolean {
  const expectedSig = signEncoded(encodedPayload);
  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export function createSessionToken(input: SessionTokenInput): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: input.sub,
    email: input.email,
    name: input.name,
    picture: input.picture,
    isGuest: input.isGuest,
    freeChecksRemaining: input.freeChecksRemaining,
    paidChecksRemaining: input.paidChecksRemaining,
    totalChecksUsed: input.totalChecksUsed,
    creditedRefs: input.creditedRefs?.slice(-20),
    updatedAt: input.updatedAt,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signEncoded(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  if (!verifySignature(encodedPayload, signature)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(getSigningSecret()).digest();
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
  return { codeVerifier, codeChallenge };
}

export function createOAuthStateToken(
  redirectUri: string,
  codeVerifier?: string,
  guestSub?: string
): string {
  const payload = {
    redirectUri,
    codeVerifier,
    guestSub: guestSub && guestSub.startsWith('guest:') ? guestSub : undefined,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2.${base64UrlEncode(iv)}.${base64UrlEncode(tag)}.${base64UrlEncode(encrypted)}`;
}

export function verifyOAuthStateToken(
  state: string | undefined | null
): { redirectUri: string; codeVerifier?: string; guestSub?: string } | null {
  if (!state || typeof state !== 'string') return null;

  const parts = state.split('.');
  if (parts.length === 4 && parts[0] === 'v2') {
    try {
      const decodePart = (str: string) => {
        const padded = str + '='.repeat((4 - (str.length % 4)) % 4);
        return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
      };
      const iv = decodePart(parts[1]);
      const tag = decodePart(parts[2]);
      const encrypted = decodePart(parts[3]);
      const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      const parsed = JSON.parse(plaintext) as {
        redirectUri?: string;
        codeVerifier?: string;
        guestSub?: string;
        exp?: number;
      };
      if (!parsed.redirectUri || !parsed.exp || Date.now() > parsed.exp) {
        return null;
      }
      return {
        redirectUri: parsed.redirectUri,
        codeVerifier: parsed.codeVerifier,
        guestSub: parsed.guestSub && parsed.guestSub.startsWith('guest:') ? parsed.guestSub : undefined,
      };
    } catch {
      return null;
    }
  }

  // Backward-compatible v1 HMAC state token
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!verifySignature(encoded, sig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as {
      redirectUri?: string;
      exp?: number;
    };
    if (!parsed.redirectUri || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { redirectUri: parsed.redirectUri };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function getConfiguredDeveloperKeys(): string[] {
  const raw = [
    process.env.DEVELOPER_API_KEYS,
    process.env.EXTERNAL_API_KEY,
    process.env.KRA_DEVELOPER_API_KEY,
  ]
    .filter(Boolean)
    .join(',');
  return raw
    .split(',')
    .map((k) => k.trim().replace(/^['"`]+|['"`]+$/g, ''))
    .filter((k) => k.length >= 12);
}

export function extractDeveloperApiKeyFromRequest(req: Request): string | null {
  const configured = getConfiguredDeveloperKeys();
  if (configured.length === 0) return null;

  const headerApiKey =
    (req.headers['x-api-key'] as string | undefined)?.trim() ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '');

  if (!headerApiKey || headerApiKey.includes('.')) {
    return null;
  }

  const candidateBuf = Buffer.from(headerApiKey);
  for (const validKey of configured) {
    const validBuf = Buffer.from(validKey);
    if (candidateBuf.length === validBuf.length && crypto.timingSafeEqual(candidateBuf, validBuf)) {
      return validKey;
    }
  }
  return null;
}

export function extractSessionFromRequest(req: Request): SessionPayload | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || cookies[LEGACY_SESSION_COOKIE_NAME];
  if (cookieToken) {
    return verifySessionToken(cookieToken);
  }

  return null;
}

export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const isHttps = Boolean(
    req
      ? req.secure ||
          (req.headers['x-forwarded-proto'] as string | undefined)?.includes('https') ||
          process.env.VERCEL
      : true
  );
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    maxAge: COOKIE_MAX_AGE_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const isHttps = Boolean(
    req
      ? req.secure ||
          (req.headers['x-forwarded-proto'] as string | undefined)?.includes('https') ||
          process.env.VERCEL
      : true
  );
  const opts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
  res.clearCookie(SESSION_COOKIE_NAME, opts);
  res.clearCookie(LEGACY_SESSION_COOKIE_NAME, opts);
}
