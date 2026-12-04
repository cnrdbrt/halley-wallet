// Halley Premium · fuente de verdad de los tokens.
// Todo lo que muestra el manual (muestras, contrastes, CSS exportado) sale de acá.

export type ColorToken = { name: string; css: string; value: string; role: string };

export const BRAND = {
  orange: '#ff5c1a',
  orangeHover: '#ff7433',
  orangePressed: '#e64e10',
  ink: '#131210',
  white: '#ffffff',
};

// Grafito cálido: cada gris se inclina 1–2 puntos hacia el naranja.
export const COLORS: ColorToken[] = [
  { name: 'Fondo', css: '--hp-bg', value: '#141312', role: 'Fondo de todas las pantallas y área de respeto del QR central.' },
  { name: 'Superficie 1', css: '--hp-surface-1', value: '#1e1d1c', role: 'Contenedores: listas, secciones, barra inferior, resúmenes.' },
  { name: 'Superficie 2', css: '--hp-surface-2', value: '#282726', role: 'Elementos dentro de un contenedor: acciones rápidas, teclas, filas elegibles.' },
  { name: 'Superficie 3', css: '--hp-surface-3', value: '#343331', role: 'Controles: selector de moneda, chips, estado presionado.' },
  { name: 'Texto', css: '--hp-text', value: '#f5f4f2', role: 'Montos, títulos y texto principal.' },
  { name: 'Texto 2', css: '--hp-text-2', value: '#a8a6a3', role: 'Rótulos, subtítulos de fila, valores secundarios.' },
  { name: 'Texto 3', css: '--hp-text-3', value: '#8a8784', role: 'Pies, estados deshabilitados, marcas de agua.' },
  { name: 'Naranja Halley', css: '--hp-accent', value: BRAND.orange, role: 'Acción principal, ítem activo, íconos de acción. Máximo un bloque lleno por pantalla.' },
  { name: 'Naranja hover', css: '--hp-accent-hover', value: BRAND.orangeHover, role: 'Hover del botón principal.' },
  { name: 'Naranja presionado', css: '--hp-accent-pressed', value: BRAND.orangePressed, role: 'Estado presionado del botón principal.' },
  { name: 'Tinta', css: '--hp-ink', value: BRAND.ink, role: 'Texto chico sobre naranja (etiquetas, insignias).' },
  { name: 'Positivo', css: '--hp-positive', value: '#3ddc84', role: 'Variaciones positivas, rendimientos, confirmaciones.' },
  { name: 'Negativo', css: '--hp-negative', value: '#ff6b6b', role: 'Variaciones negativas y errores.' },
  { name: 'Aviso', css: '--hp-warning', value: '#f5b90b', role: 'Estados pendientes y advertencias.' },
];

export const TRANSLUCENT: ColorToken[] = [
  { name: 'Línea', css: '--hp-line', value: 'rgba(255,255,255,0.07)', role: 'Separadores y borde de contenedores.' },
  { name: 'Línea fuerte', css: '--hp-line-strong', value: 'rgba(255,255,255,0.12)', role: 'Borde de controles e insignias.' },
  { name: 'Tinte naranja', css: '--hp-accent-tint', value: 'rgba(255,92,26,0.14)', role: 'Fondo de elemento elegido, insignia de acento.' },
  { name: 'Tinte positivo', css: '--hp-positive-tint', value: 'rgba(61,220,132,0.14)', role: 'Fondo de "Generaste +…" y confirmaciones.' },
  { name: 'Tinte negativo', css: '--hp-negative-tint', value: 'rgba(255,107,107,0.14)', role: 'Fondo de avisos de error.' },
  { name: 'Velo', css: '--hp-scrim', value: 'rgba(8,8,7,0.72)', role: 'Detrás de hojas y diálogos.' },
];

export const colorValue = (css: string) =>
  [...COLORS, ...TRANSLUCENT].find((c) => c.css === css)?.value ?? '#000';

