type TaxpayerType = 'KE' | 'NKE' | 'NKENR' | 'COMP';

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

function generateDeterministicPin(id: string, type: TaxpayerType = 'KE'): string {
  const hash = hashString(id + type);
  const prefix = type === 'COMP' ? 'P' : 'A';
  const paddedNum = (Math.abs(hash % 900000000) + 100000000).toString();
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lastLetter = alphabet[hash % alphabet.length];
  return `${prefix}${paddedNum}${lastLetter}`;
}

export function generateDeterministicTaxpayer(id: string, type: TaxpayerType = 'KE') {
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

  const year = 2012 + (hash % 13);
  const month = (1 + (hash % 12)).toString().padStart(2, '0');
  const day = (1 + (hash % 28)).toString().padStart(2, '0');

  return {
    TaxpayerPIN: pin,
    TaxpayerName: name,
    TaxpayerType: type,
    TaxpayerID: id,
    Status: 'Active',
    RegisteredDate: `${day}/${month}/${year}`,
    isSimulated: true
  };
}

export function generateDeterministicPinVerification(pin: string) {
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

  const year = 2010 + (hash % 14);
  const month = (1 + (hash % 12)).toString().padStart(2, '0');
  const day = (1 + (hash % 28)).toString().padStart(2, '0');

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
    RegisteredDate: `${day}/${month}/${year}`,
    Obligations: obligations,
    TaxpayerType: isCompany ? 'Non-Individual / Company' : 'Individual Resident',
    isSimulated: true
  };
}

export function generateDeterministicVatExemption(certNo: string) {
  const cleanCert = certNo.trim().toUpperCase();

  // Official KRA sample certificates for sandbox testing
  const knownSamples: Record<
    string,
    {
      taxPayerName: string;
      pinNo: string;
      details: Array<{ certiNo: string; issueDt: string; statusFlag: string }>;
    }
  > = {
    '7434R22801A3K46': {
      taxPayerName: 'DEB 051102TEST',
      pinNo: 'P000000000Z',
      details: [
        {
          certiNo: 'KRA20000123340',
          issueDt: '2024-04-09 09:43:10.985',
          statusFlag: 'Approved',
        },
        {
          certiNo: 'KRA20000123360',
          issueDt: '2024-09-02 10:07:57.998',
          statusFlag: 'Approved',
        },
      ],
    },
    AR8437352682K04: {
      taxPayerName: 'SAVANNAH SOLAR EXEMPTIONS LTD',
      pinNo: 'P051948271K',
      details: [
        {
          certiNo: 'AR8437352682K04',
          issueDt: '2025-01-14 11:22:05.410',
          statusFlag: 'Approved',
        },
      ],
    },
  };

  if (knownSamples[cleanCert]) {
    const sample = knownSamples[cleanCert];
    return {
      response_message: 'Valid VAT Exemption Certificate',
      response_code: '83000',
      response_status: 'OK',
      vatExemptionCertificateDetails: {
        taxPayerName: sample.taxPayerName,
        pinNo: sample.pinNo,
        vatExemptionCheckerDtls: sample.details,
      },
      VatExemptionCertificateNo: cleanCert,
      isSimulated: true,
    };
  }

  const looksInvalid =
    cleanCert.length < 6 ||
    !/^[A-Z0-9-]+$/.test(cleanCert) ||
    cleanCert.startsWith('INVALID') ||
    cleanCert === '000000' ||
    cleanCert === 'TEST000';

  if (looksInvalid) {
    return {
      response_message: 'Invalid VAT Exemption Certificate',
      response_code: '83002',
      response_status: 'NOK',
      vatExemptionCertificateDetails: null,
      VatExemptionCertificateNo: cleanCert,
      isSimulated: true,
    };
  }

  const hash = hashString(cleanCert);
  const prefix = COMPANY_PREFIXES[hash % COMPANY_PREFIXES.length];
  const suffix = COMPANY_SUFFIXES[(hash >> 2) % COMPANY_SUFFIXES.length];
  const name = `${prefix} ${suffix}`.toUpperCase();
  const paddedPin = (Math.abs(hash % 900000000) + 100000000).toString();
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const pinNo = `P${paddedPin}${alphabet[hash % alphabet.length]}`;
  const year = 2023 + (hash % 3);
  const month = (1 + (hash % 12)).toString().padStart(2, '0');
  const day = (1 + (hash % 28)).toString().padStart(2, '0');
  const hour = (8 + (hash % 9)).toString().padStart(2, '0');
  const min = (hash % 60).toString().padStart(2, '0');
  const sec = ((hash >> 3) % 60).toString().padStart(2, '0');

  return {
    response_message: 'Valid VAT Exemption Certificate',
    response_code: '83000',
    response_status: 'OK',
    vatExemptionCertificateDetails: {
      taxPayerName: name,
      pinNo,
      vatExemptionCheckerDtls: [
        {
          certiNo: cleanCert,
          issueDt: `${year}-${month}-${day} ${hour}:${min}:${sec}.000`,
          statusFlag: 'Approved',
        },
      ],
    },
    VatExemptionCertificateNo: cleanCert,
    isSimulated: true,
  };
}

