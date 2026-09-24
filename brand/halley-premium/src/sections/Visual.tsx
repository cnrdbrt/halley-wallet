import {
  ArrowDown, ArrowLeftRight, ArrowUpRight, Bell, BusFront, ChevronLeft, ChevronRight, Clock, Copy, CreditCard, Download, Eye, Gamepad2,
  House, Info, List, Pause, QrCode, Settings, ShieldCheck, Smartphone, UserRound, Wifi, Zap,
} from 'lucide-react';
import { BRAND, COLORS, CONTRAST_PAIRS, MOTION, RADII, SPACE, TRANSLUCENT, TYPE, contrast, fmtRatio } from '../brand/tokens';
import { ArsIcon, BnbIcon, EurIcon, HalleyLockup, HalleyMark, SolIcon, TrxIcon, UsdIcon, UsdtIcon } from '../ui/marks';
import { Section, Sub } from '../ui/doc';

export function Logo() {
  return (
    <Section id="logo" eyebrow="Logo" title="La H de Halley" lede="Un círculo Naranja Halley con una H geométrica blanca. Es el isotipo; junto a la palabra “Halley” forma el logotipo. La construcción de abajo es una propuesta que formaliza la H que ya usa la app.">
      <div className="doc-grid-2">
        <div className="logo-stage">
          <HalleyLockup size={64} />
          <span className="logo-cap">Logotipo sobre Fondo</span>
        </div>
        <div className="logo-stage logo-stage--grid">
          <svg viewBox="-20 -20 140 140" width="260" height="260" role="img" aria-label="Construcción del isotipo">
            <rect x="-20" y="-20" width="140" height="140" fill="none" />
            {Array.from({ length: 11 }, (_, i) => (
              <g key={i} stroke="rgba(255,255,255,0.06)" strokeWidth="0.4">
                <line x1={i * 10} y1="0" x2={i * 10} y2="100" />
                <line x1="0" y1={i * 10} x2="100" y2={i * 10} />
              </g>
            ))}
            <rect x="-12.5" y="-12.5" width="125" height="125" fill="none" stroke="#ff5c1a" strokeDasharray="2 2" strokeWidth="0.6" />
            <circle cx="50" cy="50" r="50" fill="#ff5c1a" />
            <rect x="31" y="28" width="12" height="44" rx="2.5" fill="#fff" />
            <rect x="57" y="28" width="12" height="44" rx="2.5" fill="#fff" />
            <rect x="41" y="44.5" width="18" height="11" fill="#fff" />
            <g fill="#a8a6a3" fontSize="5" fontFamily="JetBrains Mono, monospace">
              <text x="31" y="24">12</text>
              <text x="44" y="42">18 × 11</text>
              <text x="72" y="52">44</text>
              <text x="-11" y="-14">¼ ⌀</text>
            </g>
          </svg>
          <span className="logo-cap">Retícula de 100: barras de 12 × 44, travesaño de 18 × 11. Área de respeto: ¼ del diámetro.</span>
        </div>
      </div>
      <div className="doc-grid-4" style={{ marginTop: 16 }}>
        <div className="logo-var"><HalleyMark size={56} /><span>Color · uso principal</span></div>
        <div className="logo-var"><HalleyMark size={56} mono="white" /><span>Blanco · sobre fotos o grafito</span></div>
        <div className="logo-var logo-var--light"><HalleyMark size={56} mono="ink" /><span>Tinta · impresos claros</span></div>
        <div className="logo-var">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <HalleyMark size={20} /><HalleyMark size={28} /><HalleyMark size={40} />
          </div>
          <span>Mínimo 20 px · en la app 22, 28 y 40 px</span>
        </div>
      </div>
      <Sub title="Usos incorrectos">
        <div className="doc-grid-4">
          <div className="logo-dont"><HalleyMark size={52} style={{ transform: 'scaleX(1.45)' }} /><span>No deformar</span></div>
          <div className="logo-dont">
            <svg width="52" height="52" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" fill="none" stroke="#ff5c1a" strokeWidth="5" /><rect x="31" y="28" width="12" height="44" fill="#ff5c1a" /><rect x="57" y="28" width="12" height="44" fill="#ff5c1a" /><rect x="41" y="44.5" width="18" height="11" fill="#ff5c1a" /></svg>
            <span>No usar en contorno</span>
          </div>
          <div className="logo-dont">
            <svg width="52" height="52" viewBox="0 0 100 100"><defs><linearGradient id="bad-g" x1="0" x2="1"><stop offset="0" stopColor="#ff5c1a" /><stop offset="1" stopColor="#a13bff" /></linearGradient></defs><circle cx="50" cy="50" r="50" fill="url(#bad-g)" /><rect x="31" y="28" width="12" height="44" fill="#fff" /><rect x="57" y="28" width="12" height="44" fill="#fff" /><rect x="41" y="44.5" width="18" height="11" fill="#fff" /></svg>
            <span>Sin degradés ni otros colores</span>
          </div>
          <div className="logo-dont" style={{ background: BRAND.orange }}><HalleyMark size={52} /><span style={{ color: BRAND.ink }}>No sobre naranja</span></div>
        </div>
      </Sub>
    </Section>
  );
}