export type TypeToken = {
  name: string; css: string; size: number; line: number; weight: number; tracking: string; use: string; sample: string; tnum?: boolean;
};

export const FONT = {
  sans: "'Manrope', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

export const TYPE: TypeToken[] = [
  { name: 'Monto héroe', css: 'hp-t-hero', size: 36, line: 42, weight: 700, tracking: '-0.02em', tnum: true, use: 'Monto a pagar, monto a cambiar.', sample: 'ARS 12.500,00' },
  { name: 'Saldo', css: 'hp-t-balance', size: 32, line: 38, weight: 700, tracking: '-0.02em', tnum: true, use: 'Saldo de Inicio. Siempre en una sola línea.', sample: 'US$ 3.450,00' },
  { name: 'Saludo', css: 'hp-t-greeting', size: 20, line: 26, weight: 700, tracking: '-0.01em', use: '"Hola" de Inicio y títulos de pantallas de acceso.', sample: 'Hola' },
  { name: 'Título', css: 'hp-t-title', size: 18, line: 24, weight: 700, tracking: '-0.01em', use: 'Título de encabezado, nombre de comercio.', sample: 'Revisá el pago' },
  { name: 'Sección', css: 'hp-t-section', size: 17, line: 22, weight: 700, tracking: '-0.005em', use: 'Encabezados de bloque.', sample: 'Tu dinero' },
  { name: 'Botón', css: 'hp-t-cta', size: 19, line: 24, weight: 700, tracking: '0', use: 'Botón principal. Blanco sobre naranja solo a este tamaño.', sample: 'Confirmar pago' },
  { name: 'Fila', css: 'hp-t-row', size: 15, line: 20, weight: 600, tracking: '0', tnum: true, use: 'Título de fila y monto de fila.', sample: '2.500,00 USDT' },
  { name: 'Cuerpo', css: 'hp-t-body', size: 15, line: 22, weight: 500, tracking: '0', use: 'Texto corrido y opciones.', sample: 'Cambiar moneda' },
  { name: 'Rótulo', css: 'hp-t-label', size: 14, line: 20, weight: 600, tracking: '0', use: 'Acciones rápidas, enlaces, selector.', sample: 'Ingresar' },
  { name: 'Detalle', css: 'hp-t-caption', size: 13, line: 18, weight: 500, tracking: '0', tnum: true, use: 'Subtítulos de fila, rótulos de campo.', sample: 'Tether USD' },
  { name: 'Micro', css: 'hp-t-micro', size: 11, line: 14, weight: 600, tracking: '0.01em', use: 'Barra inferior, servicios, insignias.', sample: 'Movimientos' },
];

export const RADII = [
  { css: '--hp-r-xs', value: 8, use: 'Teclas de porcentaje, código' },
  { css: '--hp-r-sm', value: 10, use: 'Selector de moneda, ícono de comercio chico' },
  { css: '--hp-r-md', value: 14, use: 'Acciones rápidas, teclas, tarjeta visual' },
  { css: '--hp-r-lg', value: 18, use: 'Contenedores y listas' },
  { css: '--hp-r-xl', value: 24, use: 'Hojas y diálogos' },
  { css: '--hp-r-pill', value: 999, use: 'Botón principal, insignias, chips' },
];

export const SPACE = [4, 8, 12, 16, 20, 24, 32, 40];

export const MOTION = [
  { css: '--hp-fast', value: '120ms', use: 'Color y presión' },
  { css: '--hp-base', value: '180ms', use: 'Entradas cortas, cambios de estado' },
  { css: '--hp-slow', value: '260ms', use: 'Hojas que suben' },
  { css: '--hp-ease', value: 'cubic-bezier(0.2, 0, 0, 1)', use: 'Curva única' },
];

// ── Contraste WCAG 2.x calculado sobre los valores reales ──
const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const luminance = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
export const fmtRatio = (r: number) => r.toFixed(2).replace('.', ',') + ':1';

export const CONTRAST_PAIRS: { fg: string; bg: string; label: string; minimum: 'texto' | 'grande' }[] = [
  { fg: '#f5f4f2', bg: '#141312', label: 'Texto sobre Fondo', minimum: 'texto' },
  { fg: '#a8a6a3', bg: '#1e1d1c', label: 'Texto 2 sobre Superficie 1', minimum: 'texto' },
  { fg: '#a8a6a3', bg: '#282726', label: 'Texto 2 sobre Superficie 2', minimum: 'texto' },
  { fg: '#8a8784', bg: '#1e1d1c', label: 'Texto 3 sobre Superficie 1', minimum: 'texto' },
  { fg: BRAND.orange, bg: '#1e1d1c', label: 'Naranja sobre Superficie 1 (enlaces, íconos)', minimum: 'texto' },
  { fg: BRAND.orange, bg: '#282726', label: 'Naranja sobre Superficie 2 (íconos de acción)', minimum: 'texto' },
  { fg: BRAND.ink, bg: BRAND.orange, label: 'Tinta sobre Naranja (texto chico)', minimum: 'texto' },
  { fg: '#ffffff', bg: BRAND.orange, label: 'Blanco sobre Naranja (botón principal, 19 px / 700)', minimum: 'grande' },
  { fg: '#3ddc84', bg: '#1e1d1c', label: 'Positivo sobre Superficie 1', minimum: 'texto' },
  { fg: '#ff6b6b', bg: '#1e1d1c', label: 'Negativo sobre Superficie 1', minimum: 'texto' },
];

// ── CSS de tokens generado ──
export const TOKENS_CSS = `:root {
  color-scheme: dark;
  /* Color */
${[...COLORS, ...TRANSLUCENT].map((c) => `  ${c.css}: ${c.value};`).join('\n')}
  /* Tipografía */
  --hp-font: ${FONT.sans};
  --hp-font-mono: ${FONT.mono};
  /* Forma */
${RADII.map((r) => `  ${r.css}: ${r.value}px;`).join('\n')}
  /* Espacio (base 4) */
${SPACE.map((s, i) => `  --hp-s-${i + 1}: ${s}px;`).join('\n')}
  --hp-gutter: 16px;
  /* Estructura */
  --hp-control-h: 48px;
  --hp-cta-h: 56px;
  --hp-nav-h: 68px;
  --hp-qr: 64px;
  /* Movimiento */
${MOTION.map((m) => `  ${m.css}: ${m.value};`).join('\n')}
}
@media (prefers-reduced-motion: reduce) {
  :root { --hp-fast: 0ms; --hp-base: 0ms; --hp-slow: 0ms; }
}`;

export const TYPE_CSS = TYPE.map(
  (t) =>
    `.${t.css} { font: ${t.weight} ${t.size}px/${t.line}px var(--hp-font); letter-spacing: ${t.tracking};${t.tnum ? ' font-variant-numeric: tabular-nums;' : ''} }`,
).join('\n');

export const TOKENS_JSON = JSON.stringify(
  {
    name: 'Halley Premium',
    version: '1.0.0',
    color: Object.fromEntries([...COLORS, ...TRANSLUCENT].map((c) => [c.css.replace('--hp-', ''), c.value])),
    font: { sans: 'Manrope', mono: 'JetBrains Mono' },
    type: Object.fromEntries(TYPE.map((t) => [t.css.replace('hp-t-', ''), { size: t.size, line: t.line, weight: t.weight, tracking: t.tracking }])),
    radius: Object.fromEntries(RADII.map((r) => [r.css.replace('--hp-r-', ''), r.value])),
    space: SPACE,
    motion: Object.fromEntries(MOTION.map((m) => [m.css.replace('--hp-', ''), m.value])),
  },
  null,
  2,
);
