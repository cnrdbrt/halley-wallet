// Cash rails — field specs & validation (HALLEY-SPEC §10). Error copy matches the prototype.
import { z } from 'zod';
import type { FiatCode } from './catalog';
import { abaValid, aliasValid, bicValid, cbuValid, cuitValid, digits, fmtIban, ibanValid } from './validators';
import { maskTail } from './format';

export type RailId = 'AR_TRANSFER' | 'US_ACH' | 'US_WIRE' | 'EU_SEPA';

export interface RailInfo {
  currency: FiatCode;
  name: string;
  depositTiming: string;
  withdrawTiming: string;
  minDeposit: number;
}

export const RAILS: Record<FiatCode, RailInfo> = {
  ARS: {
    currency: 'ARS', name: 'Transferencia bancaria (CVU · Vita)', minDeposit: 1000,
    depositTiming: 'Se acredita cuando Vita confirma la transferencia. Desde 50.000 ARS la billetera pasa a USDT (TRC20).',
    withdrawTiming: 'Los pesos no salen por banco: se convierten a USDT y se retiran por TRC20.',
  },
  USD: {
    currency: 'USD', name: 'Bank transfer (ACH / wire)', minDeposit: 10,
    depositTiming: 'ACH 1–3 business days · wire same day',
    withdrawTiming: 'ACH 1–3 business days · wire same business day',
  },
  EUR: {
    currency: 'EUR', name: 'SEPA transfer', minDeposit: 10,
    depositTiming: 'SEPA Instant in seconds, otherwise next business day',
    withdrawTiming: 'SEPA Instant in seconds, otherwise next business day',
  },
};

// Tiny static hint maps from the prototype. Production replaces these with the
// FedACH directory and the BCRA entity list (Appendix C).
export const ABA_BANKS: Record<string, string> = {
  '021000021': 'JPMorgan Chase', '026009593': 'Bank of America', '121000248': 'Wells Fargo',
  '031101279': 'The Bancorp Bank', '084106768': 'Evolve Bank & Trust', '011401533': 'Citizens Bank',
  '322271627': 'Chase (CA)',
};
export const CBU_BANKS: Record<string, string> = {
  '007': 'Banco de Galicia', '011': 'Banco de la Nación Argentina',
  '014': 'Banco de la Provincia de Buenos Aires', '017': 'BBVA Argentina',
  '072': 'Banco Santander Argentina', '191': 'Banco Credicoop', '285': 'Banco Macro',
};

export const SEPA_COUNTRIES: Record<string, string> = {
  AD: 'Andorra', AL: 'Albania', AT: 'Austria', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland',
  CY: 'Cyprus', CZ: 'Czechia', DE: 'Germany', DK: 'Denmark', EE: 'Estonia', ES: 'Spain',
  FI: 'Finland', FR: 'France', GB: 'United Kingdom', GR: 'Greece', HR: 'Croatia', HU: 'Hungary',
  IE: 'Ireland', IS: 'Iceland', IT: 'Italy', LI: 'Liechtenstein', LT: 'Lithuania', LU: 'Luxembourg',
  LV: 'Latvia', MC: 'Monaco', MD: 'Moldova', ME: 'Montenegro', MK: 'North Macedonia', MT: 'Malta',
  NL: 'Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania', RS: 'Serbia',
  SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', SM: 'San Marino', VA: 'Vatican City',
};

export const ibanCountry = (iban: string) => (iban || '').replace(/\s/g, '').slice(0, 2).toUpperCase();

export function cbuBankHint(cbu: string): string {
  const d = digits(cbu);
  if (d.length < 3) return 'Bank or fintech is detected from the first digits';
  if (d.startsWith('000000031')) return 'Mercado Pago (CVU)';
  const code = d.slice(0, 3);
  return CBU_BANKS[code] || (code === '000' ? 'Virtual account (CVU)' : 'Bank code ' + code);
}