const PROPORTION = [
  { label: 'Fondo', pct: 58, color: '#141312' },
  { label: 'Superficies', pct: 27, color: '#282726' },
  { label: 'Texto', pct: 11, color: '#f5f4f2' },
  { label: 'Naranja', pct: 4, color: BRAND.orange },
];

export function Color() {
  const neutrals = COLORS.filter((c) => ['--hp-bg', '--hp-surface-1', '--hp-surface-2', '--hp-surface-3'].includes(c.css));
  const texts = COLORS.filter((c) => c.css.startsWith('--hp-text'));
  const accents = COLORS.filter((c) => c.css.startsWith('--hp-accent') || c.css === '--hp-ink');
  const states = COLORS.filter((c) => ['--hp-positive', '--hp-negative', '--hp-warning'].includes(c.css));
  return (
    <Section id="color" eyebrow="Color" title="Grafito y un solo naranja" lede="Un tema oscuro único. El grafito se inclina apenas hacia el naranja para que el acento no quede pegado. La profundidad sale de tres escalones de superficie, no de sombras.">
      <div className="hero-swatch">
        <div className="hero-swatch-orange"><span>Naranja Halley</span><b>#FF5C1A</b><small>El mismo naranja de la landing original</small></div>
        <div className="hero-swatch-steps">
          {neutrals.map((c) => (
            <div key={c.css} style={{ background: c.value }}><span>{c.name}</span><b>{c.value.toUpperCase()}</b></div>
          ))}
        </div>
      </div>

      <Sub title="Proporción" note="Objetivo para una pantalla típica. El naranja no pasa del 5 %: un botón principal o el QR, nunca los dos llenos en la misma vista.">
        <div className="proportion" role="img" aria-label="Fondo 58 %, superficies 27 %, texto 11 %, naranja 4 %">
          {PROPORTION.map((p) => <span key={p.label} style={{ flexGrow: p.pct, background: p.color }} />)}
        </div>
        <div className="proportion-legend">{PROPORTION.map((p) => <span key={p.label}><i style={{ background: p.color }} />{p.label} {p.pct} %</span>)}</div>
      </Sub>

      <div className="doc-grid-2">
        <Sub title="Texto y acento"><TokenList items={[...texts, ...accents]} /></Sub>
        <Sub title="Estados y transparencias"><TokenList items={[...states, ...TRANSLUCENT]} /></Sub>
      </div>

      <Sub title="Contraste" note="Calculado en esta página con la fórmula WCAG 2.x sobre los valores reales de los tokens.">
        <div className="doc-table-wrap">
          <table className="doc-table">
            <thead><tr><th>Muestra</th><th>Combinación</th><th>Relación</th><th>Resultado</th></tr></thead>
            <tbody>
              {CONTRAST_PAIRS.map((p) => {
                const r = contrast(p.fg, p.bg);
                const need = p.minimum === 'grande' ? 3 : 4.5;
                const ok = r >= need;
                return (
                  <tr key={p.label}>
                    <td><span className="contrast-chip" style={{ background: p.bg, color: p.fg }}>Aa 12,50</span></td>
                    <td>{p.label}</td>
                    <td className="hp-num"><b>{fmtRatio(r)}</b></td>
                    <td><span className={'hp-badge ' + (ok ? 'hp-badge--positive' : 'sev-high')}>{ok ? `AA${p.minimum === 'grande' ? ' texto grande' : ''}` : 'No cumple'}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Sub>
    </Section>
  );
}

function TokenList({ items }: { items: { name: string; css: string; value: string; role: string }[] }) {
  return (
    <ul className="tokens">
      {items.map((c) => (
        <li key={c.css}>
          <span className="tok-swatch" style={{ background: c.value }} />
          <div>
            <b>{c.name}</b> <code>{c.css}</code>
            <p>{c.role}</p>
          </div>
          <code className="tok-value">{c.value}</code>
        </li>
      ))}
    </ul>
  );
}

export function Typography() {
  return (
    <Section id="tipografia" eyebrow="Tipografía" title="Manrope, con cifras que no bailan" lede="Manrope es la tipografía original de la marca y cubre toda la interfaz. JetBrains Mono aparece solo donde un carácter mal leído cuesta plata: direcciones, CBU, códigos. Todos los montos usan cifras tabulares.">
      <div className="doc-grid-2">
        <div className="font-card">
          <span className="font-big">Aa</span>
          <div>
            <b>Manrope</b>
            <p>400 · 500 · 600 · 700 · 800</p>
            <p className="font-weights"><span style={{ fontWeight: 400 }}>Saldo</span> <span style={{ fontWeight: 500 }}>Saldo</span> <span style={{ fontWeight: 600 }}>Saldo</span> <span style={{ fontWeight: 700 }}>Saldo</span> <span style={{ fontWeight: 800 }}>Saldo</span></p>
          </div>
        </div>
        <div className="font-card">
          <span className="font-big mono">0O</span>
          <div>
            <b>JetBrains Mono</b>
            <p>400 · 500 · direcciones, CBU, códigos</p>
            <p className="mono-sample">0000003100012345678901</p>
            <p className="mono-sample">TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE</p>
          </div>
        </div>
      </div>
      <Sub title="Escala">
        <div className="type-scale">
          {TYPE.map((t) => (
            <div key={t.css} className="type-row">
              <div className="type-meta">
                <b>{t.name}</b>
                <code>.{t.css}</code>
                <span className="hp-num">{t.size} / {t.line} · {t.weight}</span>
              </div>
              <div className={t.css} style={t.css === 'hp-t-cta' ? { color: '#fff', background: BRAND.orange, padding: '10px 22px', borderRadius: 999, justifySelf: 'start' } : undefined}>{t.sample}</div>
              <p className="type-use">{t.use}</p>
            </div>
          ))}
        </div>
      </Sub>
    </Section>
  );
}

const ICONS = [
  { c: ArrowDown, n: 'Ingresar' }, { c: ArrowUpRight, n: 'Enviar' }, { c: ArrowLeftRight, n: 'Cambiar' }, { c: QrCode, n: 'Pagar' },
  { c: House, n: 'Inicio' }, { c: CreditCard, n: 'Tarjetas' }, { c: List, n: 'Movimientos' }, { c: UserRound, n: 'Perfil' },
  { c: Bell, n: 'Avisos' }, { c: Eye, n: 'Mostrar' }, { c: ChevronLeft, n: 'Volver' }, { c: ChevronRight, n: 'Entrar' },
  { c: Clock, n: 'Cotización' }, { c: Info, n: 'Nota' }, { c: Copy, n: 'Copiar' }, { c: Download, n: 'Exportar' },
  { c: ShieldCheck, n: 'Seguridad' }, { c: Pause, n: 'Pausar' }, { c: Settings, n: 'Ajustes' }, { c: Zap, n: 'Luz' },
  { c: Smartphone, n: 'Celular' }, { c: Wifi, n: 'Internet' }, { c: BusFront, n: 'Transporte' }, { c: Gamepad2, n: 'Gaming' },
];

export function Icons() {
  return (
    <Section id="iconos" eyebrow="Iconografía" title="Trazo fino, un solo estilo" lede="Íconos lineales (Lucide) de 1,75 px de trazo. Naranja solo en las acciones rápidas; en listas, encabezados y barra van en color de texto. Las monedas llevan su logo a color.">
      <div className="icon-grid">
        {ICONS.map(({ c: I, n }, i) => (
          <div key={n} className="icon-cell">
            <I size={24} strokeWidth={1.75} color={i < 3 ? BRAND.orange : undefined} />
            <span>{n}</span>
          </div>
        ))}
      </div>
      <div className="doc-grid-2" style={{ marginTop: 16 }}>
        <Sub title="Tamaños">
          <div className="icon-sizes">
            {[18, 22, 24, 28].map((s) => (
              <div key={s}><ArrowUpRight size={s} strokeWidth={1.75} /><span className="hp-num">{s} px</span></div>
            ))}
          </div>
          <p className="doc-note">18 en notas y pies · 22 en acciones y servicios · 24 en barra y encabezado · 28 en el QR central.</p>
        </Sub>
        <Sub title="Activos">
          <div className="asset-row">
            {[
              [UsdtIcon, 'USDT'], [TrxIcon, 'TRX'], [SolIcon, 'SOL'], [BnbIcon, 'BNB'], [UsdIcon, 'USD'], [EurIcon, 'EUR'], [ArsIcon, 'ARS'],
            ].map(([I, n]) => {
              const Icon = I as typeof UsdtIcon;
              return <div key={n as string}><Icon size={40} /><span>{n as string}</span></div>;
            })}
          </div>
          <p className="doc-note">Círculo de 40 px en filas, 44 px en “Pagás con”, 18 px dentro del selector. Versiones simplificadas para este manual; en la app se usan los logos oficiales de cada activo.</p>
        </Sub>
      </div>
    </Section>
  );
}

export function Shape() {
  return (
    <Section id="forma" eyebrow="Forma, espacio y movimiento" title="Aire antes que bordes" lede="Radios medios y constantes, espacios en base 4 y un margen lateral de 16 px. Los bordes son líneas al 7 % de blanco: se sienten más de lo que se ven.">
      <div className="doc-grid-2">
        <Sub title="Radios">
          <div className="radii">
            {RADII.map((r) => (
              <div key={r.css}>
                <span style={{ borderRadius: Math.min(r.value, 40) }} />
                <b className="hp-num">{r.value === 999 ? 'pastilla' : r.value + ' px'}</b>
                <small>{r.use}</small>
              </div>
            ))}
          </div>
        </Sub>
        <Sub title="Espacios">
          <div className="spaces">
            {SPACE.map((s) => (
              <div key={s}><span style={{ width: s * 2.4 }} /><b className="hp-num">{s}</b></div>
            ))}
          </div>
          <p className="doc-note">8–12 dentro de un grupo · 16 entre bloques · 18–24 entre secciones · 16 de margen lateral.</p>
        </Sub>
      </div>
      <div className="doc-grid-2">
        <Sub title="Profundidad sin sombras" note="Cada nivel se apoya en el anterior. Las sombras quedan solo para lo que flota: el QR central y las hojas.">
          <div className="depth">
            <div style={{ background: '#141312' }}>Fondo
              <div style={{ background: '#1e1d1c' }}>Superficie 1 · contenedor
                <div style={{ background: '#282726' }}>Superficie 2 · elemento
                  <div style={{ background: '#343331' }}>Superficie 3 · control</div>
                </div>
              </div>
            </div>
          </div>
        </Sub>
        <Sub title="Movimiento" note="Solo al interactuar. Con “reducir movimiento” activado, todo pasa a 0 ms.">
          <div className="doc-table-wrap">
            <table className="doc-table">
              <tbody>{MOTION.map((m) => <tr key={m.css}><td><code>{m.css}</code></td><td className="hp-num"><b>{m.value}</b></td><td className="hp-2">{m.use}</td></tr>)}</tbody>
            </table>
          </div>
        </Sub>
      </div>
    </Section>
  );
}
