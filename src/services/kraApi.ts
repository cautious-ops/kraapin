import {
  TaxpayerType,
  IdLookupResult,
  PinVerifyResult,
  VatExemptionResult,
  VatExemptionTargetEnv,
  ImportCertificateResult,
  TaxStationResult,
  ApiSettings,
  CreditsSummary,
} from '../types';
import { getAuthHeaders, setStoredSessionToken, setStoredUserSnapshot } from './authAndBilling';

const SETTINGS_KEY = 'kra_pin_checker_settings';

export class KraAuthRequiredError extends Error {
  code = 'AUTH_REQUIRED' as const;
  constructor(
    message = 'Please login and purchase from KSh 50 to unlock 10 free checks (new accounts), or top up from KSh 20 (2 checks) via M-Pesa.'
  ) {
    super(message);
    this.name = 'KraAuthRequiredError';
  }
}

export class KraPaymentRequiredError extends Error {
  code = 'PAYMENT_REQUIRED' as const;
  credits?: CreditsSummary;
  constructor(
    message = 'Your checks are used up. Top up from KSh 20 (2 checks) via M-Pesa — first purchase from KSh 50 unlocks +10 free checks for new accounts.',
    credits?: CreditsSummary
  ) {
    super(message);
    this.name = 'KraPaymentRequiredError';
    this.credits = credits;
  }
}

export class KraBlockedError extends Error {
  code = 'USER_BLOCKED' as const;
  constructor(
    message = 'Your account has been suspended by the administrator.'
  ) {
    super(message);
    this.name = 'KraBlockedError';
  }
}

const getCurrentHostname = () =>
  typeof window !== 'undefined' && window.location?.hostname
    ? window.location.hostname
    : 'krachecker.mwashcyber.co.ke';

export const DEFAULT_API_SETTINGS: ApiSettings = {
  mode: 'live',
  domain: getCurrentHostname(),
  appUrl: '',
  idConsumerKey: '',
  idConsumerSecret: '',
  pinConsumerKey: '',
  pinConsumerSecret: '',
};

export function getStoredApiSettings(): ApiSettings {
  try {
    const data = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem('openkra_api_settings');
    if (data) {
      const parsed = JSON.parse(data);
      return {
        ...DEFAULT_API_SETTINGS,
        mode: parsed.mode === 'sandbox' ? 'sandbox' : 'live',
        domain: parsed.domain || getCurrentHostname(),
        appUrl: parsed.appUrl || '',
      };
    }
  } catch (e) {
    console.error('Failed to load settings from localStorage', e);
  }
  return {
    ...DEFAULT_API_SETTINGS,
    domain: getCurrentHostname(),
  };
}

export function saveApiSettings(settings: ApiSettings): void {
  try {
    const sanitized: ApiSettings = {
      ...DEFAULT_API_SETTINGS,
      mode: settings.mode === 'sandbox' ? 'sandbox' : 'live',
      domain: settings.domain,
      appUrl: settings.appUrl,
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
  } catch (e) {
    console.error('Failed to save settings to localStorage', e);
  }
}

async function handleApiResponse<T extends { _sessionToken?: string }>(response: Response): Promise<T> {
  const rawText = await response.text().catch(() => '');
  let data: any = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {};
    }
  }

  if (data._sessionToken) {
    setStoredSessionToken(data._sessionToken);
  }

  if (response.status === 401 || data.error === 'AUTH_REQUIRED') {
    throw new KraAuthRequiredError(data.message);
  }

  if (response.status === 403 && (data.error === 'USER_BLOCKED' || data.blocked)) {
    setStoredSessionToken(null);
    setStoredUserSnapshot(null, null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('kra-user-blocked', {
          detail: { message: data.message || 'Your account has been suspended by the administrator.' },
        })
      );
    }
    throw new KraBlockedError(data.message);
  }

  if (response.status === 402 || data.error === 'PAYMENT_REQUIRED') {
    throw new KraPaymentRequiredError(data.message, data.credits);
  }

  if (!response.ok) {
    const cleanTextFallback =
      rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 180) : '';
    throw new Error(
      data.message ||
        data.error ||
        cleanTextFallback ||
        `Server responded with status ${response.status}`
    );
  }

  if (data.error) {
    throw new Error(data.message || data.error);
  }

  return data as T;
}