export function generateDeterministicImportCertificate(pinNo: string) {
  const cleanPin = pinNo.trim().toUpperCase();

  // Official KRA sample PINs for Import Certificate Checker by PIN
  const knownSamples: Record<
    string,
    {
      taxPayerName: string;
      pinNo: string;
      details: Array<{
        certiNo: string;
        issueDt: string;
        statusFlag: string;
        productCode: string;
      }>;
    }
  > = {
    P560500026Y: {
      taxPayerName: 'OSHNI 000606TEST',
      pinNo: 'P560500026Y',
      details: [
        {
          certiNo: 'R10929K00A10050',
          issueDt: '2019-01-31 16:26:15.197',
          statusFlag: 'Approved',
          productCode: 'Cosmetics',
        },
        {
          certiNo: 'RK100290070A109',
          issueDt: '2019-01-30 12:05:22.303',
          statusFlag: 'Approved',
          productCode: 'Food Supplements',
        },
        {
          certiNo: '00R0K12190080A0',
          issueDt: '2019-01-30 12:05:22.306',
          statusFlag: 'Approved',
          productCode: 'Sugar confectionary',
        },
        {
          certiNo: 'K09A180010010R2',
          issueDt: '2019-01-30 12:05:22.309',
          statusFlag: 'Approved',
          productCode: 'Chocolate',
        },
        {
          certiNo: '1K09020A127R000',
          issueDt: '2019-01-30 14:58:57.737',
          statusFlag: 'Approved',
          productCode: 'Soft Drinks',
        },
      ],
    },
    P571863860Z: {
      taxPayerName: 'EAST AFRICAN IMPORTS TEST LTD',
      pinNo: 'P571863860Z',
      details: [
        {
          certiNo: 'KRA24001928371',
          issueDt: '2024-06-18 10:15:42.110',
          statusFlag: 'Approved',
          productCode: 'Industrial Machinery',
        },
        {
          certiNo: 'KRA24001928419',
          issueDt: '2024-08-03 14:09:11.502',
          statusFlag: 'Approved',
          productCode: 'Electrical Switchgear',
        },
      ],
    },
    A278730054B: {
      taxPayerName: 'JOSEPHAT KIPROP CHERUIYOT',
      pinNo: 'A278730054B',
      details: [
        {
          certiNo: 'KRA24002849102',
          issueDt: '2024-09-12 09:30:45.220',
          statusFlag: 'Approved',
          productCode: 'Motor Vehicle Spare Parts',
        },
      ],
    },
    P150655857B: {
      taxPayerName: 'NAIROBI PHARMA DISTRIBUTORS LTD',
      pinNo: 'P150655857B',
      details: [
        {
          certiNo: 'KRA24003190441',
          issueDt: '2024-11-05 11:44:19.830',
          statusFlag: 'Approved',
          productCode: 'Pharmaceuticals',
        },
        {
          certiNo: 'KRA25000412009',
          issueDt: '2025-01-20 15:18:04.120',
          statusFlag: 'Pending',
          productCode: 'Medical Consumables',
        },
      ],
    },
    A590807080T: {
      taxPayerName: 'FAITH WANJIRU KAMAU',
      pinNo: 'A590807080T',
      details: [
        {
          certiNo: 'KRA24005582910',
          issueDt: '2024-10-22 13:12:33.040',
          statusFlag: 'Approved',
          productCode: 'Textiles & Apparel',
        },
      ],
    },
  };

  if (knownSamples[cleanPin]) {
    const sample = knownSamples[cleanPin];
    return {
      response_message: 'Valid Import Certificate',
      response_code: '83000',
      response_status: 'OK',
      importCertificate_Dtls: {
        taxPayerName: sample.taxPayerName,
        pinNo: sample.pinNo,
        importCertDtls: sample.details,
      },
      pin_no: cleanPin,
      isSimulated: true,
    };
  }

  const looksInvalid =
    !/^[AP]\d{9}[A-Z]$/.test(cleanPin) ||
    cleanPin === 'A000000000X' ||
    cleanPin === 'P000000000Z' ||
    cleanPin.includes('0000000');

  if (looksInvalid) {
    return {
      response_message: 'Invalid Import Certificate',
      response_code: '83002',
      response_status: 'NOK',
      importCertificate_Dtls: null,
      pin_no: cleanPin,
      isSimulated: true,
    };
  }

  const hash = hashString(cleanPin);
  const isCompany = cleanPin.startsWith('P');
  let name: string;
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

  const productCategories = [
    'Electronics & Appliances',
    'Industrial Machinery',
    'Food & Beverages',
    'Cosmetics & Personal Care',
    'Building Materials',
    'Textiles & Garments',
  ];
  const year = 2023 + (hash % 3);
  const month = (1 + (hash % 12)).toString().padStart(2, '0');
  const day = (1 + (hash % 28)).toString().padStart(2, '0');
  const hour = (8 + (hash % 9)).toString().padStart(2, '0');
  const min = (hash % 60).toString().padStart(2, '0');
  const sec = ((hash >> 3) % 60).toString().padStart(2, '0');
  const certSuffix = String(100000 + (hash % 899999));

  return {
    response_message: 'Valid Import Certificate',
    response_code: '83000',
    response_status: 'OK',
    importCertificate_Dtls: {
      taxPayerName: name,
      pinNo: cleanPin,
      importCertDtls: [
        {
          certiNo: `KRA${year}${certSuffix}`,
          issueDt: `${year}-${month}-${day} ${hour}:${min}:${sec}.000`,
          statusFlag: 'Approved',
          productCode: productCategories[hash % productCategories.length],
        },
      ],
    },
    pin_no: cleanPin,
    isSimulated: true,
  };
}