export function routingBankHint(routing: string): string {
  if (digits(routing).length !== 9) return 'Found on your checks or bank app';
  return abaValid(routing)
    ? ABA_BANKS[routing] || 'Routing number looks valid'
    : 'Checksum doesn’t match an ABA routing number';
}

export function ibanCountryHint(iban: string): string {
  const c = ibanCountry(iban);
  if (c.length < 2) return 'SEPA countries only';
  return SEPA_COUNTRIES[c] ? SEPA_COUNTRIES[c] + ' · SEPA' : c + ' · not a SEPA country';
}

/** The withdraw form as the user fills it in — one draft shared by all three currencies. */
export interface BankForm {
  arsType: 'cbu' | 'alias';
  cbu: string;
  alias: string;
  cuit: string;
  usType: 'ach' | 'wire';
  routing: string;
  account: string;
  acctType: 'checking' | 'savings';
  bankName: string;
  iban: string;
  bic: string;
  holder: string;
}

export const emptyBankForm = (): BankForm => ({
  arsType: 'cbu', cbu: '', alias: '', cuit: '', usType: 'ach', routing: '', account: '',
  acctType: 'checking', bankName: '', iban: '', bic: '', holder: '',
});

export type BankFormErrors = Partial<Record<keyof BankForm, string>>;

export function validateBankForm(currency: FiatCode, b: BankForm): BankFormErrors {
  const errs: BankFormErrors = {};
  if (currency === 'ARS') {
    if (b.arsType === 'cbu') {
      if (digits(b.cbu).length !== 22) errs.cbu = 'CBU/CVU must be exactly 22 digits';
      else if (!cbuValid(b.cbu)) errs.cbu = 'Check digits don’t match — re-check the number';
    } else if (!aliasValid(b.alias)) {
      errs.alias = 'Alias must be 6–20 letters, numbers, dots or hyphens';
    }
    if (!cuitValid(b.cuit)) errs.cuit = 'Enter a valid 11-digit CUIT/CUIL';
  }
  if (currency === 'USD') {
    if (!abaValid(b.routing)) errs.routing = 'Enter a valid 9-digit ABA routing number';
    const al = digits(b.account).length;
    if (al < 4 || al > 17) errs.account = 'Account number is 4–17 digits';
    if (b.usType === 'wire' && !b.bankName.trim()) errs.bankName = 'Enter the bank name';
  }
  if (currency === 'EUR') {
    if (!ibanValid(b.iban)) errs.iban = 'That IBAN doesn’t pass the checksum';
    else if (!SEPA_COUNTRIES[ibanCountry(b.iban)]) errs.iban = 'That IBAN isn’t from a SEPA country';
    if (b.bic && !bicValid(b.bic)) errs.bic = 'BIC is 8 or 11 characters';
  }
  if (b.holder.trim().length < 3) errs.holder = 'Enter the account holder’s name';
  return errs;
}

// ---- Beneficiary details as stored / sent over the wire (Beneficiary.details) ----

const holderName = z.string().trim().min(3).max(60);

export const arBeneficiary = z
  .object({
    rail: z.literal('AR_TRANSFER'),
    destinationType: z.enum(['CBU_CVU', 'ALIAS']),
    cbu: z.string().optional(),
    alias: z.string().optional(),
    cuit: z.string().refine(cuitValid, 'Invalid CUIT/CUIL'),
    holderName,
  })
  .refine((v) => (v.destinationType === 'CBU_CVU' ? cbuValid(v.cbu ?? '') : aliasValid(v.alias)), {
    message: 'Invalid CBU/CVU or alias',
  });

export const usBeneficiary = z
  .object({
    rail: z.enum(['US_ACH', 'US_WIRE']),
    routingNumber: z.string().refine(abaValid, 'Invalid ABA routing number'),
    accountNumber: z.string().regex(/^\d{4,17}$/),
    accountType: z.enum(['CHECKING', 'SAVINGS']).optional(),
    bankName: z.string().trim().max(60).optional(),
    holderName,
  })
  .refine((v) => (v.rail === 'US_WIRE' ? !!v.bankName : !!v.accountType), {
    message: 'ACH needs an account type; wires need the bank name',
  });