export async function lookupIdToPin(
  idNumber: string,
  taxpayerType: TaxpayerType = 'KE',
  settings?: ApiSettings,
  signal?: AbortSignal
): Promise<IdLookupResult> {
  const currentSettings = settings || getStoredApiSettings();

  const response = await fetch('/api/kra/id-lookup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    signal,
    body: JSON.stringify({
      idNumber: idNumber.trim(),
      taxpayerType,
      mode: currentSettings.mode,
    }),
  });

  return handleApiResponse<IdLookupResult>(response);
}

export async function verifyKraPin(
  pin: string,
  settings?: ApiSettings,
  signal?: AbortSignal
): Promise<PinVerifyResult> {
  const currentSettings = settings || getStoredApiSettings();
  const cleanPin = pin.trim().toUpperCase();

  const response = await fetch('/api/kra/pin-verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    signal,
    body: JSON.stringify({
      pin: cleanPin,
      mode: currentSettings.mode,
    }),
  });

  return handleApiResponse<PinVerifyResult>(response);
}

export async function checkKraObligations(
  pin: string,
  settings?: ApiSettings
): Promise<PinVerifyResult> {
  const currentSettings = settings || getStoredApiSettings();
  const cleanPin = pin.trim().toUpperCase();

  const response = await fetch('/api/kra/obligations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      pin: cleanPin,
      mode: currentSettings.mode,
    }),
  });

  return handleApiResponse<PinVerifyResult>(response);
}

export async function checkVatExemption(
  certificateNo: string,
  options?: {
    settings?: ApiSettings;
    targetEnv?: VatExemptionTargetEnv;
    consumerKey?: string;
    consumerSecret?: string;
  }
): Promise<VatExemptionResult> {
  const currentSettings = options?.settings || getStoredApiSettings();
  const cleanCert = certificateNo.trim().toUpperCase();

  const body: Record<string, any> = {
    VatExemptionCertificateNo: cleanCert,
    mode: currentSettings.mode,
  };
  if (options?.targetEnv) {
    body.targetEnv = options.targetEnv;
  }
  if (options?.consumerKey?.trim() && options?.consumerSecret?.trim()) {
    body.consumerKey = options.consumerKey.trim();
    body.consumerSecret = options.consumerSecret.trim();
  }

  const response = await fetch('/api/kra/vat-exemption', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  return handleApiResponse<VatExemptionResult>(response);
}

export async function checkImportCertificate(
  pinNo: string,
  options?: {
    settings?: ApiSettings;
    targetEnv?: VatExemptionTargetEnv;
    consumerKey?: string;
    consumerSecret?: string;
  }
): Promise<ImportCertificateResult> {
  const currentSettings = options?.settings || getStoredApiSettings();
  const cleanPin = pinNo.trim().toUpperCase();

  const body: Record<string, any> = {
    pin_no: cleanPin,
    mode: currentSettings.mode,
  };
  if (options?.targetEnv) {
    body.targetEnv = options.targetEnv;
  }
  if (options?.consumerKey?.trim() && options?.consumerSecret?.trim()) {
    body.consumerKey = options.consumerKey.trim();
    body.consumerSecret = options.consumerSecret.trim();
  }

  const response = await fetch('/api/kra/import-certificate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  return handleApiResponse<ImportCertificateResult>(response);
}

export async function checkTaxStation(
  kraPin: string,
  options?: {
    settings?: ApiSettings;
    targetEnv?: VatExemptionTargetEnv;
    consumerKey?: string;
    consumerSecret?: string;
  }
): Promise<TaxStationResult> {
  const currentSettings = options?.settings || getStoredApiSettings();
  const cleanPin = kraPin.trim().toUpperCase();

  const body: Record<string, any> = {
    kraPin: cleanPin,
    mode: currentSettings.mode,
  };
  if (options?.targetEnv) {
    body.targetEnv = options.targetEnv;
  }
  if (options?.consumerKey?.trim() && options?.consumerSecret?.trim()) {
    body.consumerKey = options.consumerKey.trim();
    body.consumerSecret = options.consumerSecret.trim();
  }

  const response = await fetch('/api/kra/tax-station', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  return handleApiResponse<TaxStationResult>(response);
}
