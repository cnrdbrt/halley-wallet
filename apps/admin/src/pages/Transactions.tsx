import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, can, get } from '../api';
import { Badge, ReasonModal, Table, amount, short, useAction, useAdmin, usd, when, who } from '../ui';

type UserRef = { id: string; userHandle: string | null; telegramUsername: string | null };
interface Withdrawal {
  id: string; status: string; asset: string; chain: string; amount: string; amountUsd: number; toAddress: string; fromAddress: string | null;
  txid: string | null; explorerUrl: string | null; error: string | null; approvedBy: string | null; createdAt: number; account: string; user: UserRef & { kycTier: number };
}
interface Deposit { id: string; status: string; asset: string; chain: string; amount: string; address: string; fromAddress: string | null; txid: string | null; explorerUrl: string | null; createdAt: number; account: string; user: UserRef }
interface Conversion { id: string; fromAsset: string; toAsset: string; amountIn: string; amountOut: string; rate: string; spreadBps: number; createdAt: number; account: string; user: UserRef }
interface Fiat { id: string; status: string; direction: string; currency: string; rail: string; amount: string; reference: string; createdAt: number; account: string; user: UserRef }

const TABS = ['Withdrawals', 'Deposits', 'Conversions', 'Fiat'] as const;
const userCell = (u: UserRef) => <Link to={`/users/${u.id}`} onClick={(e) => e.stopPropagation()}>{who(u)}</Link>;
const txLink = (txid: string | null, url: string | null) => (txid ? (url ? <a href={url} target="_blank" rel="noopener noreferrer" className="mono">{short(txid)}</a> : <span className="mono">{short(txid)}</span>) : <span className="muted">—</span>);

export function Transactions() {
  const { admin } = useAdmin();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Withdrawals');
  const [status, setStatus] = useState('REQUESTED');
  const [rejecting, setRejecting] = useState<Withdrawal | null>(null);
  const act = useAction();
  const decide = can(admin, 'OWNER', 'OPS', 'COMPLIANCE');

  const withdrawals = useQuery({ queryKey: ['tx-w', status], queryFn: () => get<Withdrawal[]>(`/admin/tx/withdrawals${status ? `?status=${status}` : ''}`), enabled: tab === 'Withdrawals', refetchInterval: 10_000 });
  const deposits = useQuery({ queryKey: ['tx-d'], queryFn: () => get<Deposit[]>('/admin/tx/deposits'), enabled: tab === 'Deposits' });
  const conversions = useQuery({ queryKey: ['tx-c'], queryFn: () => get<Conversion[]>('/admin/tx/conversions'), enabled: tab === 'Conversions' });
  const fiat = useQuery({ queryKey: ['tx-f'], queryFn: () => get<Fiat[]>('/admin/tx/fiat'), enabled: tab === 'Fiat' });

  return (
    <>
      <div className="page-head"><div><h1>Transactions</h1><div className="sub">Withdrawals above the auto-approve limit wait here. The user’s funds are already reserved; rejecting returns them.</div></div></div>
      <div className="tabs" role="group" aria-label="Transaction type">
        {TABS.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === 'Withdrawals' && (
        <>
          <div className="toolbar">
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
              <option value="REQUESTED">Waiting for approval</option>
              <option value="">All</option>
              {['APPROVED', 'GAS_FUNDED', 'BROADCAST', 'CONFIRMED', 'FAILED', 'REFUNDED'].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <Table
            rows={withdrawals.data} rowKey={(w) => w.id} empty={status === 'REQUESTED' ? 'Nothing is waiting for approval.' : 'No withdrawals.'}
            columns={[
              { head: 'When', cell: (w) => when(w.createdAt) },
              { head: 'User', cell: (w) => <>{userCell(w.user)} <span className="muted">· tier {w.user.kycTier}</span></> },
              { head: 'Amount', num: true, cell: (w) => <><b>{amount(w.amount)} {w.asset}</b><div className="muted">{usd(w.amountUsd)}</div></> },
              { head: 'To', cell: (w) => <><span className="mono">{short(w.toAddress, 10, 8)}</span><div className="muted">{w.chain} · from one-time {short(w.fromAddress)}</div></> },
              { head: 'Status', cell: (w) => <><Badge>{w.status}</Badge>{w.error && <div className="muted" style={{ maxWidth: 220 }}>{w.error}</div>}</> },
              { head: 'Tx', cell: (w) => txLink(w.txid, w.explorerUrl) },
              {
                head: '', cell: (w) => (
                  <div className="row-actions">
                    {w.status === 'REQUESTED' && decide && (
                      <>
                        <button className="btn btn--primary" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/tx/withdrawals/${w.id}/approve`))}>Approve</button>
                        <button className="btn btn--danger" onClick={() => setRejecting(w)}>Reject…</button>
                      </>
                    )}
                    {['APPROVED', 'GAS_FUNDED', 'BROADCAST'].includes(w.status) && can(admin, 'OWNER', 'OPS') && (
                      <button className="btn" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/tx/withdrawals/${w.id}/retry`))}>Nudge</button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </>
      )}

      {tab === 'Deposits' && (
        <Table rows={deposits.data} rowKey={(d) => d.id} empty="No deposits yet." columns={[
          { head: 'When', cell: (d) => when(d.createdAt) },
          { head: 'User', cell: (d) => userCell(d.user) },
          { head: 'Amount', num: true, cell: (d) => <b>{amount(d.amount)} {d.asset}</b> },
          { head: 'Chain', cell: (d) => d.chain },
          { head: 'From', cell: (d) => <span className="mono">{short(d.fromAddress)}</span> },
          { head: 'Status', cell: (d) => <Badge>{d.status}</Badge> },
          { head: 'Tx', cell: (d) => txLink(d.txid, d.explorerUrl) },
        ]} />
      )}

      {tab === 'Conversions' && (
        <Table rows={conversions.data} rowKey={(c) => c.id} empty="No conversions yet." columns={[
          { head: 'When', cell: (c) => when(c.createdAt) },
          { head: 'User', cell: (c) => userCell(c.user) },
          { head: 'Paid', num: true, cell: (c) => `${amount(c.amountIn)} ${c.fromAsset}` },
          { head: 'Received', num: true, cell: (c) => `${amount(c.amountOut)} ${c.toAsset}` },
          { head: 'Rate', num: true, cell: (c) => amount(c.rate) },
          { head: 'Spread', num: true, cell: (c) => `${c.spreadBps} bps` },
        ]} />
      )}

      {tab === 'Fiat' && (
        <Table rows={fiat.data} rowKey={(f) => f.id} empty="No bank transfers. Rails are connected once the banking partner is live." columns={[
          { head: 'When', cell: (f) => when(f.createdAt) },
          { head: 'User', cell: (f) => userCell(f.user) },
          { head: 'Direction', cell: (f) => f.direction },
          { head: 'Amount', num: true, cell: (f) => <b>{amount(f.amount)} {f.currency}</b> },
          { head: 'Rail', cell: (f) => f.rail },
          { head: 'Reference', cell: (f) => <span className="mono">{f.reference}</span> },
          { head: 'Status', cell: (f) => <Badge>{f.status}</Badge> },
        ]} />
      )}

      {rejecting && (
        <ReasonModal
          title={`Reject ${amount(rejecting.amount)} ${rejecting.asset}`} danger confirmLabel="Reject and refund"
          hint="The reserved funds go straight back to the user’s balance and the transfer shows as Failed in their activity."
          onClose={() => setRejecting(null)} onSubmit={(reason) => api('POST', `/admin/tx/withdrawals/${rejecting.id}/reject`, { reason })}
        />
      )}
    </>
  );
}