export const euBeneficiary = z.object({
  rail: z.literal('EU_SEPA'),
  iban: z.string().refine((v) => ibanValid(v) && !!SEPA_COUNTRIES[ibanCountry(v)], 'Invalid SEPA IBAN'),
  bic: z.string().refine(bicValid, 'Invalid BIC').optional(),
  holderName,
});

export const beneficiaryDetails = z.union([arBeneficiary, usBeneficiary, euBeneficiary]);
export type BeneficiaryDetails = z.infer<typeof beneficiaryDetails>;

export function bankFormToBeneficiary(currency: FiatCode, b: BankForm): BeneficiaryDetails {
  const holder = b.holder.trim();
  if (currency === 'ARS') {
    return b.arsType === 'cbu'
      ? { rail: 'AR_TRANSFER', destinationType: 'CBU_CVU', cbu: digits(b.cbu), cuit: digits(b.cuit), holderName: holder }
      : { rail: 'AR_TRANSFER', destinationType: 'ALIAS', alias: b.alias, cuit: digits(b.cuit), holderName: holder };
  }
  if (currency === 'USD') {
    return b.usType === 'ach'
      ? {
          rail: 'US_ACH', routingNumber: b.routing, accountNumber: digits(b.account),
          accountType: b.acctType === 'checking' ? 'CHECKING' : 'SAVINGS', holderName: holder,
        }
      : {
          rail: 'US_WIRE', routingNumber: b.routing, accountNumber: digits(b.account),
          bankName: b.bankName.trim(), holderName: holder,
        };
  }
  return {
    rail: 'EU_SEPA', iban: b.iban.replace(/\s/g, '').toUpperCase(),
    ...(b.bic ? { bic: b.bic.toUpperCase() } : {}), holderName: holder,
  };
}

/** Short masked destination for activity rows: "CBU ••••8901", "ACH ••••3456", "IBAN ••••1300". */
export function beneficiaryShort(d: BeneficiaryDetails): string {
  if (d.rail === 'AR_TRANSFER') return d.destinationType === 'CBU_CVU' ? 'CBU ' + maskTail(d.cbu ?? '') : 'alias ' + d.alias;
  if (d.rail === 'EU_SEPA') return 'IBAN ' + maskTail(d.iban);
  return (d.rail === 'US_ACH' ? 'ACH ' : 'wire ') + maskTail(d.accountNumber);
}

/** Rows for the withdrawal confirm screen. Account numbers are masked. */
export function withdrawSummaryRows(currency: FiatCode, b: BankForm, accountName: string) {
  const rows: { label: string; value: string }[] = [{ label: 'From', value: accountName + ' · ' + currency }];
  if (currency === 'ARS') {
    rows.push({
      label: b.arsType === 'cbu' ? 'CBU / CVU' : 'Alias',
      value: b.arsType === 'cbu' ? digits(b.cbu) : b.alias,
    });
    rows.push({ label: 'CUIT / CUIL', value: b.cuit });
  }
  if (currency === 'USD') {
    rows.push({ label: 'Method', value: b.usType === 'ach' ? 'ACH · ' + b.acctType : 'Domestic wire' });
    rows.push({ label: 'Routing', value: b.routing + (ABA_BANKS[b.routing] ? ' · ' + ABA_BANKS[b.routing] : '') });
    rows.push({ label: 'Account', value: maskTail(digits(b.account)) });
    if (b.usType === 'wire') rows.push({ label: 'Bank', value: b.bankName });
  }
  if (currency === 'EUR') {
    rows.push({ label: 'IBAN', value: fmtIban(b.iban) });
    if (b.bic) rows.push({ label: 'BIC', value: b.bic });
  }
  rows.push({ label: 'Holder', value: b.holder });
  return rows;
}
