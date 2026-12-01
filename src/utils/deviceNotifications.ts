export type DevicePlatform = 'ios' | 'android' | 'pc';

const DEVICE_ALERTS_PREF_KEY = 'kra_device_alerts';
const LEGACY_ADMIN_ALERTS_KEY = 'kra_admin_desktop_alerts';

export function detectDevicePlatform(): DevicePlatform {
  if (typeof window === 'undefined') return 'pc';
  const ua = window.navigator.userAgent.toLowerCase();
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  return 'pc';
}

export function isInstalledStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isDeviceNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof Notification !== 'undefined' ||
    ('serviceWorker' in navigator && 'PushManager' in window)
  );
}

export function needsIOSHomeScreenForNotifications(): boolean {
  return (
    detectDevicePlatform() === 'ios' &&
    !isInstalledStandaloneApp() &&
    typeof Notification === 'undefined'
  );
}

export function isDeviceAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const perm = getNotificationPermission();
  if (perm !== 'granted') return false;
  try {
    const pref = localStorage.getItem(DEVICE_ALERTS_PREF_KEY);
    if (pref === '0') return false;
    if (pref === '1') return true;
    const legacy = localStorage.getItem(LEGACY_ADMIN_ALERTS_KEY);
    if (legacy === '0') return false;
    // If browser permission is granted and user never explicitly muted alerts, default ON
    return true;
  } catch {
    return true;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function syncPushSubscriptionWithServer(options?: {
  token?: string | null;
  installed?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (getNotificationPermission() !== 'granted') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;

  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (!reg || !reg.pushManager) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyRes = await fetch('/api/notifications/vapid-public-key');
      if (!keyRes.ok) return false;
      const keyJson = (await keyRes.json()) as { publicKey?: string };
      if (!keyJson?.publicKey) return false;

      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey) as BufferSource,
      });
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    const res = await fetch('/api/notifications/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        subscription: sub.toJSON(),
        platform: detectDevicePlatform(),
        installed: options?.installed ?? isInstalledStandaloneApp(),
      }),
    });

    return res.ok;
  } catch {
    return false;
  }
}

export async function enableDeviceNotifications(options?: {
  token?: string | null;
  installed?: boolean;
}): Promise<{
  ok: boolean;
  reason?: 'unsupported' | 'ios_install_required' | 'denied' | 'dismissed';
}> {
  if (needsIOSHomeScreenForNotifications()) {
    return { ok: false, reason: 'ios_install_required' };
  }
  if (typeof Notification === 'undefined') {
    return { ok: false, reason: 'unsupported' };
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }

  if (perm === 'denied') {
    return { ok: false, reason: 'denied' };
  }
  if (perm !== 'granted') {
    return { ok: false, reason: 'dismissed' };
  }

  try {
    localStorage.setItem(DEVICE_ALERTS_PREF_KEY, '1');
    localStorage.setItem(LEGACY_ADMIN_ALERTS_KEY, '1');
  } catch {
    // Ignore storage error
  }

  await syncPushSubscriptionWithServer(options);
  return { ok: true };
}

export async function disableDeviceNotifications(): Promise<void> {
  try {
    localStorage.setItem(DEVICE_ALERTS_PREF_KEY, '0');
    localStorage.setItem(LEGACY_ADMIN_ALERTS_KEY, '0');
  } catch {
    // Ignore storage error
  }

  try {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        await fetch('/api/notifications/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
    }
  } catch {
    // Ignore unsubscribe errors
  }
}

/**
 * Displays a native OS notification on iOS (16.4+ installed PWA), Android (installed PWA & Chrome),
 * and PC (Windows/macOS/Linux) by preferring ServiceWorkerRegistration.showNotification().
 */
export async function sendDeviceNotification(params: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!isDeviceAlertsEnabled()) return false;

  const notificationOptions: NotificationOptions = {
    body: params.body,
    icon: '/kra-icon-192-v2.png',
    badge: '/kra-icon-192-v2.png',
    tag: params.tag || `kra-${Date.now()}`,
    data: { url: params.url || '/' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, notificationOptions);
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below on desktop browsers
  }

  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const targetUrl = params.url || '/';
      const notif = new Notification(params.title, {
        body: params.body,
        icon: '/kra-icon-192-v2.png',
        tag: notificationOptions.tag,
        data: { url: targetUrl },
      });
      notif.onclick = () => {
        try {
          window.focus();
          window.dispatchEvent(
            new CustomEvent('kra-notification-click', { detail: { url: targetUrl } })
          );
        } catch {
          // Ignore focus errors
        }
        notif.close();
      };
      return true;
    }
  } catch {
    // Some mobile browsers forbid direct new Notification(); handled gracefully
  }

  return false;
}
