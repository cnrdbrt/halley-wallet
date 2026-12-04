import { useEffect, useState } from 'react';
import {
  ArrowDown, ArrowDownUp, ArrowLeftRight, ArrowRight, ArrowUpRight, Bell, BusFront, ChevronDown, ChevronLeft, ChevronRight,
  ChevronsUpDown, Clock, Coffee, Delete, Ellipsis, Eye, EyeOff, Gamepad2, Info, Pause, Settings, Smartphone, Wifi, Zap,
} from 'lucide-react';
import { ArsIcon, HalleyMark, SolIcon, UsdIcon, UsdtIcon } from '../ui/marks';
import { Phone } from './Phone';

const ic = { size: 22, strokeWidth: 1.75 } as const;

/* ───────── Inicio ───────── */
export function HomeScreen() {
  const [hide, setHide] = useState(false);
  const m = (v: string) => (hide ? '••••••' : v);
  return (
    <Phone nav active="inicio" label="Inicio">
      <div className="scr">
        <header className="hp-header" style={{ gap: 10 }}>
          <HalleyMark size={40} />
          <span className="hp-t-greeting">Hola</span>
          <span className="hp-badge">Demo</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="hp-icon-btn" aria-label="Notificaciones"><Bell {...ic} /></button>
        </header>

        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="hp-t-caption hp-2">Saldo estimado</span>
            <button type="button" className="hp-icon-btn" style={{ width: 28, height: 28 }} aria-label={hide ? 'Mostrar saldos' : 'Ocultar saldos'} onClick={() => setHide(!hide)}>
              {hide ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span className="hp-t-balance" style={{ whiteSpace: 'nowrap' }}>{m('US$ 3.450,00')}</span>
            <button type="button" className="hp-select">USD <ChevronDown size={16} strokeWidth={2} /></button>
          </div>
          <span className="hp-badge hp-badge--positive" style={{ marginTop: 8 }}>+1,84% hoy</span>
        </div>

        <div className="hp-actions" style={{ marginTop: 18 }}>
          <button type="button" className="hp-action"><ArrowDown {...ic} />Ingresar</button>
          <button type="button" className="hp-action"><ArrowUpRight {...ic} />Enviar</button>
          <button type="button" className="hp-action"><ArrowLeftRight {...ic} />Cambiar</button>
        </div>

        <section className="hp-card hp-card--pad" style={{ marginTop: 16 }}>
          <div className="hp-section-head">
            <span className="hp-section-title">Tu tarjeta</span>
            <button type="button" className="hp-link">Ver tarjeta <ArrowRight size={16} strokeWidth={2} /></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 14, alignItems: 'center' }}>
            <div className="hp-cardvis">
              <div className="hp-cardvis-top"><HalleyMark size={22} /></div>
              <span className="hp-cardvis-num">•••• 4821</span>
            </div>
            <div>
              <span className="hp-t-caption hp-2" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Pagás con <UsdtIcon size={16} /> USDT</span>
              <span className="hp-t-row" style={{ display: 'block', fontSize: 18, lineHeight: '24px', fontWeight: 700, marginTop: 2 }}>{m('US$ 2.500,00')}</span>
            </div>
          </div>
        </section>

        <section style={{ marginTop: 18 }}>
          <div className="hp-section-head">
            <span className="hp-section-title">Tu dinero</span>
            <button type="button" className="hp-link" style={{ color: 'var(--hp-text-2)', fontWeight: 500, fontSize: 13 }}>Valor en USD <ChevronsUpDown size={14} /></button>
          </div>
          <div className="hp-list">
            <AssetRow icon={<UsdtIcon />} sym="USDT" name="Tether USD" amount={m('2.500,00 USDT')} value={m('US$ 2.500,00')} />
            <AssetRow icon={<UsdIcon />} sym="USD" name="Dólar estadounidense" amount={m('650,00 USD')} value={m('US$ 650,00')} />
            <AssetRow icon={<ArsIcon />} sym="ARS" name="Peso argentino" amount={m('ARS 375.000,00')} value={m('US$ 300,00')} />
            <AssetRow icon={<SolIcon />} sym="SOL" name="Solana" soon />
          </div>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 10, marginTop: 16 }}>
          <section className="hp-card" style={{ padding: '12px 10px 10px' }}>
            <div className="hp-section-head" style={{ marginBottom: 8, padding: '0 4px' }}>
              <span className="hp-t-label">Servicios</span>
            </div>
            <div className="hp-services" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <Service icon={<Zap size={18} strokeWidth={1.75} />} label="Luz" />
              <Service icon={<Smartphone size={18} strokeWidth={1.75} />} label="Celular" />
              <Service icon={<Wifi size={18} strokeWidth={1.75} />} label="Internet" />
              <Service icon={<Ellipsis size={18} strokeWidth={1.75} />} label="Más" />
            </div>
          </section>
          <section className="hp-card" style={{ padding: '12px 10px 10px' }}>
            <div className="hp-section-head" style={{ marginBottom: 8, padding: '0 4px' }}>
              <span className="hp-t-label">Recargas</span>
              <span className="hp-badge hp-badge--soon">Pronto</span>
            </div>
            <div className="hp-services" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <Service icon={<Smartphone size={18} strokeWidth={1.75} />} label="Celular" disabled />
              <Service icon={<BusFront size={18} strokeWidth={1.75} />} label="Transp." disabled />
              <Service icon={<Gamepad2 size={18} strokeWidth={1.75} />} label="Gaming" disabled />
            </div>
          </section>
        </div>
        <p className="hp-foot" style={{ marginTop: 16 }}><Info size={14} /> Simulación · no mueve dinero</p>
      </div>
    </Phone>
  );
}

