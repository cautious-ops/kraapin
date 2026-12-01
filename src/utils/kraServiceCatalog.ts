import type { KraServiceItem, VerifiedOrderContext } from '../types';

export type { KraServiceItem, VerifiedOrderContext };

export const WHATSAPP_NUMBER = '254707637143';

export const MWASH_KRA_SERVICES: KraServiceItem[] = [
  {
    id: 'kra-pin-retrieval',
    title: 'KRA PIN Certificate Retrieval & Reprint',
    shortLabel: 'PIN Certificate',
    category: 'KRA PIN & Registration',
    price: 'KSh 100',
    priceAmount: 100,
    description:
      'Retrieve and download your official KRA PIN certificate PDF ready for bank, employer, or HELB submission.',
    turnaround: '15–30 minutes',
    requirements: 'KRA PIN or National ID number',
    quickAfterVerify: true,
  },
  {
    id: 'kra-email-change',
    title: 'KRA iTax Email & Phone Update',
    shortLabel: 'Email / Phone Change',
    category: 'KRA PIN & Registration',
    price: 'KSh 150',
    priceAmount: 150,
    description:
      'Update lost or inaccessible iTax login email and mobile number so you can reset your password and file returns.',
    turnaround: '30–60 minutes',
    requirements: 'National ID photo, KRA PIN & new active email address',
    quickAfterVerify: true,
  },
  {
    id: 'kra-nil-returns',
    title: 'KRA Nil Returns Filing (Income Tax / VAT)',
    shortLabel: 'Nil Returns',
    category: 'KRA Returns & Filing',
    price: 'KSh 100',
    priceAmount: 100,
    description:
      'File annual or monthly KRA Nil returns cleanly before deadlines and receive your official e-Return acknowledgement receipt.',
    turnaround: '15–30 minutes',
    requirements: 'KRA PIN & iTax password (or email access for reset)',
    quickAfterVerify: true,
  },
  {
    id: 'kra-p9-returns',
    title: 'Employed Income Tax Returns (P9 Form)',
    shortLabel: 'P9 Tax Returns',
    category: 'KRA Returns & Filing',
    price: 'KSh 150',
    priceAmount: 150,
    description:
      'Accurate IT1 employed individual return filing using your P9 form, including insurance/mortgage relief claims.',
    turnaround: 'Same day (30–60 mins)',
    requirements: 'KRA PIN, iTax password & employer P9 form(s)',
    quickAfterVerify: true,
  },
  {
    id: 'kra-tcc',
    title: 'Tax Compliance Certificate (TCC) Application',
    shortLabel: 'TCC Application',
    category: 'KRA Compliance',
    price: 'KSh 100',
    priceAmount: 100,
    description:
      'Review filing compliance status and process your KRA Tax Compliance Certificate for tenders, jobs, and TSC/HELB.',
    turnaround: 'Same day (1–3 hours)',
    requirements: 'KRA PIN, iTax password & up-to-date tax filings',
    quickAfterVerify: true,
  },
];

export function buildWhatsAppOrderUrl(
  servicesInput: KraServiceItem | KraServiceItem[],
  context?: VerifiedOrderContext | null,
  note?: string
): string {
  const list = Array.isArray(servicesInput) ? servicesInput : [servicesInput];
  const lines: string[] = ['Hello, I would like to order the following KRA e-Service(s):'];

  if (list.length > 0) {
    let total = 0;
    list.forEach((svc, idx) => {
      total += svc.priceAmount || 0;
      lines.push(`${idx + 1}. ${svc.title} (${svc.price})`);
    });
    if (list.length > 1) {
      lines.push(`Estimated Total: KES ${total.toLocaleString()}`);
    }
  } else {
    lines.push('- General KRA e-Service Assistance');
  }

  if (context?.pin) {
    lines.push(`KRA PIN: ${context.pin}`);
  }
  if (context?.taxpayerName) {
    lines.push(`Taxpayer Name: ${context.taxpayerName}`);
  }
  if (context?.idNumber) {
    lines.push(`ID Number: ${context.idNumber}`);
  }
  if (context?.status) {
    lines.push(`Status: ${context.status}`);
  }
  if (note && note.trim()) {
    lines.push(`Instructions / Note: ${note.trim()}`);
  }

  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}
