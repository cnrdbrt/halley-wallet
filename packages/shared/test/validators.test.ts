import { describe, expect, it } from 'vitest';
import {
  abaValid, aliasValid, bicValid, cbuValid, cuitValid, fmtCuit, fmtIban, ibanValid,
  validateBankForm, emptyBankForm, bankFormToBeneficiary, beneficiaryDetails, beneficiaryShort,
  withdrawSummaryRows, ibanCountryHint, cbuBankHint, routingBankHint,
} from '../src';

// Independent check-digit builders so the vectors are not derived from the code under test.
function makeCbu(bank: string, branch: string, account: string) {
  const b1 = bank + branch; // 7 digits
  const s1 = [7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + w * Number(b1[i]), 0);
  const c1 = (10 - (s1 % 10)) % 10;
  const s2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + w * Number(account[i]), 0);
  const c2 = (10 - (s2 % 10)) % 10;
  return b1 + c1 + account + c2;
}
function makeCuit(first10: string) {
  const s = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((a, w, i) => a + w * Number(first10[i]), 0);
  let c = 11 - (s % 11);
  if (c === 11) c = 0;
  if (c === 10) c = 9;
  return first10 + c;
}

describe('CBU / CVU', () => {
  const cbu = makeCbu('285', '0590', '9400904181352');
  it('accepts a number with correct check digits', () => {
    expect(cbu).toHaveLength(22);
    expect(cbuValid(cbu)).toBe(true);
    expect(cbuValid(makeCbu('000', '0003', '1000123456789'))).toBe(true);
  });
  it('rejects wrong length and wrong check digits', () => {
    expect(cbuValid(cbu.slice(0, 21))).toBe(false);
    const bad = cbu.slice(0, 7) + ((Number(cbu[7]) + 1) % 10) + cbu.slice(8);
    expect(cbuValid(bad)).toBe(false);
    const bad2 = cbu.slice(0, 21) + ((Number(cbu[21]) + 1) % 10);
    expect(cbuValid(bad2)).toBe(false);
  });
  it('ignores separators', () => {
    expect(cbuValid(cbu.slice(0, 8) + ' ' + cbu.slice(8))).toBe(true);
  });
});

describe('CUIT / CUIL', () => {
  it('validates the mod-11 check digit', () => {
    const cuit = makeCuit('2012345678');
    expect(cuitValid(cuit)).toBe(true);
    expect(cuitValid(fmtCuit(cuit))).toBe(true);
    expect(cuitValid(cuit.slice(0, 10) + ((Number(cuit[10]) + 1) % 10))).toBe(false);
    expect(cuitValid('123')).toBe(false);
  });
  it('formats as XX-XXXXXXXX-X while typing', () => {
    expect(fmtCuit('20')).toBe('20');
    expect(fmtCuit('2012345')).toBe('20-12345');
    expect(fmtCuit('20123456786')).toBe('20-12345678-6');
  });
});

describe('alias', () => {
  it('is 6–20 of letters, digits, dots, hyphens', () => {
    expect(aliasValid('juan.perez.mp')).toBe(true);
    expect(aliasValid('short')).toBe(false);
    expect(aliasValid('has space.mp')).toBe(false);
    expect(aliasValid('a'.repeat(21))).toBe(false);
  });
});

describe('ABA routing', () => {
  it('validates the checksum', () => {
    for (const ok of ['021000021', '026009593', '121000248', '084106768']) expect(abaValid(ok)).toBe(true);
    expect(abaValid('021000022')).toBe(false);
    expect(abaValid('12345')).toBe(false);
  });
  it('hints the bank', () => {
    expect(routingBankHint('021000021')).toBe('JPMorgan Chase');
    expect(routingBankHint('021000022')).toMatch(/Checksum/);
    expect(routingBankHint('0210')).toMatch(/checks/);
  });
});

describe('IBAN / BIC', () => {
  it('validates mod-97', () => {
    expect(ibanValid('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(ibanValid('GB82WEST12345698765432')).toBe(true);
    expect(ibanValid('NL91ABNA0417164300')).toBe(true);
    expect(ibanValid('DE89 3704 0044 0532 0130 01')).toBe(false);
    expect(ibanValid('XX')).toBe(false);
  });
  it('groups by 4', () => {
    expect(fmtIban('de89370400440532013000')).toBe('DE89 3704 0044 0532 0130 00');
  });
  it('validates BIC shape', () => {
    expect(bicValid('ABNANL2A')).toBe(true);
    expect(bicValid('DEUTDEFF500')).toBe(true);
    expect(bicValid('ABNANL2')).toBe(false);
  });
  it('hints the country', () => {
    expect(ibanCountryHint('NL91')).toBe('Netherlands · SEPA');
    expect(ibanCountryHint('US12')).toMatch(/not a SEPA/);
    expect(ibanCountryHint('')).toBe('SEPA countries only');
  });
});

describe('withdraw form', () => {
  const cbu = makeCbu('007', '0123', '4000567890123');
  const cuit = makeCuit('2722333444');

  it('reports the prototype error copy per field', () => {
    expect(validateBankForm('ARS', emptyBankForm())).toEqual({
      cbu: 'CBU/CVU must be exactly 22 digits',
      cuit: 'Enter a valid 11-digit CUIT/CUIL',
      holder: 'Enter the account holder’s name',
    });
    expect(validateBankForm('USD', { ...emptyBankForm(), usType: 'wire' })).toMatchObject({
      routing: expect.any(String), account: expect.any(String), bankName: 'Enter the bank name',
    });
    expect(validateBankForm('EUR', { ...emptyBankForm(), iban: 'US64SVBKUS6S3300958879', holder: 'Ana Gomez' }).iban).toBeTruthy();
  });

  it('passes valid forms and maps them to beneficiary details', () => {
    const ars = { ...emptyBankForm(), cbu, cuit: fmtCuit(cuit), holder: 'Ana Gomez' };
    expect(validateBankForm('ARS', ars)).toEqual({});
    const d = bankFormToBeneficiary('ARS', ars);
    expect(beneficiaryDetails.safeParse(d).success).toBe(true);
    expect(beneficiaryShort(d)).toBe('CBU ••••' + cbu.slice(-4));
    expect(cbuBankHint(cbu)).toBe('Banco de Galicia');

    const usd = { ...emptyBankForm(), routing: '021000021', account: '9800123456', holder: 'Ana Gomez' };
    expect(validateBankForm('USD', usd)).toEqual({});
    const du = bankFormToBeneficiary('USD', usd);
    expect(beneficiaryDetails.safeParse(du).success).toBe(true);
    expect(beneficiaryShort(du)).toBe('ACH ••••3456');

    const eur = { ...emptyBankForm(), iban: 'NL91 ABNA 0417 1643 00', bic: 'ABNANL2A', holder: 'Ana Gomez' };
    expect(validateBankForm('EUR', eur)).toEqual({});
    expect(beneficiaryDetails.safeParse(bankFormToBeneficiary('EUR', eur)).success).toBe(true);
  });

  it('masks account numbers on the confirm screen', () => {
    const rows = withdrawSummaryRows(
      'USD',
      { ...emptyBankForm(), routing: '021000021', account: '9800123456', holder: 'Ana Gomez' },
      'Main',
    );
    expect(rows.find((r) => r.label === 'Account')?.value).toBe('••••3456');
    expect(rows.find((r) => r.label === 'Routing')?.value).toBe('021000021 · JPMorgan Chase');
  });
});
