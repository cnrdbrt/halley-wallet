// Isotipo de Halley e íconos de activos (versiones simplificadas para el manual).
import type { CSSProperties } from 'react';

/** Isotipo: H geométrica blanca sobre círculo Naranja Halley. Retícula 100 × 100. */
export function HalleyMark({ size = 40, mono, style }: { size?: number; mono?: 'white' | 'ink'; style?: CSSProperties }) {
  const circle = mono === 'white' ? '#f5f4f2' : mono === 'ink' ? '#131210' : '#ff5c1a';
  const glyph = mono === 'white' ? '#131210' : '#ffffff';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Halley" style={{ display: 'block', flex: 'none', ...style }}>
      <circle cx="50" cy="50" r="50" fill={circle} />
      <rect x="31" y="28" width="12" height="44" rx="2.5" fill={glyph} />
      <rect x="57" y="28" width="12" height="44" rx="2.5" fill={glyph} />
      <rect x="41" y="44.5" width="18" height="11" fill={glyph} />
    </svg>
  );
}

/** Logotipo: isotipo + "Halley". */
export function HalleyLockup({ size = 40 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.32 }}>
      <HalleyMark size={size} />
      <span style={{ font: `800 ${size * 0.72}px/1 var(--hp-font)`, letterSpacing: '-0.03em', color: 'var(--hp-text)' }}>Halley</span>
    </span>
  );
}

type AssetProps = { size?: number };

export function UsdtIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#26a17b" />
      <path d="M11 11.5h18v4.6h-6.6v3.1c4.6.3 8 1.3 8 2.5s-3.4 2.2-8 2.5V31h-4.8v-6.8c-4.6-.3-8-1.3-8-2.5s3.4-2.2 8-2.5v-3.1H11z" fill="#fff" />
      <ellipse cx="20" cy="21.7" rx="7.2" ry="1.3" fill="#26a17b" />
    </svg>
  );
}

export function UsdIcon({ size = 40 }: AssetProps) {
  const stripes = Array.from({ length: 7 }, (_, i) => <rect key={i} x="0" y={i * 5.72} width="40" height="2.86" fill="#d22f3c" />);
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs><clipPath id="c-usd"><circle cx="20" cy="20" r="20" /></clipPath></defs>
      <g clipPath="url(#c-usd)">
        <rect width="40" height="40" fill="#fff" />
        {stripes}
        <rect width="19" height="20" fill="#2b3a8c" />
        {[3, 8, 13].flatMap((y) => [4, 9, 14].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" fill="#fff" />))}
      </g>
    </svg>
  );
}

export function ArsIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs><clipPath id="c-ars"><circle cx="20" cy="20" r="20" /></clipPath></defs>
      <g clipPath="url(#c-ars)">
        <rect width="40" height="40" fill="#fff" />
        <rect width="40" height="13.3" fill="#74acdf" />
        <rect y="26.7" width="40" height="13.3" fill="#74acdf" />
        <circle cx="20" cy="20" r="3.4" fill="#f6b40e" />
      </g>
    </svg>
  );
}

export function SolIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="g-sol" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#9945ff" />
          <stop offset="1" stopColor="#14f195" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill="#101010" />
      <path d="M13 12.5h15.5l-2.5 3H10.5zM10.5 18.5H26l2.5 3H13zM13 24.5h15.5l-2.5 3H10.5z" fill="url(#g-sol)" />
    </svg>
  );
}

export function BnbIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#f3ba2f" />
      <path d="M20 10.5l3.6 3.6-3.6 3.6-3.6-3.6zM13.4 17.1L17 20.7l-3.6 3.6-3.6-3.6zM26.6 17.1l3.6 3.6-3.6 3.6-3.6-3.6zM20 23.7l3.6 3.6-3.6 3.6-3.6-3.6zM20 17.4l3.3 3.3-3.3 3.3-3.3-3.3z" fill="#fff" />
    </svg>
  );
}

export function TrxIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#eb0029" />
      <path d="M11 12l19 3.6-8.6 13.4zM13.6 14.4l6.6 11.8.5-6.4zM22.4 19.6l-.6 6.8 5.2-8.3zM15.6 14.2l7.4 4.6 3.6-2.1z" fill="#fff" />
    </svg>
  );
}

export function EurIcon({ size = 40 }: AssetProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#1f3f9a" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <circle key={i} cx={20 + Math.cos(a) * 9} cy={20 + Math.sin(a) * 9} r="1.4" fill="#ffcc00" />;
      })}
    </svg>
  );
}
