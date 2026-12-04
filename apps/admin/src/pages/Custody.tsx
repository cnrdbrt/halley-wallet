import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { api, can, get } from '../api';
import { Badge, amount, useAction, useAdmin } from '../ui';

interface Chain {
  chain: string;
  network: string;
  hot: { address: string; balances: Record<string, string> } | { error: string } | null;
  depositAddresses: number;
  outboundPool: Record<string, number>;
  unswept: { asset: string; amount: string; deposits: number }[];
}

export function Custody() {
  const { admin } = useAdmin();
  const { data } = useQuery({ queryKey: ['custody'], queryFn: () => get<Chain[]>('/admin/custody'), refetchInterval: 30_000 });
  const act = useAction();

  return (
    <>
      <div className="page-head"><div><h1>Custody</h1><div className="sub">Hot wallets, address pools and deposits waiting to be swept. Balances are read live from each chain.</div></div></div>
      {!data && <div className="muted">Reading chains…</div>}
      <div className="grid grid--3">
        {data?.map((c) => (
          <div className="card" key={c.chain}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 15 }}>{c.network}</b>
              <Badge tone={c.hot && 'error' in c.hot ? 'bad' : c.hot ? 'ok' : 'mute'}>{c.hot && 'error' in c.hot ? 'unreachable' : c.hot ? 'live' : 'simulated'}</Badge>
            </div>

            <h2 style={{ marginTop: 14 }}>Hot wallet</h2>
            {!c.hot && <div className="muted">No keys in mock mode.</div>}
            {c.hot && 'error' in c.hot && <div className="error">{c.hot.error}</div>}
            {c.hot && 'address' in c.hot && (
              <>
                <div className="mono">{c.hot.address}</div>
                <dl className="kv" style={{ marginTop: 10, gridTemplateColumns: '70px 1fr' }}>
                  {Object.entries(c.hot.balances).map(([asset, v]) => (<Fragment key={asset}><dt>{asset}</dt><dd className="num">{amount(v)}</dd></Fragment>))}
                </dl>
                <div className="sub">Fund this address to enable withdrawals on this chain. Keep it small: it is a hot wallet.</div>
              </>
            )}

            <h2>Addresses</h2>
            <dl className="kv">
              <dt>Deposit addresses</dt><dd>{c.depositAddresses}</dd>
              <dt>One-time outbound</dt>
              <dd>{['UNUSED', 'FUNDED', 'SPENT'].map((s) => `${c.outboundPool[s] ?? 0} ${s.toLowerCase()}`).join(' · ')}</dd>
            </dl>

            <h2>Unswept deposits</h2>
            {c.unswept.length === 0 ? <div className="muted">Nothing waiting.</div> : (
              <dl className="kv">{c.unswept.map((u) => (<Fragment key={u.asset}><dt>{u.asset}</dt><dd>{amount(u.amount)} <span className="muted">in {u.deposits} deposit(s)</span></dd></Fragment>))}</dl>
            )}
            {c.hot && 'address' in c.hot && can(admin, 'OWNER', 'OPS') && (
              <button className="btn" style={{ marginTop: 12 }} disabled={act.isPending || c.unswept.length === 0}
                onClick={() => act.mutate(() => api('POST', `/admin/custody/${c.chain}/sweep`))}>
                Sweep to hot wallet now
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
