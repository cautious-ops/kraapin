import React, { useState } from 'react';
import { Download, Image as ImageIcon, Loader2, Share2 } from 'lucide-react';
import { generateKraPinCardJpg, type KraPinCardData } from '../utils/pinCardGenerator';
import { SharePinCardModal } from './SharePinCardModal';
import type { SmartToastItem } from './SmartToast';

interface SharePinButtonProps {
  data: KraPinCardData;
  label?: string;
  className?: string;
  id?: string;
  variant?: 'default' | 'prominent';
  layout?: 'inline' | 'banner';
  onNotify?: (toast: Omit<SmartToastItem, 'id'>) => void;
}

export const SharePinButton: React.FC<SharePinButtonProps> = ({
  data,
  label = 'Share Card',
  className = '',
  id,
  variant = 'default',
  layout = 'inline',
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!data.pin || !data.pin.trim()) return null;

  const handleQuickDownloadJpg = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const card = await generateKraPinCardJpg(data);
      const link = document.createElement('a');
      link.href = card.objectUrl;
      link.download = card.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => {
        URL.revokeObjectURL(card.objectUrl);
      }, 2000);

      onNotify?.({
        type: 'success',
        title: 'KRA PIN Card Saved (JPG)',
        badge: card.fileName,
        message: 'Verified Mwash Cyber PIN Card saved to your device.',
      });
    } catch (err: any) {
      onNotify?.({
        type: 'error',
        title: 'Could Not Save Card',
        message: err?.message || 'Failed to generate KRA PIN JPG card.',
      });
    } finally {
      setDownloading(false);
    }
  };

  if (variant === 'prominent' && layout === 'banner') {
    return (
      <>
        <div className="mb-4 p-3 sm:p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                Save Official KRA PIN Card (JPG)
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                Verified by Mwash Cyber PIN Checker &middot; Download image or share to WhatsApp &amp; apps
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id={id ? `${id}-download` : undefined}
              onClick={handleQuickDownloadJpg}
              disabled={downloading}
              className="min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span>{downloading ? 'Saving JPG...' : 'Save PIN Card (JPG)'}</span>
            </button>

            <button
              type="button"
              id={id}
              onClick={() => setOpen(true)}
              className="min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white border border-slate-700 font-bold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4 text-[#F6821F] shrink-0" />
              <span>Preview &amp; Share</span>
            </button>
          </div>
        </div>

        {open && (
          <SharePinCardModal
            data={data}
            onClose={() => setOpen(false)}
            onNotify={onNotify}
          />
        )}
      </>
    );
  }

  if (variant === 'prominent') {
    return (
      <>
        <div className="inline-flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            id={id ? `${id}-download` : undefined}
            onClick={handleQuickDownloadJpg}
            disabled={downloading}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {downloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{downloading ? 'Saving...' : 'Save Card (JPG)'}</span>
          </button>

          <button
            type="button"
            id={id}
            onClick={() => setOpen(true)}
            className={
              className ||
              'min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0'
            }
          >
            <Share2 className="w-3.5 h-3.5 text-[#F6821F] shrink-0" />
            <span>{label}</span>
          </button>
        </div>

        {open && (
          <SharePinCardModal
            data={data}
            onClose={() => setOpen(false)}
            onNotify={onNotify}
          />
        )}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        id={id}
        onClick={() => setOpen(true)}
        className={
          className ||
          'min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Share2 className="w-3.5 h-3.5 text-[#F6821F] shrink-0" />
        <span>{label}</span>
      </button>

      {open && (
        <SharePinCardModal
          data={data}
          onClose={() => setOpen(false)}
          onNotify={onNotify}
        />
      )}
    </>
  );
};
