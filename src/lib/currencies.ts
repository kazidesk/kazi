import { db } from '../store/db';

export interface WorldCurrency {
  code: string;
  name: string;
  symbol: string;
}

// Comprehensive ISO 4217 world currencies list
export const WORLD_CURRENCIES: WorldCurrency[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'RWF', name: 'Rwandan Franc', symbol: 'FRw' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh' },
  { code: 'TZS', name: 'Tanzanian Shilling', symbol: 'TSh' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵' },
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'Br' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD' },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA' },
  { code: 'XAF', name: 'Central African CFA Franc', symbol: 'FCFA' },
  { code: 'BIF', name: 'Burundian Franc', symbol: 'FBu' },
  { code: 'CDF', name: 'Congolese Franc', symbol: 'FC' },
  { code: 'ZMW', name: 'Zambian Kwacha', symbol: 'ZK' },
  { code: 'BWP', name: 'Botswana Pula', symbol: 'P' },
  { code: 'NAD', name: 'Namibian Dollar', symbol: 'N$' },
  { code: 'MUR', name: 'Mauritian Rupee', symbol: '₨' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QR' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JD' },
  { code: 'ILS', name: 'Israeli New Shekel', symbol: '₪' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: '₨' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: '₨' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft' },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв' },
  { code: 'RSD', name: 'Serbian Dinar', symbol: 'din' },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴' },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'Mex$' },
  { code: 'ARS', name: 'Argentine Peso', symbol: '$' },
  { code: 'CLP', name: 'Chilean Peso', symbol: '$' },
  { code: 'COP', name: 'Colombian Peso', symbol: '$' },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/' },
  { code: 'UYU', name: 'Uruguayan Peso', symbol: '$U' },
  { code: 'CRC', name: 'Costa Rican Colon', symbol: '₡' },
  { code: 'DOP', name: 'Dominican Peso', symbol: 'RD$' },
  { code: 'JMD', name: 'Jamaican Dollar', symbol: 'J$' },
  { code: 'TTD', name: 'Trinidad & Tobago Dollar', symbol: 'TT$' },
  { code: 'ISK', name: 'Icelandic Krona', symbol: 'kr' },
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'DA' },
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'DT' },
  { code: 'LYD', name: 'Libyan Dinar', symbol: 'LD' },
  { code: 'SDG', name: 'Sudanese Pound', symbol: 'SDG' },
  { code: 'SOS', name: 'Somali Shilling', symbol: 'Sh' },
  { code: 'DJF', name: 'Djiboutian Franc', symbol: 'Fdj' },
  { code: 'MWK', name: 'Malawian Kwacha', symbol: 'MK' },
  { code: 'MZN', name: 'Mozambican Metical', symbol: 'MT' },
  { code: 'AOA', name: 'Angolan Kwanza', symbol: 'Kz' },
  { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D' },
  { code: 'SLL', name: 'Sierra Leonean Leone', symbol: 'Le' },
  { code: 'LRD', name: 'Liberian Dollar', symbol: 'L$' },
  { code: 'CVE', name: 'Cape Verdean Escudo', symbol: '$' },
  { code: 'SCR', name: 'Seychellois Rupee', symbol: '₨' },
  { code: 'MGA', name: 'Malagasy Ariary', symbol: 'Ar' },
  { code: 'KMF', name: 'Comorian Franc', symbol: 'CF' },
  { code: 'SZL', name: 'Eswatini Lilangeni', symbol: 'L' },
  { code: 'LSL', name: 'Lesotho Loti', symbol: 'L' },
  { code: 'AFN', name: 'Afghan Afghani', symbol: '؋' },
  { code: 'ALL', name: 'Albanian Lek', symbol: 'L' },
  { code: 'AMD', name: 'Armenian Dram', symbol: '֏' },
  { code: 'AZN', name: 'Azerbaijani Manat', symbol: '₼' },
  { code: 'GEL', name: 'Georgian Lari', symbol: '₾' },
  { code: 'KZT', name: 'Kazakhstani Tenge', symbol: '₸' },
  { code: 'UZS', name: 'Uzbekistani Som', symbol: 'soʻm' },
  { code: 'IQD', name: 'Iraqi Dinar', symbol: 'IQD' },
  { code: 'LBP', name: 'Lebanese Pound', symbol: 'L£' },
  { code: 'MMK', name: 'Myanmar Kyat', symbol: 'K' },
  { code: 'KHR', name: 'Cambodian Riel', symbol: '៛' },
  { code: 'LAK', name: 'Lao Kip', symbol: '₭' },
  { code: 'MNT', name: 'Mongolian Tugrik', symbol: '₮' },
  { code: 'FJD', name: 'Fijian Dollar', symbol: 'FJ$' },
  { code: 'PGK', name: 'Papua New Guinean Kina', symbol: 'K' },
  { code: 'BOB', name: 'Bolivian Boliviano', symbol: 'Bs.' },
  { code: 'PYG', name: 'Paraguayan Guarani', symbol: '₲' },
  { code: 'GTQ', name: 'Guatemalan Quetzal', symbol: 'Q' },
  { code: 'HNL', name: 'Honduran Lempira', symbol: 'L' },
  { code: 'NIO', name: 'Nicaraguan Cordoba', symbol: 'C$' },
  { code: 'PAB', name: 'Panamanian Balboa', symbol: 'B/.' },
  { code: 'BBD', name: 'Barbadian Dollar', symbol: 'Bds$' },
  { code: 'BSD', name: 'Bahamian Dollar', symbol: 'B$' },
  { code: 'BZD', name: 'Belize Dollar', symbol: 'BZ$' },
  { code: 'GYD', name: 'Guyanese Dollar', symbol: 'G$' },
  { code: 'SRD', name: 'Surinamese Dollar', symbol: 'Sr$' },
  { code: 'HTG', name: 'Haitian Gourde', symbol: 'G' },
  { code: 'BND', name: 'Brunei Dollar', symbol: 'B$' },
  { code: 'MOP', name: 'Macanese Pataca', symbol: 'MOP$' },
  { code: 'MVR', name: 'Maldivian Rufiyaa', symbol: 'Rf' },
  { code: 'BTN', name: 'Bhutanese Ngultrum', symbol: 'Nu.' },
  { code: 'MKD', name: 'Macedonian Denar', symbol: 'ден' },
  { code: 'BAM', name: 'Bosnia Convertible Mark', symbol: 'KM' },
  { code: 'MDL', name: 'Moldovan Leu', symbol: 'L' },
  { code: 'BYN', name: 'Belarusian Ruble', symbol: 'Br' },
];

