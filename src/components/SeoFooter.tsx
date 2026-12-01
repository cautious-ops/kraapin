import React from 'react';
import {
  Shield,
  CheckCircle2,
  HelpCircle,
  PackageCheck,
  Heart,
  CreditCard,
  Scale,
  KeyRound,
} from 'lucide-react';

import type { ActiveTab } from './TabNavigation';

interface SeoFooterProps {
  onOpenClone?: () => void;
  onOpenPrivacyNotice?: () => void;
  onOpenApiKeys?: () => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  siteLicensePriceKes?: number;
  apiKeyAnnualPriceKes?: number;
}

export const SeoFooter: React.FC<SeoFooterProps> = ({
  onOpenClone,
  onOpenPrivacyNotice,
  onOpenApiKeys,
  onNavigateTab,
  siteLicensePriceKes = 5000,
  apiKeyAnnualPriceKes = 1000,
}) => {
  return (
    <footer className="mt-12 space-y-8 text-xs text-slate-600 dark:text-slate-400">
      {/* Kenya Data Protection Assurance Banner */}
      <div className="bg-emerald-50/80 dark:bg-emerald-950/30 rounded-2xl p-5 sm:p-6 border border-emerald-200 dark:border-emerald-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-600 text-white shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-100">
              Kenya Data Protection Notice (Data Protection Act, 2019 &amp; ODPC Guidelines)
            </h3>
            <p className="text-[11px] text-emerald-900/85 dark:text-emerald-200/85 leading-relaxed max-w-2xl">
              Your personal information and KRA lookup details are encrypted in transit and never sold or shared with third parties. We process verification queries strictly under the Kenya Data Protection Act, 2019 (Cap 411C) and ODPC guidelines to keep your data safe.
            </p>
          </div>
        </div>

        {onOpenPrivacyNotice && (
          <button
            type="button"
            onClick={onOpenPrivacyNotice}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors cursor-pointer shrink-0"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Read Full Data Notice</span>
          </button>
        )}
      </div>

      {/* Knowledge Base Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 md:p-8 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
        <div>
          <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#F6821F]" />
            KRA PIN Checker Kenya &mdash; ID Lookup, iTax Verification &amp; Tax Obligations Guide
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            A <strong>KRA Personal Identification Number (PIN)</strong> is an 11-character alphanumeric code issued by the Kenya Revenue Authority (KRA) on iTax for identifying individuals, businesses, and companies for PAYE payroll, Value Added Tax (VAT), Income Tax returns, Withholding Tax (WHT), and Tax Compliance Certificates (TCC) in Kenya.
          </p>
        </div>

        {/* Feature Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2">
          <div className="p-4 rounded-xl bg-orange-50/40 dark:bg-slate-800/60 border border-orange-100 dark:border-slate-700">
            <CheckCircle2 className="w-4 h-4 text-[#F6821F] mb-1.5" />
            <h3 className="font-bold text-slate-900 dark:text-white text-xs mb-1">Check KRA PIN by ID</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Retrieve your registered KRA PIN using a Kenyan National ID, Alien Card, Passport, or company registration number.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-orange-50/40 dark:bg-slate-800/60 border border-orange-100 dark:border-slate-700">
            <CheckCircle2 className="w-4 h-4 text-[#F6821F] mb-1.5" />
            <h3 className="font-bold text-slate-900 dark:text-white text-xs mb-1">iTax Tax Obligation Check</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Verify active KRA PIN status and registered obligations including PAYE, VAT, Individual Income Tax, and Turnover Tax (TOT).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-orange-50/40 dark:bg-slate-800/60 border border-orange-100 dark:border-slate-700">
            <CreditCard className="w-4 h-4 text-[#0BA4DB] mb-1.5" />
            <h3 className="font-bold text-slate-900 dark:text-white text-xs mb-1">Bulk Excel &amp; Paystack Top-Up</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              New accounts unlock +10 free KRA checks on first purchase from KSh 50, or pay directly via M-Pesa STK Push from KSh 20 (2 checks), KSh 50 (6), KSh 100 (15), KSh 250 (45), KSh 500 (100), or KSh 1,000 (250 checks).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-orange-50/40 dark:bg-slate-800/60 border border-orange-100 dark:border-slate-700">
            <KeyRound className="w-4 h-4 text-[#F6821F] mb-1.5" />
            <h3 className="font-bold text-slate-900 dark:text-white text-xs mb-1">KRA Checker Developer API</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Get a dedicated REST API key for KSh {apiKeyAnnualPriceKes.toLocaleString()}/year via Paystack to verify KRA PINs in your own software.
            </p>
          </div>
        </div>

        {/* FAQs */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#F6821F]" />
            Frequently Asked Questions about KRA PIN Verification
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
              <strong className="text-slate-900 dark:text-white block mb-1">
                How can I check my KRA PIN using my National ID number?
              </strong>
              <p className="text-slate-600 dark:text-slate-400">
                Choose Kenyan Resident (National ID), Non-Resident, or Company, enter your ID number in the KRA ID Lookup tab, and get your KRA PIN and registered name in seconds. New accounts unlock <strong>10 free checks</strong> on their first purchase from KSh 50, or top up from <strong>KSh 20 for 2 checks</strong> via M-Pesa.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
              <strong className="text-slate-900 dark:text-white block mb-1">
                How do I verify a KRA PIN and check tax obligations?
              </strong>
              <p className="text-slate-600 dark:text-slate-400">
                Enter any 11-character KRA PIN (e.g., <code className="font-mono">A012345678Z</code>) in the PIN Verify or Obligations tab to check whether the PIN is active and see registered iTax tax obligations such as Income Tax, PAYE, or VAT.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
              <strong className="text-slate-900 dark:text-white block mb-1">
                Why is KRA PIN verification necessary before vendor payments?
              </strong>
              <p className="text-slate-600 dark:text-slate-400">
                Under Kenyan Tax Law, withholding agents and businesses must verify that suppliers have active KRA PINs and valid VAT obligations before deducting withholding tax (WHT) or claiming input VAT on iTax.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
              <strong className="text-slate-900 dark:text-white block mb-1">
                Can developers &amp; cyber cafes integrate or clone KRA PIN Checker?
              </strong>
              <p className="text-slate-600 dark:text-slate-400">
                Yes! Purchase an annual Developer REST API key for <strong>KSh {apiKeyAnnualPriceKes.toLocaleString()}/year</strong>, or get a commercial clone license for <strong>KSh {siteLicensePriceKes.toLocaleString()}</strong> via Paystack to deploy on your own domain.
              </p>
            </div>
          </div>
        </div>

        {/* Developer API & Commercial Clone Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {onOpenApiKeys && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-[#0BA4DB]/15 to-sky-500/10 border border-[#0BA4DB]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KeyRound className="w-5 h-5 text-[#0BA4DB] shrink-0" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white text-xs">
                    KRA PIN Developer API Key
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    KSh {apiKeyAnnualPriceKes.toLocaleString()}/year via Paystack &middot; Instant activation.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenApiKeys}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0BA4DB] hover:bg-[#098EC0] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>API Docs &amp; Key</span>
              </button>
            </div>
          )}

          <div className="p-4 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <PackageCheck className="w-5 h-5 text-[#F6821F] shrink-0" />
              <div>
                <div className="font-bold text-xs">Clone KRA PIN Checker Site</div>
                <div className="text-[11px] text-slate-300">
                  Full Paystack &amp; Login setup for your domain.
                </div>
              </div>
            </div>

            {onOpenClone && (
              <button
                type="button"
                onClick={onOpenClone}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F6821F] hover:bg-[#E86C10] text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>KSh {siteLicensePriceKes.toLocaleString()}</span>
              </button>
            )}
          </div>
        </div>
        {/* Crawlable KRA Tool Links */}
        <nav
          aria-label="KRA PIN Checker Tools Directory"
          className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
        >
          <span className="font-bold text-slate-700 dark:text-slate-300">KRA Tools:</span>
          {(
            [
              { href: '/', tab: 'id-lookup', label: 'ID to KRA PIN Lookup' },
              { href: '/verify-pin', tab: 'pin-verify', label: 'Verify KRA PIN Online' },
              { href: '/tax-obligations', tab: 'obligations', label: 'Check Tax Obligations' },
              { href: '/bulk-checker', tab: 'bulk', label: 'Bulk KRA PIN Checker' },
              { href: '/kra-services', tab: 'services', label: 'Mwash Cyber KRA Services' },
              { href: '/sitemap', tab: 'sitemap', label: 'Sitemap' },
            ] as { href: string; tab: ActiveTab; label: string }[]
          ).map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => {
                if (onNavigateTab) {
                  e.preventDefault();
                  onNavigateTab(item.tab);
                }
              }}
              className="font-semibold text-[#F6821F] hover:underline"
            >
              {item.label}
            </a>
          ))}
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-600 dark:text-slate-300 hover:text-[#F6821F] hover:underline"
          >
            XML Sitemap
          </a>
        </nav>
      </div>

      {/* Copyright & Disclaimer */}
      <div className="text-center text-[11px] text-slate-400 pb-8">
        <p>
          KRA PIN Checker &bull; KRA and iTax are trademarks of the Kenya Revenue Authority.
        </p>
        <p className="mt-1 flex items-center justify-center gap-1">
          <span>Built with</span>
          <Heart className="w-3 h-3 text-red-500 fill-current inline" />
          <span>for Kenyan businesses, developers &amp; cyber cafe professionals.</span>
        </p>
      </div>
    </footer>
  );
};
