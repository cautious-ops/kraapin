import React from 'react';
import { X, ShieldCheck, FileText, Database, Scale, CheckCircle2 } from 'lucide-react';

interface KenyaDataNoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminEmail?: string;
}

export const KenyaDataNoticeModal: React.FC<KenyaDataNoticeModalProps> = ({
  isOpen,
  onClose,
  adminEmail = 'martin.mbuco@gmail.com',
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-emerald-700 to-emerald-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/15 border border-white/20">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold leading-tight">
                Kenya Data Protection &amp; Privacy Notice
              </h3>
              <p className="text-xs text-emerald-100">
                Compliant with the Kenya Data Protection Act, 2019 (Cap 411C) &amp; ODPC Guidelines
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/20 hover:bg-black/30 text-white transition-colors cursor-pointer"
            aria-label="Close privacy notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Your Data Is Safe &amp; Protected Under Kenyan Law
              </div>
              <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 mt-0.5">
                KRA PIN Checker processes taxpayer and account information strictly in accordance with the principles of lawfulness, fairness, transparency, and data minimization set out by the Office of the Data Protection Commissioner (ODPC), Kenya.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#0BA4DB]" />
              <span>Secure Sync &amp; User Control</span>
            </div>
            <p className="text-[11px]">
              Your saved KRA PIN Pocket, check balances, and API keys are stored securely so they remain available across your devices, and you can export your verification history as CSV at any time.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-600" />
              <span>What We Collect &amp; Why (Section 29 Notice)</span>
            </div>
            <ul className="space-y-1.5 text-[11px] list-none">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>Account Identity:</strong> Name, email address, and profile used solely to manage your check credits &amp; first-purchase bonus, synced PIN Pocket, and developer API licenses.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>Verification Queries:</strong> National ID / KRA PIN queries sent to the official KRA GavaConnect API solely to return your requested verification result and display it in your account history.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>No Third-Party Selling:</strong> We never sell, rent, or disclose your personal data or taxpayer lookup history to marketing brokers or unauthorized third parties.
                </span>
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1">
            <div className="font-bold text-slate-900 dark:text-white">
              Your Rights Under Section 26 (Kenya Data Protection Act, 2019)
            </div>
            <p>
              You have the right to be informed, inspect your Activity Log, export your CSV records at any time, or request correction or erasure of your personal data by contacting the Data Controller at{' '}
              <a href={`mailto:${adminEmail}`} className="font-bold text-[#F6821F] hover:underline">
                {adminEmail}
              </a>.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
          >
            Understood
          </button>
        </div>
      </div>
    </div>
  );
};