// Fallback approximate USD-base rates for offline first-run before live API fetch
export const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  RWF: 1365,
  KES: 129,
  UGX: 3680,
  TZS: 2650,
  ZAR: 18.1,
  NGN: 1620,
  GHS: 15.8,
  ETB: 124,
  EGP: 49.5,
  MAD: 10.0,
  XOF: 604,
  XAF: 604,
  BIF: 2910,
  CDF: 2850,
  ZMW: 27.1,
  BWP: 13.6,
  NAD: 18.1,
  MUR: 46.2,
  AED: 3.6725,
  SAR: 3.75,
  QAR: 3.64,
  KWD: 0.307,
  BHD: 0.376,
  OMR: 0.385,
  JOD: 0.709,
  ILS: 3.65,
  TRY: 34.6,
  INR: 84.4,
  PKR: 278,
  BDT: 119.5,
  LKR: 292,
  NPR: 135,
  CNY: 7.24,
  JPY: 151.5,
  KRW: 1395,
  HKD: 7.78,
  TWD: 32.5,
  SGD: 1.34,
  MYR: 4.45,
  THB: 34.4,
  IDR: 15850,
  PHP: 58.6,
  VND: 25380,
  CAD: 1.4,
  AUD: 1.54,
  NZD: 1.69,
  CHF: 0.88,
  SEK: 10.9,
  NOK: 11.0,
  DKK: 6.86,
  PLN: 4.08,
  CZK: 23.8,
  HUF: 389,
  RON: 4.58,
  BGN: 1.8,
  RSD: 107.8,
  UAH: 41.4,
  RUB: 99,
  BRL: 5.8,
  MXN: 20.3,
  ARS: 1005,
  CLP: 975,
  COP: 4380,
  PEN: 3.77,
  UYU: 42.5,
  CRC: 512,
  DOP: 60.2,
  JMD: 157,
  TTD: 6.78,
  ISK: 137,
  DZD: 133.5,
  TND: 3.12,
  LYD: 4.85,
  SDG: 601,
  SOS: 571,
  DJF: 177.7,
  MWK: 1735,
  MZN: 63.9,
  AOA: 912,
  GMD: 70.5,
  SLL: 22.6,
  LRD: 189,
  CVE: 101.5,
  SCR: 13.8,
  MGA: 4660,
  KMF: 453,
  SZL: 18.1,
  LSL: 18.1,
};

export function formatMoney(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currencyCode,
      maximumFractionDigits: ['RWF', 'UGX', 'BIF', 'JPY', 'KRW', 'VND', 'CLP'].includes(
        currencyCode,
      )
        ? 0
        : 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`;
  }
}

export async function getCachedOrDefaultRates(): Promise<{
  rates: Record<string, number>;
  updatedAt: number | null;
  source: 'cached' | 'builtin';
}> {
  const cached = await db.fxCache.get('latest');
  if (cached && cached.rates) {
    return {
      rates: { ...FALLBACK_USD_RATES, ...cached.rates },
      updatedAt: cached.updatedAt,
      source: 'cached',
    };
  }
  return {
    rates: FALLBACK_USD_RATES,
    updatedAt: null,
    source: 'builtin',
  };
}

export async function refreshLiveFxRates(): Promise<{
  rates: Record<string, number>;
  updatedAt: number;
}> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD');
  if (!res.ok) {
    throw new Error('Could not reach exchange rate service.');
  }
  const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
  if (!data.rates || typeof data.rates !== 'object') {
    throw new Error('Invalid exchange rate response.');
  }
  const merged = { ...FALLBACK_USD_RATES, ...data.rates };
  const updatedAt = Date.now();
  await db.fxCache.put({
    id: 'latest',
    base: 'USD',
    rates: merged,
    updatedAt,
  });
  return { rates: merged, updatedAt };
}

export function convertCurrency(
  amount: number,
  fromCode: string,
  toCode: string,
  usdRates: Record<string, number>,
): number {
  if (fromCode === toCode) return amount;
  const fromRate = usdRates[fromCode] ?? 1;
  const toRate = usdRates[toCode] ?? 1;
  const inUsd = amount / fromRate;
  return inUsd * toRate;
}
