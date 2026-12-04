import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  D, fmtAssetAmount, getAsset, isFiat, parseAmountInput, sanitizeAmountInput, toWire, type AssetSymbol,
} from '@halley/shared';
import { Button, ErrorText, Header, Loading, Screen, Sheet } from '@halley/ui';
import { api, errorMessage, newIdempotencyKey } from '../api';
import { useDebounced } from '../hooks/useDebounced';
import { assetName, useActiveAccount, useMoney, usePortfolio, useRefreshMoney, useServerConfig } from '../hooks/queries';
import { ASSET_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';
import { flash } from '../state/ui';

const pillStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, height: 34, padding: '0 10px 0 6px', border: '1px solid var(--line)',
  borderRadius: 8, background: 'var(--panel2)', color: 'var(--fg)', cursor: 'pointer', font: '700 13px var(--font)', flex: 'none',
};
const boxStyle: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 12, background: 'var(--panel)', padding: 14 };

export function Swap() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { hide } = useMoney();
  const draft = useDrafts((s) => s.swap);
  const patch = useDrafts((s) => s.patch);
  const refresh = useRefreshMoney();
  const [pick, setPick] = useState<'from' | 'to' | null>(null);
  const [swapped, setSwapped] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  const { data: cfg } = useServerConfig();

  // Same list the picker shows: visible crypto first, then cash.
  const list: { sym: AssetSymbol; amount: string }[] = [
    ...p.tokens.map((t) => ({ sym: t.sym as AssetSymbol, amount: t.amount })),
    ...p.allFiats.map((f) => ({ sym: f.code as AssetSymbol, amount: f.amount })),
  ];
  const from = list.find((x) => x.sym === draft.from) ?? list[0];
  const to = list.find((x) => x.sym === draft.to && x.sym !== from?.sym) ?? list.find((x) => x.sym !== from?.sym);

  const amount = parseAmountInput(draft.amt);
  const amountIn = from ? toWire(amount, getAsset(from.sym).decimals) : '0';
  const enough = !!from && amount.lte(D(from.amount));
  const quotable = !!active && !!from && !!to && D(amountIn).gt(0);

  // Locked quote, refreshed every 10 s and executed by id (§3.3, §7.3).
  const quotedIn = useDebounced(amountIn, 250);
  const quote = useQuery({
    queryKey: ['quote', active?.id, from?.sym, to?.sym, quotedIn],
    queryFn: () => api.quotes.create({ accountId: active!.id, fromAsset: from!.sym, toAsset: to!.sym, amountIn: quotedIn }),
    enabled: quotable && D(quotedIn).gt(0), refetchInterval: 10_000, staleTime: 0, gcTime: 0,
  });

  // Indicative rate while no amount is entered — asked of the server so the spread stays server-side (§3.4).
  const unit = useQuery({
    queryKey: ['quote-unit', active?.id, from?.sym, to?.sym],
    queryFn: () => api.quotes.create({ accountId: active!.id, fromAsset: from!.sym, toAsset: to!.sym, amountIn: '1' }),
    enabled: !!active && !!from && !!to, refetchInterval: 10_000,
  });

  if (!active || !p.ready || !from || !to) return <Loading />;

  const indicative = unit.data?.fromAsset === from.sym && unit.data.toAsset === to.sym ? D(unit.data.rate) : null;
  // Only trust a quote that matches what is on screen right now.
  const live = quotable && quote.data?.amountIn === amountIn && quote.data.fromAsset === from.sym && quote.data.toAsset === to.sym ? quote.data : null;
  const rate = live ? D(live.rate) : indicative;
  const out = live ? live.amountOut : null;
  const balText = (x: { sym: AssetSymbol; amount: string }) => (hide ? '••••' : fmtAssetAmount(x.sym, x.amount));
  const vitaPair = !!cfg?.vita && ((from.sym === 'ARS' && to.sym === 'USDT') || (from.sym === 'USDT' && to.sym === 'ARS'));
  const disabled = !quotable || !enough || !live || busy;

  const cta = swapped
    ? 'Swapped ✓'
    : !enough ? `Not enough ${from.sym}`
    : isFiat(from.sym) && !isFiat(to.sym) ? `Buy ${to.sym}`
    : !isFiat(from.sym) && isFiat(to.sym) ? `Sell ${from.sym} for ${to.sym}` : 'Swap';

  const change = (v: Partial<typeof draft>) => {
    patch('swap', v);
    setSwapped(false);
    setErr('');
    key.current = newIdempotencyKey();
  };

  function choose(sym: AssetSymbol) {
    if (pick === 'from') change({ from: sym, to: to!.sym === sym ? from!.sym : to!.sym, amt: '' });
    else change({ to: sym, from: from!.sym === sym ? to!.sym : from!.sym });
    setPick(null);
  }

  async function execute() {
    if (disabled || !live) return;
    setBusy(true);
    try {
      await api.conversions.create({ quoteId: live.quoteId }, key.current);
      refresh();
      change({ amt: '' });
      setSwapped(true);
      flash('Done');
    } catch (e) {
      setErr(errorMessage(e));
      void quote.refetch();
    } finally {
      setBusy(false);
    }
  }

  const pill = (x: { sym: AssetSymbol }, side: 'from' | 'to') => (
    <button type="button" style={pillStyle} onClick={() => setPick(side)} aria-haspopup="dialog" aria-label={`${side === 'from' ? 'Pay with' : 'Receive'} ${x.sym}`}>
      <img src={ASSET_ICON[x.sym]} alt="" className="round" width={20} height={20} />
      {x.sym}
      <span style={{ color: 'var(--mute)', fontSize: 10 }}>▼</span>
    </button>
  );

  return (
    <>
      <Screen>
        <Header onBack={() => navigate('/')} title="Swap" right={active.name} />
        <div style={{ ...boxStyle, marginTop: 18 }}>
          <div className="kicker" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>You pay</span><span>Available {balText(from)}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <input
              value={draft.amt} placeholder="0.00" inputMode="decimal" aria-label="Amount to pay"
              onChange={(e) => change({ amt: sanitizeAmountInput(e.target.value) })}
              style={{ flex: 1, minWidth: 0, background: 'none', border: 0, color: 'var(--fg)', font: '700 26px var(--font)', letterSpacing: '-.02em', padding: 0 }}
            />
            {pill(from, 'from')}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '-14px 0', position: 'relative', zIndex: 1 }}>
          <button
            type="button" aria-label="Flip direction" onClick={() => change({ from: to.sym, to: from.sym, amt: '' })}
            style={{
              width: 30, height: 30, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--bg)', color: 'var(--fg)',
              cursor: 'pointer', fontSize: 14, display: 'grid', placeItems: 'center',
            }}
          >
            ⇅
          </button>
        </div>
        <div style={boxStyle}>
          <div className="kicker" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>You receive</span><span>Available {balText(to)}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <div
              data-testid="swap-out" aria-live="polite"
              style={{ flex: 1, minWidth: 0, font: '700 26px var(--font)', letterSpacing: '-.02em', color: out ? 'var(--fg)' : 'var(--mute)', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {out ? fmtAssetAmount(to.sym, out) : quotable ? '…' : '0.00'}
            </div>
            {pill(to, 'to')}
          </div>
        </div>
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--mute)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Rate</span>
            <span style={{ color: 'var(--fg)', fontWeight: 600 }}>{rate ? `1 ${from.sym} = ${fmtAssetAmount(to.sym, rate.toFixed())} ${to.sym}` : '—'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Settles</span>
            <span style={{ color: 'var(--fg)', fontWeight: 600 }}>{vitaPair && from.sym === 'ARS' ? 'Vita · desde 50.000 ARS' : 'Instantly'}</span>
          </div>
        </div>
        <div className="fine" style={{ marginTop: 10, lineHeight: 1.4 }}>
          {vitaPair
            ? 'El saldo en Halley cambia al instante. Vita convierte el ARS de la billetera a USDT (TRC20) cuando junta 50.000 ARS y lo envía a la billetera externa con menor volumen del mes.'
            : 'Crypto to cash, cash to crypto, or crypto to crypto. The rate includes everything.'}
        </div>
        <ErrorText>{err || (quote.isError ? errorMessage(quote.error, 'Couldn’t get a rate — try again') : '')}</ErrorText>
        <Button className="push" disabled={disabled} onClick={execute}>{cta}</Button>
      </Screen>

      {pick && (
        <Sheet title={pick === 'from' ? 'You pay' : 'You receive'} onClose={() => setPick(null)} maxHeight="82%">
          {(['Crypto', 'Cash'] as const).map((group) => (
            <div key={group} style={{ display: 'flex', flexDirection: 'column', paddingBottom: group === 'Cash' ? 12 : 0 }}>
              <div className="kicker" style={{ padding: group === 'Crypto' ? '4px 8px 6px' : '10px 8px 6px' }}>{group}</div>
              {list.filter((x) => isFiat(x.sym) === (group === 'Cash')).map((x) => {
                const selected = (pick === 'from' ? from : to).sym === x.sym;
                return (
                  <button
                    key={x.sym} type="button" onClick={() => choose(x.sym)} aria-current={selected || undefined}
                    style={{
                      display: 'grid', gridTemplateColumns: '32px 1fr auto', gap: 10, alignItems: 'center', padding: '10px 8px', border: 0,
                      borderRadius: 10, background: selected ? 'var(--panel)' : 'transparent', color: 'var(--fg)', cursor: 'pointer',
                      textAlign: 'left', font: 'inherit',
                    }}
                  >
                    <img src={ASSET_ICON[x.sym]} alt="" className="round" width={32} height={32} />
                    <span>
                      <div style={{ fontWeight: 700 }}>{x.sym}</div>
                      <div className="list-row-sub">{assetName(x.sym)}</div>
                    </span>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{balText(x)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </Sheet>
      )}
    </>
  );
}
