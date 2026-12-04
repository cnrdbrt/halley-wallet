// Banking validators — ported 1:1 from the prototype (HALLEY-SPEC Appendix A).

export const digits = (s = '') => s.replace(/\D/g, '');

export function cbuValid(v: string): boolean {
  v = digits(v);
  if (v.length !== 22) return false;
  const w1 = [7, 1, 3, 9, 7, 1, 3];
  const w2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
  const b1 = v.slice(0, 8);
  const b2 = v.slice(8);
  const c1 = (10 - (w1.reduce((a, w, i) => a + w * +b1[i], 0) % 10)) % 10;
  const c2 = (10 - (w2.reduce((a, w, i) => a + w * +b2[i], 0) % 10)) % 10;
  return c1 === +b1[7] && c2 === +b2[13];
}

export function cuitValid(v: string): boolean {
  v = digits(v);
  if (v.length !== 11) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let c = 11 - (w.reduce((a, x, i) => a + x * +v[i], 0) % 11);
  if (c === 11) c = 0;
  if (c === 10) c = 9;
  return c === +v[10];
}

export const aliasValid = (v = '') => /^[a-zA-Z0-9.\-]{6,20}$/.test(v);

export function abaValid(v: string): boolean {
  v = digits(v);
  if (v.length !== 9) return false;
  const d = [...v].map(Number);
  return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}

export function ibanValid(v: string): boolean {
  v = (v || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  const r = v.slice(4) + v.slice(0, 4);
  let rem = 0;
  for (const ch of r) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of n) rem = (rem * 10 + +d) % 97;
  }
  return rem === 1;
}

export const bicValid = (v = '') => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.toUpperCase());

export const fmtIban = (v = '') =>
  v.replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();

export const fmtCuit = (v = '') => {
  const d = digits(v).slice(0, 11);
  return d.length > 10
    ? d.slice(0, 2) + '-' + d.slice(2, 10) + '-' + d.slice(10)
    : d.length > 2
      ? d.slice(0, 2) + '-' + d.slice(2)
      : d;
};
