// Display formatting — ported from the prototype so screens read identically.
import { getFiat, isFiat, type FiatCode } from './catalog';

export const HIDDEN = '••••';

const num = (n: number | string) => (typeof n === 'number' ? n : Number(n));

export const fmt = (n: number | string, d = 2) =>
  num(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Crypto balances: 1 decimal from 1,000 up, 4 below 10, otherwise 2. */
export const fmtBal = (n: number | string) => {
  const v = num(n);
  return v >= 1000 ? fmt(v, 1) : fmt(v, v < 10 ? 4 : 2);
};

/** "$1,250.00", "€340.00", "$185,000 ARS". */
export function fmtFiat(code: FiatCode, n: number | string, hide = false): string {
  if (hide) return HIDDEN;
  const f = getFiat(code);
  return f.sign + fmt(n, f.displayDecimals) + (code === 'ARS' ? ' ARS' : '');
}

/** Always carries the currency code — used in confirmations: "$1,000.00 USD". */
export function fmtFiatWithCode(code: FiatCode, n: number | string): string {
  const f = getFiat(code);
  return f.sign + fmt(n, f.displayDecimals) + ' ' + code;
}

/** Amount of any asset without unit: fiat by currency decimals, crypto by balance rules. */
export const fmtAssetAmount = (sym: string, n: number | string) =>
  isFiat(sym) ? fmt(n, getFiat(sym).displayDecimals) : fmtBal(n);

export const fmtUsdPrice = (p: number | string, precise = false) => {
  const v = num(p);
  return '$' + (v < 1 ? v.toFixed(precise ? 4 : 3) : fmt(v));
};

export const fmtPct = (p: number | string, d = 1) => {
  const v = num(p);
  return (v > 0 ? '+' : '') + v.toFixed(d) + '%';
};

export const shortAddr = (a: string) => (a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a);

export const initials = (n: string) =>
  n.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'A';

export const fmtWhen = (ts: number) => {
  const d = new Date(ts);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ' · ' +
    d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  );
};

export const fmtWhenFull = (ts: number) =>
  new Date(ts).toLocaleString('en-US', {
    weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

/** Show only the last 4 characters: "••••3456". */
export const maskTail = (v: string) => '••••' + v.replace(/\s/g, '').slice(-4);