function AssetRow({ icon, sym, name, amount, value, soon }: { icon: React.ReactNode; sym: string; name: string; amount?: string; value?: string; soon?: boolean }) {
  return (
    <div className="hp-row" role={soon ? undefined : 'button'} tabIndex={soon ? undefined : 0} aria-disabled={soon || undefined}>
      <span className="hp-asset" style={soon ? { filter: 'grayscale(1)', opacity: 0.6 } : undefined}>{icon}</span>
      <span className="hp-row-main">
        <span className="hp-row-title">{sym}</span>
        <span className="hp-row-sub">{name}</span>
      </span>
      {soon ? (
        <span className="hp-badge hp-badge--soon">Próximamente</span>
      ) : (
        <>
          <span className="hp-row-end">
            <span className="hp-row-title">{amount}</span>
            <span className="hp-row-sub">{value}</span>
          </span>
          <ChevronRight className="hp-chev" size={18} />
        </>
      )}
    </div>
  );
}

function Service({ icon, label, disabled }: { icon: React.ReactNode; label: string; disabled?: boolean }) {
  return (
    <button type="button" className="hp-service" disabled={disabled}>
      <span>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

/* ───────── Revisá el pago ───────── */
export function PayReviewScreen() {
  const [left, setLeft] = useState(25);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <Phone label="Revisá el pago">
      <div className="scr" style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <header className="hp-header">
          <button type="button" className="hp-icon-btn" aria-label="Volver"><ChevronLeft size={24} strokeWidth={1.75} /></button>
          <span className="hp-header-title">Revisá el pago</span>
          <span className="hp-badge">Demo</span>
        </header>

        <div className="hp-card" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, marginTop: 8 }}>
          <span className="hp-glyph hp-glyph--square"><Coffee size={26} strokeWidth={1.75} /></span>
          <span>
            <span className="hp-t-title" style={{ display: 'block' }}>Café del Parque</span>
            <span className="hp-t-caption hp-2">Cafetería · Palermo, CABA</span>
          </span>
        </div>

        <div style={{ marginTop: 20 }}>
          <span className="hp-t-body hp-2">Monto a pagar</span>
          <div className="hp-amount">ARS 12.500,00</div>
        </div>
        <hr className="hp-divider" style={{ margin: '16px 0' }} />

        <span className="hp-t-body hp-2">Pagás con</span>
        <button type="button" className="hp-option" style={{ marginTop: 8 }}>
          <span className="hp-asset" style={{ width: 44, height: 44 }}><UsdtIcon size={44} /></span>
          <span style={{ flex: 1 }}>
            <span className="hp-t-row" style={{ display: 'block', fontSize: 16 }}>USDT</span>
            <span className="hp-t-caption hp-2">Tether USD</span>
          </span>
          <ChevronRight className="hp-chev" size={18} />
        </button>

        <div className="hp-card" style={{ padding: 16, marginTop: 12 }}>
          <div className="hp-specs">
            <div className="hp-spec"><span>Se descuentan</span><span>10,00 USDT</span></div>
            <div className="hp-spec"><span>El comercio recibe</span><span>ARS 12.500,00</span></div>
          </div>
          <hr className="hp-divider" style={{ margin: '14px 0 12px' }} />
          <div className="hp-t-caption hp-2 hp-num">1 USDT = ARS 1.250,00</div>
          <div className="hp-t-caption hp-2 hp-num" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <Clock size={15} strokeWidth={1.75} />
            {left > 0 ? `Cotización válida por ${left} s` : <button type="button" className="hp-link" style={{ fontSize: 13 }} onClick={() => setLeft(25)}>Actualizar cotización</button>}
          </div>
        </div>

        <button type="button" className="hp-option" style={{ marginTop: 12, minHeight: 64 }}>
          <span className="hp-glyph"><ArrowLeftRight size={20} strokeWidth={1.75} /></span>
          <span className="hp-t-body" style={{ flex: 1 }}>Cambiar moneda</span>
          <ChevronRight className="hp-chev" size={18} />
        </button>

        <div style={{ flex: 1, minHeight: 20 }} />
        <button type="button" className="hp-btn" disabled={left <= 0}>Confirmar pago</button>
        <p className="hp-foot" style={{ marginTop: 12 }}><Info size={14} /> Simulación · no mueve dinero</p>
      </div>
    </Phone>
  );
}

