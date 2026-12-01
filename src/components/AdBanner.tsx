import React, { useEffect, useRef } from 'react';

interface AdBannerProps {
  clientId?: string | null;
  slotId?: string;
  format?: 'auto' | 'horizontal' | 'rectangle';
  label?: string;
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const DEFAULT_ADSENSE_CLIENT_ID = 'ca-pub-4696915371021515';

export const AdBanner: React.FC<AdBannerProps> = ({
  clientId,
  slotId,
  format = 'auto',
  label = 'Sponsored',
  className = '',
}) => {
  const effectiveClientId =
    (clientId || import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_ADSENSE_CLIENT_ID).trim() || null;

  // Only render a manual <ins data-ad-slot="..."> unit when a real slot ID is provided.
  // Without a slot ID, Google AdSense Auto Ads (loaded via the <script> tag in index.html)
  // handles ad placement automatically without generating blank invalid-slot frames.
  const effectiveSlotId = (slotId || import.meta.env.VITE_ADSENSE_SLOT_ID || '').trim();
  const hasRealSlot = /^\d{6,}$/.test(effectiveSlotId);

  const pushedRef = useRef(false);

  useEffect(() => {
    if (!effectiveClientId) return;

    const existingScript = document.querySelector(
      `script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]`
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
        effectiveClientId
      )}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    if (hasRealSlot && !pushedRef.current) {
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore AdSense push timing before ad script loads
      }
    }
  }, [effectiveClientId, hasRealSlot]);

  if (!effectiveClientId || !hasRealSlot) {
    // Auto Ads script in <head> manages automatic ad placement on the verified domain
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 overflow-hidden text-center ${className}`}
    >
      <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mb-1">
        {label}
      </div>
      <ins
        className="adsbygoogle block w-full min-h-[60px]"
        style={{ display: 'block' }}
        data-ad-client={effectiveClientId}
        data-ad-slot={effectiveSlotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  );
};