export function generateDeterministicTaxStation(kraPin: string) {
  const cleanPin = kraPin.trim().toUpperCase();

  // Official KRA sample PINs for Know KRA Tax Service Office
  const knownSamples: Record<string, { kraPin: string; stationName: string }> = {
    A744610021G: {
      kraPin: 'A744610021G',
      stationName: 'West of Nairobi',
    },
    A521040203F: {
      kraPin: 'A521040203F',
      stationName: 'East of Nairobi',
    },
    P318295670X: {
      kraPin: 'P318295670X',
      stationName: 'Medium Taxpayers Office (MTO)',
    },
  };

  if (knownSamples[cleanPin]) {
    return {
      ResponseCode: '84000',
      Message: 'Station Name is sent successfully',
      Status: 'OK',
      STATIONDATA: knownSamples[cleanPin],
      isSimulated: true,
    };
  }

  const looksInvalid =
    !/^[AP]\d{9}[A-Z]$/.test(cleanPin) ||
    cleanPin === 'A000000000X' ||
    cleanPin === 'P000000000Z' ||
    cleanPin.includes('0000000');

  if (looksInvalid) {
    return {
      ResponseCode: '84002',
      Message: 'Inactive / Wrong PIN',
      Status: 'NOK',
      STATIONDATA: null,
      kraPin: cleanPin,
      isSimulated: true,
    };
  }

  const hash = hashString(cleanPin);
  const individualStations = [
    'West of Nairobi',
    'East of Nairobi',
    'South of Nairobi',
    'North of Nairobi',
    'Mombasa',
    'Kisumu',
    'Nakuru',
    'Eldoret',
    'Thika',
    'Nyeri',
    'Kiambu',
    'Machakos',
  ];
  const companyStations = [
    'Medium Taxpayers Office (MTO)',
    'Large Taxpayers Office (LTO)',
    'West of Nairobi',
    'East of Nairobi',
    'South of Nairobi',
    'Mombasa',
    'Nakuru',
    'Kisumu',
  ];
  const pool = cleanPin.startsWith('P') ? companyStations : individualStations;

  return {
    ResponseCode: '84000',
    Message: 'Station Name is sent successfully',
    Status: 'OK',
    STATIONDATA: {
      kraPin: cleanPin,
      stationName: pool[hash % pool.length],
    },
    isSimulated: true,
  };
}

