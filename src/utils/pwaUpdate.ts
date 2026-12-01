const SW_RELOAD_GUARD_KEY = 'kra_sw_reloaded_at';
const BUILD_RELOAD_GUARD_KEY = 'kra_build_reloaded_id';

let activeRegistration: ServiceWorkerRegistration | null = null;
let updateRegistered = false;
let reloading = false;
let versionCheckInFlight: Promise<boolean> | null = null;

function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';
}

function replaceWithCacheBust(force = false, targetBuildId?: string): void {
  if (reloading || typeof window === 'undefined') return;
  const effectiveBuildId = targetBuildId || `r-${Date.now().toString(36)}`;

  if (!force) {
    try {
      const now = Date.now();
      const last = Number(sessionStorage.getItem(SW_RELOAD_GUARD_KEY) || 0);
      const lastBuild = sessionStorage.getItem(BUILD_RELOAD_GUARD_KEY) || '';
      if (targetBuildId && lastBuild === targetBuildId && now - last < 60000) {
        return;
      }
      if (!targetBuildId && now - last < 15000) {
        return;
      }
      sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(now));
      if (targetBuildId) {
        sessionStorage.setItem(BUILD_RELOAD_GUARD_KEY, targetBuildId);
      }
    } catch {
      // Ignore sessionStorage restrictions
    }
  }

  reloading = true;
  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_v', effectiveBuildId);
    window.location.replace(nextUrl.toString());
  } catch {
    window.location.reload();
  }
}

async function clearServiceWorkersAndCaches(unregisterAll = false): Promise<void> {
  if (unregisterAll) {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
    } catch {
      // Ignore SW cleanup failures
    }
  }
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
    }
  } catch {
    // Ignore CacheStorage cleanup failures
  }
}

export async function checkDeployedBuildVersion(autoReloadOnMismatch = true): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const currentBuildId = getCurrentBuildId();
  if (!currentBuildId) return false;

  if (versionCheckInFlight) return versionCheckInFlight;

  versionCheckInFlight = (async () => {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return false;

      const data = (await res.json().catch(() => null)) as { buildId?: string } | null;
      const remoteBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
      if (!remoteBuildId || remoteBuildId === currentBuildId) {
        return false;
      }

      if (autoReloadOnMismatch) {
        window.dispatchEvent(new Event('kra-sw-update-available'));
        await clearServiceWorkersAndCaches(true);
        replaceWithCacheBust(false, remoteBuildId);
      }
      return true;
    } catch {
      return false;
    } finally {
      versionCheckInFlight = null;
    }
  })();

  return versionCheckInFlight;
}

export function initAppServiceWorker(): void {
  if (updateRegistered || typeof window === 'undefined') {
    return;
  }
  updateRegistered = true;

  // Clean up any leftover cache-busting param cleanly if inline script didn't already
  try {
    if (window.location.search.includes('_v=')) {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('_v');
      window.history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
    }
  } catch {
    // Ignore URL cleanup errors
  }

  // Always verify the live deployed build on every single page load
  void checkDeployedBuildVersion(true);

  if (!('serviceWorker' in navigator)) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void checkDeployedBuildVersion(true);
      }
    });
    window.addEventListener('focus', () => void checkDeployedBuildVersion(true));
    window.addEventListener('online', () => void checkDeployedBuildVersion(true));
    window.addEventListener('pageshow', () => void checkDeployedBuildVersion(true));
    window.setInterval(() => void checkDeployedBuildVersion(true), 60 * 1000);
    return;
  }

  const hadController = Boolean(navigator.serviceWorker.controller);
  const currentBuildId = getCurrentBuildId();

  const checkRegUpdate = () => {
    void checkDeployedBuildVersion(true);
    if (activeRegistration) {
      void activeRegistration.update().catch(() => {});
    } else {
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg) return;
          activeRegistration = reg;
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          return reg.update().catch(() => {});
        })
        .catch(() => {});
    }
  };

  navigator.serviceWorker.addEventListener('message', (event) => {
    const msg = event?.data;
    if (msg?.type === 'KRA_SW_ACTIVATED') {
      const swBuildId = typeof msg.buildId === 'string' ? msg.buildId.trim() : '';
      if (swBuildId && currentBuildId && swBuildId !== currentBuildId) {
        window.dispatchEvent(new Event('kra-sw-update-available'));
        void clearServiceWorkersAndCaches(false).finally(() => {
          replaceWithCacheBust(false, swBuildId);
        });
      }
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    window.dispatchEvent(new Event('kra-sw-update-available'));
    void checkDeployedBuildVersion(true).then((reloaded) => {
      if (!reloaded) {
        void clearServiceWorkersAndCaches(false).finally(() => {
          replaceWithCacheBust(false);
        });
      }
    });
  });

  // Register SW with updateViaCache: 'none' so browsers never serve stale /sw.js from HTTP cache
  void navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((registration) => {
      activeRegistration = registration;
      if (registration.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new Event('kra-sw-update-available'));
            installing.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });
      void registration.update().catch(() => {});
    })
    .catch(() => {});

  // Re-check for newer deployments whenever a tab/PWA opens, resumes, restores from bfcache, or reconnects
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkRegUpdate();
    }
  });
  window.addEventListener('online', checkRegUpdate);
  window.addEventListener('focus', checkRegUpdate);
  window.addEventListener('pageshow', checkRegUpdate);
  window.setInterval(checkRegUpdate, 60 * 1000);
}

export async function refreshInstalledApp(
  clearCaches = true
): Promise<'reloading' | 'up_to_date' | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';

  try {
    const hasNewBuild = await checkDeployedBuildVersion(true);
    if (hasNewBuild) return 'reloading';

    if ('serviceWorker' in navigator) {
      const reg = activeRegistration || (await navigator.serviceWorker.getRegistration());
      if (reg) {
        activeRegistration = reg;
        await reg.update().catch(() => {});

        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(() => replaceWithCacheBust(true), 200);
          return 'reloading';
        }
      }
    }

    if (clearCaches) {
      await clearServiceWorkersAndCaches(true);
      replaceWithCacheBust(true);
      return 'reloading';
    }

    return 'up_to_date';
  } catch {
    if (clearCaches) {
      replaceWithCacheBust(true);
      return 'reloading';
    }
    return 'up_to_date';
  }
}
