import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { get } from '../api';
import { Badge, Stat, Table, amount, usd, when } from '../ui';

export interface Metrics {
  mode: 'mock' | 'testnet' | 'mainnet';
  features: { cash: boolean; imports: boolean };
  settings: { withdrawals_paused: boolean; maintenance: boolean; auto_approve_usd: number };
  signer: { ok: boolean; mode?: string } | null;
  solvency: { at: number; ok: boolean; error?: string; rows: { asset: string; liabilities: string; hot: Record<string, string>; unswept: string; inFlight: string; covered: boolean }[] } | null;
  totals: { users: number; pendingApproval: number; inFlight: number; openFlags: number; pendingApprovals: number; custodyUsd: number };
  volume24h: { conversionsUsd: number; conversions: number; withdrawalsUsd: number; withdrawals: number; depositsUsd: number; deposits: number };
  assets: { asset: string; kind: string; userBalances: string; userBalancesUsd: number; spreadRevenue: string; price: string }[];
  oracle: Record<string, boolean>;
}

export function Dashboard() {
  const { data: m } = useQuery({ queryKey: ['metrics'], queryFn: () => get<Metrics>('/admin/metrics'), refetchInterval: 15_000 });
  if (!m) return <div className="muted">Loading…</div>;
  const stale = Object.entries(m.oracle).filter(([, ok]) => !ok).map(([a]) => a);

  return (
    <>
      <div className="page-head"><div><h1>Dashboard</h1><div className="sub">Assets under custody, solvency and what needs a human.</div></div></div>

      {m.settings.withdrawals_paused && <div className="banner banner--bad">Withdrawals are PAUSED. New sends are refused until someone turns this off under Settings.</div>}
      {m.settings.maintenance && <div className="banner banner--warn">Maintenance mode is on.</div>}
      {m.signer && !m.signer.ok && <div className="banner banner--bad">The signer is not reachable — deposits still credit, but nothing can be sent or swept.</div>}
      {m.solvency && !m.solvency.ok && (
        <div className="banner banner--bad">
          Solvency check failing{m.solvency.error ? `: ${m.solvency.error}` : ' — user balances exceed on-chain holdings for at least one asset. Rebalance the hot wallets or investigate.'}
        </div>
      )}
      {stale.length > 0 && <div className="banner banner--warn">No fresh price for {stale.join(', ')} — quotes involving them are blocked.</div>}

      <div className="grid grid--4">
        <Stat label="Assets under custody" value={usd(m.totals.custodyUsd)} note={`${m.totals.users} users`} />
        <Stat label="Waiting for approval" value={m.totals.pendingApproval} note={<Link to="/tx">Open withdrawals queue</Link>} />
        <Stat label="Withdrawals in flight" value={m.totals.inFlight} note={`auto-approve ≤ ${usd(m.settings.auto_approve_usd)}`} />
        <Stat label="Open risk flags" value={m.totals.openFlags} note={`${m.totals.pendingApprovals} approval(s) pending`} />
      </div>

      <h2>Last 24 hours</h2>
      <div className="grid grid--3">
        <Stat label="Conversions" value={usd(m.volume24h.conversionsUsd)} note={`${m.volume24h.conversions} swaps`} />
        <Stat label="Deposits" value={usd(m.volume24h.depositsUsd)} note={`${m.volume24h.deposits} credited`} />
        <Stat label="Withdrawals" value={usd(m.volume24h.withdrawalsUsd)} note={`${m.volume24h.withdrawals} confirmed`} />
      </div>

      <h2>Balances owed to users</h2>
      <Table
        rows={m.assets} rowKey={(a) => a.asset} empty="No assets"
        columns={[
          { head: 'Asset', cell: (a) => <b>{a.asset}</b> },
          { head: 'Price (USD)', num: true, cell: (a) => (Number(a.price) > 0 ? amount(a.price) : <Badge tone="bad">stale</Badge>) },
          { head: 'User balances', num: true, cell: (a) => amount(a.userBalances) },
          { head: 'Value', num: true, cell: (a) => usd(a.userBalancesUsd) },
          { head: 'Spread revenue', num: true, cell: (a) => amount(a.spreadRevenue) },
        ]}
      />

      {m.solvency && (
        <>
          <h2>Solvency — ledger vs chain <span className="muted" style={{ fontWeight: 600 }}>· checked {when(m.solvency.at)}</span></h2>
          <Table
            rows={m.solvency.rows} rowKey={(r) => r.asset} empty="No check has run yet"
            columns={[
              { head: 'Asset', cell: (r) => <b>{r.asset}</b> },
              { head: 'Owed to users', num: true, cell: (r) => amount(r.liabilities) },
              { head: 'Hot wallets', num: true, cell: (r) => Object.entries(r.hot).map(([c, v]) => `${c} ${amount(v)}`).join(' · ') },
              { head: 'Unswept deposits', num: true, cell: (r) => amount(r.unswept) },
              { head: 'In flight', num: true, cell: (r) => amount(r.inFlight) },
              { head: 'Covered', cell: (r) => <Badge tone={r.covered ? 'ok' : 'bad'}>{r.covered ? 'Yes' : 'SHORT'}</Badge> },
            ]}
          />
        </>
      )}
      {m.mode === 'mock' && <div className="sub" style={{ marginTop: 14 }}>Mock mode: chains and bank rails are simulated, so there is no signer or on-chain solvency to report.</div>}
    </>
  );
}
