import React from 'react';
import {
  Map,
  CreditCard,
  CheckCircle,
  FileCheck2,
  Layers,
  Briefcase,
  FileBadge2,
  PackageCheck,
  MapPin,
  Wallet,
  History,
  Settings,
  FileCode2,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import type { ActiveTab } from './TabNavigation';

interface SitemapPageProps {
  onNavigateTab: (tab: ActiveTab) => void;
  showVatExemption?: boolean;
  showImportCertificate?: boolean;
  showTaxStation?: boolean;
}

interface SitemapEntry {
  href: string;
  tab: ActiveTab;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const SitemapPage: React.FC<SitemapPageProps> = ({
  onNavigateTab,
  showVatExemption = false,
  showImportCertificate = false,
  showTaxStation = false,
}) => {
  const coreTools: SitemapEntry[] = [
    {
      href: '/',
      tab: 'id-lookup',
      title: 'KRA PIN Checker – ID to PIN Lookup',
      description:
        'Retrieve a registered Kenya Revenue Authority (KRA) PIN using National ID, Alien ID, Passport, or Business Registration Number.',
      icon: CreditCard,
    },
    {
      href: '/verify-pin',
      tab: 'pin-verify',
      title: 'KRA PIN Checker – Verify KRA PIN Online (No Captcha)',
      description:
        'Verify any 11-character KRA PIN on iTax with no math CAPTCHA to confirm active status, registered taxpayer name, entity type, and tax obligations.',
      icon: CheckCircle,
    },
    {
      href: '/tax-obligations',
      tab: 'obligations',
      title: 'Check KRA Tax Obligations (PAYE, VAT, Income Tax)',
      description:
        'Inspect active iTax tax obligations registered to a KRA PIN including Income Tax, PAYE, VAT, TOT, and Withholding Tax.',
      icon: FileCheck2,
    },
    {
      href: '/bulk-checker',
      tab: 'bulk',
      title: 'Bulk KRA PIN Checker & Excel Export',
      description:
        'Upload CSV or paste lists of Kenyan IDs for automated sequential KRA verification with downloadable compliance spreadsheets.',
      icon: Layers,
    },
    {
      href: '/kra-services',
      tab: 'services',
      title: 'Mwash Cyber KRA e-Services Desk',
      description:
        'Order KRA PIN certificate reprint, iTax email & phone update, Nil & P9 tax returns, and Tax Compliance Certificate (TCC).',
      icon: Briefcase,
    },
  ];

  const specializedTools: SitemapEntry[] = [
    ...(showVatExemption
      ? [
          {
            href: '/vat-exemption',
            tab: 'vat-exemption' as ActiveTab,
            title: 'VAT Exemption Certificate Checker',
            description:
              'Verify KRA VAT Exemption Certificate validity, approved certificate numbers, and linked taxpayer PIN.',
            icon: FileBadge2,
          },
        ]
      : []),
    ...(showImportCertificate
      ? [
          {
            href: '/import-certificate',
            tab: 'import-cert' as ActiveTab,
            title: 'Import Certificate Checker by KRA PIN',
            description:
              'Verify KRA Import Certificate status, certificate numbers, and approved imported goods categories.',
            icon: PackageCheck,
          },
        ]
      : []),
    ...(showTaxStation
      ? [
          {
            href: '/tax-station',
            tab: 'tax-station' as ActiveTab,
            title: 'Know KRA Tax Service Office (Tax Station)',
            description:
              'Check the official KRA Tax Service Office station assigned to any taxpayer KRA PIN in Kenya.',
            icon: MapPin,
          },
        ]
      : []),
  ];

  const utilityTools: SitemapEntry[] = [
    {
      href: '/pin-pocket',
      tab: 'pocket',
      title: 'KRA PIN Pocket',
      description: 'Store up to 10 verified taxpayer KRA PINs synced to your account for quick reuse.',
      icon: Wallet,
    },
    {
      href: '/activity-log',
      tab: 'history',
      title: 'Verification Logs & Activity History',
      description: 'Review your previous ID lookups, verified KRA PIN findings, and CSV exports.',
      icon: History,
    },
    {
      href: '/settings',
      tab: 'settings',
      title: 'Settings & Developer REST API',
      description: 'Configure dark mode, device alerts, and Developer REST API keys.',
      icon: Settings,
    },
  ];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, tab: ActiveTab) => {
    e.preventDefault();
    onNavigateTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-xs border border-slate-200 dark:border-slate-800 space-y-6">
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Map className="w-5 h-5 text-[#F6821F]" />
              <span>KRA PIN Checker Sitemap</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Complete directory of public KRA PIN verification tools, e-services, account utilities, and XML search engine sitemaps.
            </p>
          </div>

          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <FileCode2 className="w-4 h-4 text-[#F6821F]" />
            <span>View XML Sitemap</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Core Public KRA Tools */}
        <section className="space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Public KRA Verification Tools &amp; Services
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[...coreTools, ...specializedTools].map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.tab)}
                  className="group p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-orange-50/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#F6821F]/60 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#F6821F] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-[#F6821F] transition-colors">
                        {item.title}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                      <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-1">
                        {item.href}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#F6821F] shrink-0 mt-1" />
                </a>
              );
            })}
          </div>
        </section>

        {/* Account Utilities */}
        <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Account Utilities &amp; Developer Tools
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {utilityTools.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.tab)}
                  className="group p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors flex items-start gap-2.5"
                >
                  <Icon className="w-4 h-4 text-[#0BA4DB] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#F6821F]">
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.description}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </section>

        {/* Search Engine Endpoints */}
        <section className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Search Engine &amp; Crawler Files
          </h2>
          <div className="flex flex-wrap gap-3 text-xs">
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200 hover:border-[#F6821F]"
            >
              <span>/sitemap.xml</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/robots.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200 hover:border-[#F6821F]"
            >
              <span>/robots.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};
