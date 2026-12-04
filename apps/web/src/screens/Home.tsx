import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fmtPct, fmtWhen, initials, type AssetSort } from '@halley/shared';
import { Loading } from '@halley/ui';
import { AccountsSheet } from '../components/AccountsSheet';
import { PullToRefresh } from '../components/PullToRefresh';
import { useActiveAccount, useActivity, useMe, useMoney, usePatchMe, usePortfolio } from '../hooks/queries';
import { ACTIVITY_ICON, STATUS_LABEL, activityAmount, statusColor } from '../lib/activity';
import { ASSET_ICON } from '../lib/icons';
import { ensureNotifyPermission, notifyEnabled } from '../lib/notify';
import { useDrafts } from '../state/drafts';
import { useUi } from '../state/ui';

const SORT_LABEL: Record<AssetSort, string> = { value: 'Valor ↓', valueAsc: 'Valor ↑', default: 'Orden fijo' };
const NEXT_SORT: Record<AssetSort, AssetSort> = { value: 'valueAsc', valueAsc: 'default', default: 'value' };

export function Home() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const patchMe = usePatchMe();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { data: activity = [] } = useActivity(active?.id);
  const { money, fiat, bal, cur, hide } = useMoney();
  const tab = useUi((s) => s.homeTab);
  const setTab = useUi((s) => s.setHomeTab);
  const accountsOpen = useUi((s) => s.accountsOpen);
  const setAccountsOpen = useUi((s) => s.setAccountsOpen);
  const patchCash = useDrafts((s) => s.patch);

  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    if (!notifyEnabled()) return;
    if (Notification.permission === 'default') void ensureNotifyPermission();
  }, []);

  if (!me || !active || !p.ready) return <Loading label="Cargando…" />;
  const sort = me.assetSort;
  const topCrypto = p.tokens[0];
  const topFiat = p.fiats.find((f) => f.code === cur) ?? p.fiats[0];
  const firstName = me.userHandle ? me.userHandle.split(/[._-]/)[0] : active.name;

  return (
    <>
      <PullToRefresh
        onRefresh={async () => {
          await Promise.all([
            qc.invalidateQueries({ queryKey: ['balances'] }),
            qc.invalidateQueries({ queryKey: ['activity'] }),
            qc.invalidateQueries({ queryKey: ['accounts'] }),
            qc.invalidateQueries({ queryKey: ['prices'] }),
          ]);
        }}
      >
        {/* Top bar — Vita: Menú · logo · Soporte */}
        <div
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px 8px', flex: 'none',
          }}
        >
          <button
            type="button"
            onClick={() => setAccountsOpen(true)}
            aria-haspopup="dialog"
            style={{
              display: 'flex', alignItems: 'center', gap: 6, border: 0, background: 'none',
              color: 'var(--fg)', cursor: 'pointer', font: '700 13px var(--font)', padding: 0,
            }}
          >
            <span aria-hidden style={{ fontSize: 18 }}>☰</span>
            Menú
          </button>
          <div className="logo-mark" style={{ width: 32, height: 32, fontSize: 16, borderRadius: 8 }}>H</div>
          <button
            type="button"
            className="chip-btn"
            style={{ border: 0, boxShadow: 'none', background: 'transparent', color: 'var(--acc)' }}
            onClick={() => navigate('/settings')}
          >
            Soporte
          </button>
        </div>

        {/* Greeting band */}
        <div className="greeting-band">
          <span className="avatar" style={{ width: 40, height: 40, fontSize: 14 }}>
            {initials(active.name)}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>Hola{firstName ? `, ${firstName}` : ''}</h2>
            <div style={{ marginTop: 4 }}>
              <span className="verified-chip">✓ Cuenta lista</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Mostrar u ocultar saldos"
            aria-label={hide ? 'Mostrar saldos' : 'Ocultar saldos'}
            aria-pressed={hide}
            onClick={() => patchMe.mutate({ hideBalances: !hide })}
          >
            {hide ? '◌' : '◉'}
          </button>
        </div>

        <div style={{ padding: '14px 16px 0', flex: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Side-by-side balance cards (Vita pattern) */}
          <div className="balance-grid">
            <button
              type="button"
              className="balance-card"
              onClick={() => {
                if (topFiat) {
                  patchCash('cash', { cur: topFiat.code });
                  navigate('/cash');
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <div className="balance-card-label">
                {topFiat && <img src={ASSET_ICON[topFiat.code]} alt="" width={16} height={16} className="round" />}
                Saldo {cur}
              </div>
              <div className="balance-card-amt" data-testid="total">
                {hide ? '••••' : money(p.totalUsd)}
              </div>
              {!hide && (
                <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: p.change >= 0 ? 'var(--up)' : 'var(--down)' }}>
                  {fmtPct(p.change, 2)}
                </div>
              )}
            </button>
            <button
              type="button"
              className="balance-card"
              onClick={() => topCrypto && navigate(`/asset/${topCrypto.sym}`)}
              style={{ cursor: topCrypto ? 'pointer' : 'default' }}
            >
              <div className="balance-card-label">
                {topCrypto && <img src={ASSET_ICON[topCrypto.sym]} alt="" width={16} height={16} className="round" />}
                Saldo {topCrypto?.sym ?? 'Crypto'}
              </div>
              <div className="balance-card-amt">
                {hide || !topCrypto ? '••••' : `${bal(topCrypto.amount)} ${topCrypto.sym}`}
              </div>
              {!hide && topCrypto && (
                <div className="list-row-sub">{money(topCrypto.valueUsd)}</div>
              )}
            </button>
          </div>

          <button type="button" className="promo-banner" onClick={() => navigate('/orchestrator')}>
            <div style={{ flex: 1 }}>
              <strong>Cobrá, depositá y retirá</strong>
              <span>Pesos por Vita. USDT por la Web3 propia. La acreditación la hace un operador.</span>
            </div>
            <span aria-hidden style={{ fontSize: 22 }}>›</span>
          </button>
        </div>

        <div
          role="tablist"
          style={{ display: 'flex', borderBottom: '1px solid var(--line)', padding: '12px 16px 0', gap: 20, flex: 'none' }}
        >
          {([['activity', 'Historial'], ['tokens', 'Activos']] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              style={{
                height: 36, padding: 0, border: 0,
                borderBottom: `2px solid ${tab === id ? 'var(--ok)' : 'transparent'}`,
                background: 'none',
                color: tab === id ? 'var(--fg)' : 'var(--mute)',
                cursor: 'pointer', font: '700 13px var(--font)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'tokens' ? (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px 2px' }}>
              <button type="button" className="chip-btn" onClick={() => patchMe.mutate({ assetSort: NEXT_SORT[sort] })}>
                {SORT_LABEL[sort]}
              </button>
              <button type="button" className="chip-btn" onClick={() => navigate('/manage')}>
                Gestionar{p.hiddenCount ? ` · ${p.hiddenCount}` : ''}
              </button>
            </div>
            {p.tokens.map((t) => (
              <button key={t.sym} type="button" className="list-row" onClick={() => navigate(`/asset/${t.sym}`)}>
                <img src={ASSET_ICON[t.sym]} alt="" className="round" width={36} height={36} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{t.name}</div>
                  <div className="list-row-sub">{t.sym}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>{money(t.valueUsd)}</div>
                  <div className="list-row-sub">{bal(t.amount)} {t.sym}</div>
                </div>
              </button>
            ))}
            {p.fiats.length > 0 && <div className="kicker" style={{ padding: '14px 16px 6px' }}>Cash</div>}
            {p.fiats.map((f) => (
              <button
                key={f.code}
                type="button"
                className="list-row"
                onClick={() => {
                  patchCash('cash', { cur: f.code });
                  navigate('/cash');
                }}
              >
                <img src={ASSET_ICON[f.code]} alt="" className="round" width={36} height={36} />
                <div>
                  <div style={{ fontWeight: 700 }}>{f.name}</div>
                  <div className="list-row-sub">{f.code}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>{fiat(f.code, f.amount)}</div>
                  <div className="list-row-sub">{f.code === cur ? '' : '≈ ' + money(f.valueUsd)}</div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
            {activity.length === 0 && (
              <div className="small" style={{ padding: '28px 16px', textAlign: 'center' }}>
                Todavía no hay movimientos. Los depósitos, envíos y cambios aparecen acá.
              </div>
            )}
            {activity.map((a) => (
              <button key={a.id} type="button" className="list-row" onClick={() => navigate(`/activity/${a.id}`)}>
                <div
                  style={{
                    width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--line)',
                    background: 'var(--panel)', display: 'grid', placeItems: 'center', fontSize: 15,
                    color: a.direction > 0 ? 'var(--up)' : 'var(--down)',
                  }}
                >
                  {ACTIVITY_ICON[a.type](a.direction)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{a.title}</div>
                  <div className="list-row-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {fmtWhen(a.ts)} · {a.sub}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: a.direction > 0 ? 'var(--up)' : 'var(--down)' }}>
                    {activityAmount(a, money)}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: statusColor(a.status), marginTop: 2 }}>
                    {STATUS_LABEL[a.status]}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </PullToRefresh>
      {accountsOpen && <AccountsSheet />}
    </>
  );
}