/* ───────── Cambiar (conversor con teclado) ───────── */
const RATE = 1450; // ARS por USD (ejemplo)
const fmt = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function SwapScreen() {
  const [raw, setRaw] = useState('144117,65');
  const [pct, setPct] = useState<number | null>(null);
  const balance = 375000;
  const value = Number(raw.replace(',', '.')) || 0;
  const press = (k: string) => {
    setPct(null);
    setRaw((r) => {
      if (k === 'del') return r.slice(0, -1);
      if (k === ',') return r.includes(',') ? r : (r || '0') + ',';
      if (r.includes(',') && r.split(',')[1].length >= 2) return r;
      return r === '0' ? k : r + k;
    });
  };
  const pick = (p: number) => {
    setPct(p);
    setRaw(fmt((balance * p) / 100).replace(/\./g, ''));
  };
  const [intPart, decPart] = raw.split(',');
  const display = Number(intPart || 0).toLocaleString('es-AR') + (decPart !== undefined ? ',' + decPart : '');
  return (
    <Phone label="Cambiar">
      <div className="scr" style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <header className="hp-header">
          <button type="button" className="hp-icon-btn" aria-label="Volver"><ChevronLeft size={24} strokeWidth={1.75} /></button>
          <span className="hp-header-title">Cambiar</span>
          <span className="hp-badge">Principal</span>
        </header>

        <div className="hp-card" style={{ padding: 14, marginTop: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="hp-t-caption hp-2">Quiero cambiar</span>
            <span className="hp-t-caption hp-3 hp-num">Disponible ARS {fmt(balance)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <span className={'hp-amount' + (value ? '' : ' is-placeholder')} style={{ fontSize: 30, lineHeight: '36px' }}>{display || '0'}</span>
            <button type="button" className="hp-select"><ArsIcon size={18} /> ARS <ChevronDown size={16} strokeWidth={2} /></button>
          </div>
        </div>
        <div style={{ margin: '-10px 0', position: 'relative', zIndex: 1 }}>
          <button type="button" className="hp-swap-btn" aria-label="Invertir"><ArrowDownUp size={18} strokeWidth={1.75} /></button>
        </div>
        <div className="hp-card" style={{ padding: 14 }}>
          <span className="hp-t-caption hp-2">Quiero recibir</span>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <span className="hp-amount" style={{ fontSize: 30, lineHeight: '36px' }}>{fmt(value / RATE)}</span>
            <button type="button" className="hp-select"><UsdIcon size={18} /> USD <ChevronDown size={16} strokeWidth={2} /></button>
          </div>
        </div>
        <p className="hp-t-caption hp-2 hp-num" style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
          1 USD = ARS {fmt(RATE)} · <span className="hp-up">al instante</span>
        </p>

        <div style={{ flex: 1, minHeight: 10 }} />
        <button type="button" className="hp-btn" disabled={!value || value > balance}>{value > balance ? 'Saldo insuficiente' : 'Revisar cambio'}</button>
        <div className="hp-pcts" style={{ marginTop: 12 }}>
          {[10, 25, 50, 75, 100].map((p) => (
            <button key={p} type="button" className="hp-pct" aria-pressed={pct === p} onClick={() => pick(p)}>{p === 100 ? 'Todo' : p + '%'}</button>
          ))}
        </div>
        <div className="hp-keypad" style={{ marginTop: 10 }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((k) => (
            <button key={k} type="button" className={'hp-key' + (k === ',' ? ' hp-key--ghost' : '')} onClick={() => press(k)}>{k}</button>
          ))}
          <button type="button" className="hp-key hp-key--ghost" aria-label="Borrar" onClick={() => press('del')}><Delete size={22} strokeWidth={1.75} style={{ margin: '0 auto' }} /></button>
        </div>
      </div>
    </Phone>
  );
}

/* ───────── Tarjeta ───────── */
export function CardScreen() {
  const [paused, setPaused] = useState(false);
  return (
    <Phone nav active="tarjetas" label="Tarjeta">
      <div className="scr">
        <header className="hp-header">
          <button type="button" className="hp-icon-btn" aria-label="Volver"><ChevronLeft size={24} strokeWidth={1.75} /></button>
          <span className="hp-header-title">Tarjeta</span>
          <span style={{ width: 40 }} />
        </header>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <span className="hp-t-body hp-2">Pagar con</span>
          <button type="button" className="hp-select"><UsdtIcon size={18} /> USDT <ChevronDown size={16} strokeWidth={2} /></button>
        </div>

        <div className={'hp-cardvis' + (paused ? ' is-paused' : '')} style={{ marginTop: 12, padding: '18px 20px', borderRadius: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, font: '800 18px/1 var(--hp-font)', letterSpacing: '-0.03em' }}><HalleyMark size={28} /> Halley</span>
            <span className="hp-cardvis-num" style={{ fontSize: 14 }}>•••• 4821</span>
          </div>
          <div style={{ position: 'relative', zIndex: 1 }}>
            <span className="hp-t-caption hp-2">{paused ? 'Pausada' : 'Disponible'}</span>
            <div className="hp-t-balance" style={{ fontSize: 26, lineHeight: '32px' }}>2.500,00 USDT</div>
            <span className="hp-t-caption hp-2 hp-num">≈ ARS 3.125.000,00</span>
          </div>
        </div>

        <div className="hp-actions" style={{ marginTop: 14 }}>
          <button type="button" className="hp-action"><Eye {...ic} />Ver datos</button>
          <button type="button" className="hp-action" onClick={() => setPaused(!paused)}><Pause {...ic} />{paused ? 'Reanudar' : 'Pausar'}</button>
          <button type="button" className="hp-action"><Settings {...ic} />Ajustes</button>
        </div>

        <section style={{ marginTop: 18 }}>
          <div className="hp-section-head"><span className="hp-section-title">Consumos</span></div>
          <div className="hp-list">
            <div className="hp-row">
              <span className="hp-glyph"><Coffee size={20} strokeWidth={1.75} /></span>
              <span className="hp-row-main"><span className="hp-row-title">Café del Parque</span><span className="hp-row-sub">Hoy, 09:12</span></span>
              <span className="hp-row-end"><span className="hp-row-title">−10,00 USDT</span><span className="hp-row-sub hp-up">+0,10 rakeback</span></span>
            </div>
            <div className="hp-row">
              <span className="hp-glyph"><Smartphone size={20} strokeWidth={1.75} /></span>
              <span className="hp-row-main"><span className="hp-row-title">Recarga de celular</span><span className="hp-row-sub">Ayer, 18:40</span></span>
              <span className="hp-row-end"><span className="hp-row-title">−4,00 USDT</span><span className="hp-row-sub hp-up">+0,04 rakeback</span></span>
            </div>
          </div>
        </section>
      </div>
    </Phone>
  );
}
