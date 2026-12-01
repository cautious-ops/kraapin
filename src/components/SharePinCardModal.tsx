import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import {
  GeneratedPinCard,
  KraPinCardData,
  generateKraPinCardJpg,
} from '../utils/pinCardGenerator';
import type { SmartToastItem } from './SmartToast';
import { triggerPinCopiedOrderPopup } from './PostCopyServicesPopup';

interface SharePinCardModalProps {
  data: KraPinCardData | null;
  onClose: () => void;
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
}

export const SharePinCardModal: React.FC<SharePinCardModalProps> = ({
  data,
  onClose,
  onNotify,
}) => {
  const [card, setCard] = useState<GeneratedPinCard | null>(null);
  const [generating, setGenerating] = useState<boolean>(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [sharing, setSharing] = useState<boolean>(false);
  const [copiedPin, setCopiedPin] = useState<boolean>(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const cardKey = data
    ? [
        data.pin,
        data.taxpayerName ?? '',
        data.idNumber ?? '',
        data.taxpayerType ?? '',
        data.status ?? '',
        data.taxStation ?? '',
        data.verifiedAt ?? '',
        (data.obligations ?? []).join('|'),
      ].join('::')
    : '';

  useEffect(() => {
    if (!data || !cardKey) {
      setCard(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setGenerating(true);
    setGenError(null);
    setShareNote(null);

    generateKraPinCardJpg(data)
      .then((generated) => {
        createdUrl = generated.objectUrl;
        if (cancelled) {
          URL.revokeObjectURL(generated.objectUrl);
          return;
        }
        setCard(generated);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setGenError(err?.message || 'Could not generate KRA PIN JPG card.');
        }
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey]);

  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [data, onClose]);

  if (!data) return null;

  const cleanPin = (data.pin || '').trim().toUpperCase();
  const shareTitle = `KRA PIN Card — ${cleanPin}`;
  const shareSummary = [
    `KRA PIN: ${cleanPin}`,
    data.taxpayerName ? `Name: ${data.taxpayerName}` : '',
    data.idNumber ? `ID / Reg No: ${data.idNumber}` : '',
    data.status ? `Status: ${data.status}` : '',
    'This PIN has been verified by Mwash Cyber PIN Checker.',
  ]
    .filter(Boolean)
    .join('\n');

  const handleDownloadJpg = () => {
    if (!card) return;
    const link = document.createElement('a');
    link.href = card.objectUrl;
    link.download = card.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    onNotify?.({
      type: 'success',
      title: 'KRA PIN Card Saved',
      badge: card.fileName,
      message: 'Downloaded JPG card to your device.',
    });
  };

  const handleShareToAnyApp = async () => {
    if (!card) return;
    setShareNote(null);
    setSharing(true);

    try {
      const nav = navigator as Navigator & {
        canShare?: (shareData?: ShareData) => boolean;
      };

      const supportsFileShare =
        typeof nav.share === 'function' &&
        typeof nav.canShare === 'function' &&
        nav.canShare({ files: [card.file] });

      if (supportsFileShare) {
        await nav.share({
          files: [card.file],
          title: shareTitle,
          text: shareSummary,
        });
        onNotify?.({
          type: 'success',
          title: 'KRA PIN Card Shared',
          badge: cleanPin,
          message: 'Shared JPG card via your selected app.',
        });
        return;
      }

      if (typeof nav.share === 'function') {
        await nav.share({
          title: shareTitle,
          text: shareSummary,
        });
        setShareNote(
          'Your browser shared text only because direct JPG file sharing is limited here. Tap "Download JPG" below to save or attach the image directly.'
        );
        return;
      }

      // Desktop browser without Web Share API: auto-download JPG so user can attach anywhere
      handleDownloadJpg();
      setShareNote(
        'Direct app share sheet is not available on this browser, so your JPG card was downloaded for quick sharing.'
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
      setShareNote(
        'Could not open the system share sheet on this browser. Tap "Download JPG" to save and share the card image.'
      );
    } finally {
      setSharing(false);
    }
  };

  const handleCopyPin = () => {
    navigator.clipboard.writeText(cleanPin);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 1800);
    if (/^[AP]\d{9}[A-Z]$/.test(cleanPin)) {
      triggerPinCopiedOrderPopup({
        pin: cleanPin,
        taxpayerName: data.taxpayerName,
        idNumber: data.idNumber,
        taxpayerType: data.taxpayerType,
        status: data.status,
        obligations: data.obligations,
      });
    } else {
      onNotify?.({
        type: 'info',
        title: 'KRA PIN Copied',
        badge: cleanPin,
        message: 'Copied to clipboard.',
      });
    }
  };

  const whatsappTextUrl = `https://wa.me/?text=${encodeURIComponent(shareSummary)}`;
  const fileSizeKb = card ? Math.max(1, Math.round(card.blob.size / 1024)) : 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-pin-card-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#F6821F] shrink-0">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="share-pin-card-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate"
              >
                KRA PIN Card — {cleanPin}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Share JPG card directly to any app or download and save to your device
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share PIN card modal"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Card Preview Surface */}
        <div className="p-4 sm:p-6 space-y-4">
          {generating && (
            <div className="aspect-[5/3] w-full rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="w-6 h-6 border-2 border-[#F6821F]/30 border-t-[#F6821F] rounded-full animate-spin" />
              <span>Creating KRA PIN JPG card...</span>
            </div>
          )}

          {genError && !generating && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
              {genError}
            </div>
          )}

          {card && !generating && (
            <div className="space-y-2">
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm bg-slate-50 dark:bg-slate-950">
                <img
                  src={card.objectUrl}
                  alt={`KRA PIN Card for ${cleanPin}`}
                  className="w-full h-auto block"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>{card.fileName}</span>
                <span>
                  {card.width} &times; {card.height} px · JPG · {fileSizeKb} KB
                </span>
              </div>
            </div>
          )}

          {shareNote && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200">
              {shareNote}
            </div>
          )}

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              id="share-pin-card-app-btn"
              onClick={() => void handleShareToAnyApp()}
              disabled={!card || generating || sharing}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>{sharing ? 'Opening Share...' : 'Share JPG to Any App'}</span>
            </button>

            <button
              type="button"
              id="download-pin-card-jpg-btn"
              onClick={handleDownloadJpg}
              disabled={!card || generating}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download &amp; Save JPG</span>
            </button>
          </div>

          {/* Secondary Convenience Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPin}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedPin ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPin ? 'PIN Copied' : 'Copy PIN'}</span>
              </button>

              <a
                href={whatsappTextUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Share Text on WhatsApp</span>
              </a>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
