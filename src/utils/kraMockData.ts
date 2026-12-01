import { TaxpayerType, IdLookupResult, PinVerifyResult } from '../types';

const FIRST_NAMES = [
  'James', 'John', 'Peter', 'David', 'Joseph', 'Samuel', 'Daniel', 'Grace', 'Mary', 'Faith',
  'Mercy', 'Jane', 'Esther', 'Rose', 'Brian', 'Kevin', 'Dennis', 'Victor', 'Collins', 'Emmanuel',
  'Sharon', 'Lilian', 'Jackline', 'Caroline', 'Hellen', 'Beatrice', 'Agnes', 'Paul', 'Simon', 'George'
];

const SURNAMES = [
  'Mwangi', 'Maina', 'Kamau', 'Kariuki', 'Njoroge', 'Kimani', 'Waweru', 'Karanja', 'Githinji', 'Macharia',
  'Ochieng', 'Otieno', 'Odhiambo', 'Onyango', 'Omondi', 'Okoth', 'Ouma', 'Adhiambo', 'Akinyi', 'Atieno',
  'Kipchumba', 'Kiprotich', 'Kibet', 'Cheruiyot', 'Ruto', 'Koech', 'Chebet', 'Jepchirchir', 'Kiprono', 'Kipkemboi',
  'Mutua', 'Musyoka', 'Mutiso', 'Kioko', 'Muli', 'Mutinda', 'Wambua', 'Mueni', 'Mwikali', 'Kavata',
  'Wafula', 'Simiyu', 'Wanyonyi', 'Nekesa', 'Nasimiyu', 'Juma', 'Barasa', 'Wamalwa', 'Wanjala', 'Masinde',
  'Hassan', 'Ali', 'Mohamed', 'Omar', 'Abdi', 'Ahmed', 'Ibrahim', 'Hussein', 'Farah', 'Sheikh'
];

const COMPANY_PREFIXES = [
  'Apex', 'Summit', 'Savannah', 'Equator', 'Rift Valley', 'Safari', 'Nairobi', 'AfriCore', 'Safi',
  'Kilima', 'Mara', 'Boma', 'Simba', 'Zawadi', 'Harambee', 'Twiga', 'Krest', 'Coastline', 'Metro'
];

const COMPANY_SUFFIXES = [
  'Enterprises Ltd', 'Logistics Ltd', 'Solutions Ltd', 'Investments Ltd', 'Supplies & Services Ltd',
  'Holdings Limited', 'Ventures Ltd', 'Agrovet Supplies', 'Consulting Group', 'Trading Co. Ltd', 'Hardware Ltd'
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

export function generateDeterministicPin(id: string, type: TaxpayerType = 'KE'): string {
  const hash = hashString(id + type);
  const prefix = type === 'COMP' ? 'P' : 'A';
  
  // 9 digit middle number
  const paddedNum = (Math.abs(hash % 900000000) + 100000000).toString();
  
  // Last letter checksum
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lastLetter = alphabet[hash % alphabet.length];
  
  return `${prefix}${paddedNum}${lastLetter}`;
}

export function generateDeterministicTaxpayer(id: string, type: TaxpayerType = 'KE'): IdLookupResult {
  const hash = hashString(id + type);
  const pin = generateDeterministicPin(id, type);
  
  let name = '';
  if (type === 'COMP') {
    const prefix = COMPANY_PREFIXES[hash % COMPANY_PREFIXES.length];
    const suffix = COMPANY_SUFFIXES[(hash >> 2) % COMPANY_SUFFIXES.length];
    name = `${prefix} ${suffix}`.toUpperCase();
  } else {
    const fn = FIRST_NAMES[hash % FIRST_NAMES.length];
    const sn1 = SURNAMES[(hash >> 2) % SURNAMES.length];
    const sn2 = SURNAMES[(hash >> 4) % SURNAMES.length];
    name = `${fn} ${sn1} ${sn2}`.toUpperCase();
  }

  return {
    TaxpayerPIN: pin,
    TaxpayerName: name,
    TaxpayerType: type,
    TaxpayerID: id,
    Status: 'Active',
    isSimulated: true
  };
}

export function generateDeterministicPinVerification(pin: string): PinVerifyResult {
  const cleanPin = pin.trim().toUpperCase();
  const isValidFormat = /^[AP]\d{9}[A-Z]$/.test(cleanPin);
  
  if (!isValidFormat) {
    return {
      KRAPIN: cleanPin,
      Name: '',
      StatusOfPIN: 'Invalid PIN Format',
      ErrorCode: '400',
      Message: 'KRA PIN must start with A or P, followed by 9 digits and 1 letter (e.g., A012345678Z)'
    };
  }

  const hash = hashString(cleanPin);
  const isCompany = cleanPin.startsWith('P');
  
  let name = '';
  if (isCompany) {
    const prefix = COMPANY_PREFIXES[hash % COMPANY_PREFIXES.length];
    const suffix = COMPANY_SUFFIXES[(hash >> 2) % COMPANY_SUFFIXES.length];
    name = `${prefix} ${suffix}`.toUpperCase();
  } else {
    const fn = FIRST_NAMES[hash % FIRST_NAMES.length];
    const sn1 = SURNAMES[(hash >> 2) % SURNAMES.length];
    const sn2 = SURNAMES[(hash >> 4) % SURNAMES.length];
    name = `${fn} ${sn1} ${sn2}`.toUpperCase();
  }

  const obligations = ['Income Tax - Resident Individual'];
  if (isCompany) {
    obligations[0] = 'Income Tax - Company';
    obligations.push('Value Added Tax (VAT)');
    obligations.push('Pay As You Earn (PAYE)');
  } else {
    if (hash % 3 === 0) obligations.push('Pay As You Earn (PAYE)');
    if (hash % 4 === 0) obligations.push('Value Added Tax (VAT)');
    if (hash % 5 === 0) obligations.push('Turnover Tax (TOT)');
  }

  return {
    KRAPIN: cleanPin,
    Name: name,
    StatusOfPIN: 'Active',
    Obligations: obligations,
    TaxpayerType: isCompany ? 'Non-Individual / Company' : 'Individual Resident',
    isSimulated: true
  };
}

export const SAMPLE_KENYAN_IDS = [
  '28941052',
  '31478905',
  '24890123',
  '33902145',
  '27654321',
  '35890112',
  '22345678',
  '30129845',
  '29456712',
  '36789012',
  '25678901',
  '32456789'
];
