import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fmtPct, fmtUsdPrice, fmtWhen, initials, type AssetSort } from '@halley/shared';
import { Loading } from '@halley/ui';
import { AccountsSheet } from '../components/AccountsSheet';
import { PullToRefresh } from '../components/PullToRefresh';
import { useActiveAccount, useActivity, useMe, useMoney, usePatchMe, usePortfolio } from '../hooks/queries';
import { ACTIVITY_ICON, STATUS_LABEL, activityAmount, statusColor } from '../lib/activity';
import { ASSET_ICON } from '../lib/icons';
import { ensureNotifyPermission, notifyEnabled } from '../lib/notify';
import { useDrafts } from '../state/drafts';
import { useUi } from '../state/ui';

const SORT_LABEL: Record<AssetSort, string> = { value: 'Value ↓', valueAsc: 'Value ↑', default: 'Default order' };
const NEXT_SORT: Record<AssetSort, AssetSort> = { value: 'valueAsc', valueAsc: 'default', default: 'value' };
const chgColor = (c: number) => (c > 0 ? 'var(--up)' : c < 0 ? 'var(--down)' : 'var(--mute)');

const ACTIONS = [
  { to: '/send', glyph: '↑', label: 'Send' },
  { to: '/receive', glyph: '↓', label: 'Receive' },
  { to: '/swap', glyph: '⇄', label: 'Swap' },
  { to: '/cash', glyph: '$', label: 'Cash' },
];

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

  if (!me || !active || !p.ready) return <Loading />;
  const sort = me.assetSort;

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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 0', flex: 'none' }}>
          <button
            type="button" onClick={() => setAccountsOpen(true)} aria-haspopup="dialog"
            style={{
              display: 'flex', alignItems: 'center', gap: 8, height: 34, padding: '0 10px 0 4px', border: '1px solid var(--line)',
              borderRadius: 10, background: 'var(--panel)', color: 'var(--fg)', cursor: 'pointer', font: '700 13px var(--font)', maxWidth: 220,
            }}
          >
            <span className="avatar" style={{ width: 26, height: 26 }}>{initials(active.name)}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{active.name}</span>
            <span style={{ color: 'var(--mute)', fontSize: 10 }}>▼</span>
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button" className="icon-btn" title="Show or hide balances" aria-label={hide ? 'Show balances' : 'Hide balances'}
              aria-pressed={hide} onClick={() => patchMe.mutate({ hideBalances: !hide })}
            >
              {hide ? '◌' : '◉'}
            </button>
            <button type="button" className="icon-btn" style={{ fontSize: 15 }} aria-label="Settings" onClick={() => navigate('/settings')}>≡</button>
          </div>
        </div>

        <div style={{ padding: '22px 16px 18px', flex: 'none' }}>
          <div className="kicker">Total balance · {cur}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ font: '800 34px/1 var(--font)', letterSpacing: '-.03em' }} data-testid="total">{money(p.totalUsd)}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: p.change >= 0 ? 'var(--up)' : 'var(--down)' }}>
              {hide ? '' : fmtPct(p.change, 2)}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6, marginTop: 18 }}>
            {ACTIONS.map((a, i) => (
              <button
                key={a.to} type="button" onClick={() => navigate(a.to)}
                className={i === 0 ? 'btn btn--md btn--13' : 'btn btn--panel btn--md btn--13'} style={{ gap: 5, padding: 0 }}
              >
                <span>{a.glyph}</span>{a.label}
              </button>
            ))}
          </div>
        </div>

        <div role="tablist" style={{ display: 'flex', borderBottom: '1px solid var(--line)', padding: '0 16px', gap: 20, flex: 'none' }}>
          {([['tokens', 'Assets'], ['activity', 'Activity']] as const).map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              style={{
                height: 36, padding: 0, border: 0, borderBottom: `2px solid ${tab === id ? 'var(--acc)' : 'transparent'}`, background: 'none',
                color: tab === id ? 'var(--fg)' : 'var(--mute)', cursor: 'pointer', font: '700 13px var(--font)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'tokens' ? (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px 2px' }}>
              <button type="button" className="chip-btn" onClick={() => patchMe.mutate({ assetSort: NEXT_SORT[sort] })}>{SORT_LABEL[sort]}</button>
              <button type="button" className="chip-btn" onClick={() => navigate('/manage')}>
                Manage{p.hiddenCount ? ` · ${p.hiddenCount} hidden` : ''}
              </button>
            </div>
            {p.tokens.map((t) => (
              <button key={t.sym} type="button" className="list-row" onClick={() => navigate(`/asset/${t.sym}`)}>
                <img src={ASSET_ICON[t.sym]} alt="" className="round" width={36} height={36} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{t.name}</div>
                  <div className="list-row-sub">
                    {fmtUsdPrice(t.price)} · <span style={{ color: chgColor(t.change24h) }}>{fmtPct(t.change24h)}</span>
                  </div>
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
                key={f.code} type="button" className="list-row"
                onClick={() => { patchCash('cash', { cur: f.code }); navigate('/cash'); }}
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
              <div className="small" style={{ padding: '28px 16px', textAlign: 'center' }}>Nothing here yet. Deposits, sends and swaps show up here.</div>
            )}
            {activity.map((a) => (
              <button key={a.id} type="button" className="list-row" onClick={() => navigate(`/activity/${a.id}`)}>
                <div
                  style={{
                    width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--panel)',
                    display: 'grid', placeItems: 'center', fontSize: 15, color: a.direction > 0 ? 'var(--up)' : 'var(--fg)',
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
                  <div style={{ fontWeight: 700, color: a.direction > 0 ? 'var(--up)' : 'var(--fg)' }}>
                    {activityAmount(a, money)}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: statusColor(a.status), marginTop: 2 }}>{STATUS_LABEL[a.status]}</div>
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
