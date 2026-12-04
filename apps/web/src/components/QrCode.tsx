import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** Real, scannable QR (the prototype drew a placeholder pattern — Appendix C). */
export function QrCode({ value, label, style }: { value: string | undefined; label: string; style?: React.CSSProperties }) {
  const [svg, setSvg] = useState('');

  useEffect(() => {
    let alive = true;
    if (!value) return setSvg('');
    QRCode.toString(value, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0b0c0f', light: '#ffffff' } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(''));
    return () => {
      alive = false;
    };
  }, [value]);

  return (
    <div
      className="qr-box" style={style} role="img" aria-label={label}
      // The markup comes from the qrcode library, never from user-controlled HTML.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
