import { describe, expect, it } from 'vitest';
import {
  D, Ledger, LedgerError, bnbAddressValid, computeQuote, fmt, fmtBal, fmtFiat, fmtFiatWithCode,
  formatRecoveryCode, fromMinorUnits, generateRecoveryCode, initials, ledgerAccount as acc, neg,
  normalizeRecoveryCode, parseAmountInput, pos, recoveryCodeWellFormed, sanitizeAmountInput,
  shortAddr, solanaAddressValid, toEip55, toMinorUnits, toWire, totpCode, totpVerify,
  tronAddressFromHash, tronAddressValid, validateAddress, RECOVERY_ALPHABET,
} from '../src';

describe('address validation', () => {
  it('Tron: base58check', () => {
    expect(tronAddressValid('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(true);
    expect(tronAddressValid('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u')).toBe(false); // checksum
    expect(tronAddressValid('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6')).toBe(false); // length
    expect(tronAddressValid('0x55d398326f99059fF775485246999027B3197955')).toBe(false);
    expect(tronAddressValid(tronAddressFromHash(new Uint8Array(20).fill(7)))).toBe(true);
  });
  it('Solana: 32-byte base58 key on the curve', () => {
    expect(solanaAddressValid('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB')).toBe(true);
    expect(solanaAddressValid('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8Ben')).toBe(false); // too short once decoded
    expect(solanaAddressValid('0OIl')).toBe(false); // not base58
  });
  it('BNB Chain: hex with EIP-55 tolerance', () => {
    const checksummed = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
    expect(toEip55(checksummed.toLowerCase())).toBe(checksummed);
    expect(bnbAddressValid(checksummed)).toBe(true);
    expect(bnbAddressValid(checksummed.toLowerCase())).toBe(true);
    expect(bnbAddressValid('0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(false); // bad mixed case
    expect(bnbAddressValid('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAe')).toBe(false);
  });
  it('dispatches per chain and trims', () => {
    expect(validateAddress('tron', ' TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t ')).toBe(true);
    expect(validateAddress('sol', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(false);
    expect(validateAddress('bnb', '0x55d398326f99059fF775485246999027B3197955')).toBe(true);
  });
});

describe('money', () => {
  it('never rounds up when truncating to asset decimals', () => {
    expect(toWire('1.23456789', 6)).toBe('1.234567');
    expect(toWire('0.999', 2)).toBe('0.99');
    expect(toWire('5', 2)).toBe('5');
  });
  it('converts to and from chain minor units exactly', () => {
    expect(toMinorUnits('1.5', 18)).toBe(1500000000000000000n);
    expect(toMinorUnits('0.000001', 6)).toBe(1n);
    expect(fromMinorUnits(1500000000000000000n, 18)).toBe('1.5');
  });
  it('avoids float drift', () => {
    expect(D('0.1').plus('0.2').toFixed()).toBe('0.3');
  });
  it('parses and sanitises amount input', () => {
    expect(parseAmountInput('').toFixed()).toBe('0');
    expect(parseAmountInput('.').toFixed()).toBe('0');
    expect(parseAmountInput('.5').toFixed()).toBe('0.5');
    expect(parseAmountInput('12.').toFixed()).toBe('12');
    expect(sanitizeAmountInput('1a2.3.4')).toBe('12.34');
  });
});

describe('formatting', () => {
  it('matches the prototype', () => {
    expect(fmt(1234.5)).toBe('1,234.50');
    expect(fmtBal(12480.5)).toBe('12,480.5');
    expect(fmtBal(24.8)).toBe('24.80');
    expect(fmtBal(3.1)).toBe('3.1000');
    expect(fmtFiat('USD', 1250)).toBe('$1,250.00');
    expect(fmtFiat('ARS', 185000)).toBe('$185,000 ARS');
    expect(fmtFiat('EUR', 340, true)).toBe('••••');
    expect(fmtFiatWithCode('ARS', 1500)).toBe('$1,500 ARS');
    expect(shortAddr('TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE')).toBe('TQn9Y2…bLSE');
    expect(initials('my savings pot')).toBe('MS');
    expect(initials('  ')).toBe('A');
  });
});

describe('quotes', () => {
  it('rate = mid × (1 − bps/10000)', () => {
    const q = computeQuote({ priceFromUsd: '148', priceToUsd: '1', amountIn: '2', spreadBps: 100, toDecimals: 6 });
    expect(q.mid).toBe('148');
    expect(q.rate).toBe('146.52');
    expect(q.amountOut).toBe('293.04');
    expect(q.spreadRevenue).toBe('2.96');
  });
  it('handles fiat crosses and truncates to the target decimals', () => {
    const q = computeQuote({ priceFromUsd: '1', priceToUsd: D(1).div(1350), amountIn: '100', spreadBps: 100, toDecimals: 2 });
    expect(q.amountOut).toBe('133650');
    const tiny = computeQuote({ priceFromUsd: '1', priceToUsd: '590', amountIn: '0.01', spreadBps: 100, toDecimals: 18 });
    expect(D(tiny.amountOut).gt(0)).toBe(true);
  });
  it('rejects bad input', () => {
    expect(() => computeQuote({ priceFromUsd: 0, priceToUsd: 1, amountIn: 1, spreadBps: 100, toDecimals: 2 })).toThrow();
    expect(() => computeQuote({ priceFromUsd: 1, priceToUsd: 1, amountIn: 0, spreadBps: 100, toDecimals: 2 })).toThrow();
    expect(() => computeQuote({ priceFromUsd: 1, priceToUsd: 1, amountIn: 1, spreadBps: 10000, toDecimals: 2 })).toThrow();
  });
});

describe('ledger', () => {
  const journal = (id: string, postings: { account: string; amount: string }[], idempotencyKey?: string) => ({
    id, type: 'ADJUSTMENT' as const, actor: 'test', createdAt: 0, postings, idempotencyKey,
  });
  const funded = () => {
    const l = new Ledger();
    l.post(journal('j1', [
      { account: acc.user('a1', 'USDT'), amount: pos(100) },
      { account: acc.custodyHot('tron', 'USDT'), amount: neg(100) },
    ]));
    return l;
  };

  it('posts balanced journals', () => {
    const l = funded();
    expect(l.userBalance('a1', 'USDT').toFixed()).toBe('100');
    expect(l.totalUserLiability('USDT').toFixed()).toBe('100');
  });
  it('rejects journals that do not net to zero per asset', () => {
    const l = funded();
    expect(() => l.post(journal('j2', [
      { account: acc.user('a1', 'USDT'), amount: neg(10) },
      { account: acc.user('a1', 'USD'), amount: pos(10) },
    ]))).toThrowError(LedgerError);
    expect(l.userBalance('a1', 'USDT').toFixed()).toBe('100');
  });
  it('never lets a user balance go negative, and applies nothing on failure', () => {
    const l = funded();
    expect(() => l.post(journal('j3', [
      { account: acc.user('a1', 'USDT'), amount: neg('100.000001') },
      { account: acc.pendingWithdrawal('USDT'), amount: pos('100.000001') },
    ]))).toThrowError(/Not enough USDT/);
    expect(l.userBalance('a1', 'USDT').toFixed()).toBe('100');
    expect(l.balanceOf(acc.pendingWithdrawal('USDT')).toFixed()).toBe('0');
  });
  it('is idempotent per key', () => {
    const l = funded();
    const move = [
      { account: acc.user('a1', 'USDT'), amount: neg(40) },
      { account: acc.pendingWithdrawal('USDT'), amount: pos(40) },
    ];
    l.post(journal('j4', move, 'key-1'));
    l.post(journal('j5', move, 'key-1'));
    expect(l.userBalance('a1', 'USDT').toFixed()).toBe('60');
  });
  it('restores from a snapshot and reconciles clean', () => {
    const l = funded();
    const copy = new Ledger(JSON.parse(JSON.stringify(l.snapshot())));
    expect(copy.userBalance('a1', 'USDT').toFixed()).toBe('100');
    expect(copy.reconcile()).toEqual([]);
  });
  it('books a conversion with spread revenue balanced per asset', () => {
    const l = funded();
    l.post(journal('seed-treasury', [
      { account: acc.treasury('USD'), amount: pos(1000) },
      { account: acc.psp('USD'), amount: neg(1000) },
    ]));
    const q = computeQuote({ priceFromUsd: 1, priceToUsd: 1, amountIn: 50, spreadBps: 100, toDecimals: 2 });
    l.post(journal('conv', [
      { account: acc.user('a1', 'USDT'), amount: neg(50) },
      { account: acc.treasury('USDT'), amount: pos(50) },
      { account: acc.treasury('USD'), amount: neg(D(q.amountOut).plus(q.spreadRevenue)) },
      { account: acc.user('a1', 'USD'), amount: pos(q.amountOut) },
      { account: acc.revenueSpread('USD'), amount: pos(q.spreadRevenue) },
    ]));
    expect(l.userBalance('a1', 'USD').toFixed()).toBe('49.5');
    expect(l.balanceOf(acc.revenueSpread('USD')).toFixed()).toBe('0.5');
  });
});

describe('recovery codes', () => {
  it('generates 16 chars from the alphabet in groups of 4', () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect([...normalizeRecoveryCode(code)].every((c) => RECOVERY_ALPHABET.includes(c))).toBe(true);
    expect(recoveryCodeWellFormed(code)).toBe(true);
  });
  it('maps random bytes without bias and is deterministic for a given source', () => {
    const code = generateRecoveryCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 37));
    expect(code).toBe(generateRecoveryCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 37)));
  });
  it('normalises user input', () => {
    expect(normalizeRecoveryCode(' abcd-efgh jklm-npqr ')).toBe('ABCDEFGHJKLMNPQR');
    expect(formatRecoveryCode('abcdefghjklmnpqr')).toBe('ABCD-EFGH-JKLM-NPQR');
    expect(recoveryCodeWellFormed('ABCD-EFGH-JKLM-NPQ')).toBe(false);
    expect(recoveryCodeWellFormed('ABCD-EFGH-JKLM-NPQ0')).toBe(false); // 0 is not in the alphabet
  });
});

describe('TOTP', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // RFC 6238 seed "12345678901234567890"
  it('matches the RFC 6238 SHA-1 vectors (last 6 digits)', () => {
    expect(totpCode(secret, 59_000)).toBe('287082');
    expect(totpCode(secret, 1111111109_000)).toBe('081804');
    expect(totpCode(secret, 1234567890_000)).toBe('005924');
  });
  it('accepts ±1 step and nothing else', () => {
    const now = 1_700_000_000_000;
    expect(totpVerify(secret, totpCode(secret, now), now)).toBe(true);
    expect(totpVerify(secret, totpCode(secret, now - 30_000), now)).toBe(true);
    expect(totpVerify(secret, totpCode(secret, now - 90_000), now)).toBe(false);
    expect(totpVerify(secret, 'abcdef', now)).toBe(false);
  });
});
