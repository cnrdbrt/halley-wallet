/** BIN catalogue from Cryptocardium public docs (cryptocardium.com/docs — Cards). Do not invent BINs. */
export const CCM_BINS = [
  { bin: '416842', name: 'Visa Business', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'Ad spend (3-D Secure)' },
  { bin: '557213', name: 'Mastercard World', brand: 'mastercard' as const, type: 'virtual' as const, bestFor: 'Multi-currency, premium' },
  { bin: '489517', name: 'Visa Platinum', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'Apple & Google Pay' },
  { bin: '472305', name: 'Visa Corporate', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'SaaS subscriptions' },
  { bin: '448585', name: 'Visa Gold', brand: 'visa' as const, type: 'physical' as const, bestFor: 'Physical only (3-D Secure)' },
] as const;

export const DEFAULT_VIRTUAL_BIN = '489517';
/** Docs + llms.txt: virtual issuance $2, load fee 2% flat, top-up $100–$50,000, physical shipping $20. */
export const ISSUE_VIRTUAL_USD = '2';
export const ISSUE_PHYSICAL_USD = '20';
export const LOAD_FEE_BPS = 200;
export const TOPUP_MIN_USD = 100;
export const TOPUP_MAX_USD = 50_000;

export function binOf(bin: string) {
  return CCM_BINS.find((b) => b.bin === bin);
}
