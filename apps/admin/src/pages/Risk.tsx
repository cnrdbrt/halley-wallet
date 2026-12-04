import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, can, get } from '../api';
import { Badge, Table, useAction, useAdmin, when } from '../ui';

interface Flag { id: string; userId: string | null; refType: string; refId: string; rule: string; score: number; status: string; note: string | null; createdAt: string }

const RULES: Record<string, string> = {
  OVER_AUTO_APPROVE: 'Withdrawal above the auto-approve limit — decide it under Transactions.',
  FUNDS_ON_ONE_TIME_ADDRESS: 'A withdrawal failed after its one-time address was funded. The user was refunded; the coin may still be on that address.',
};

export function Risk() {
  const { admin } = useAdmin();
  const [status, setStatus] = useState('OPEN');
  const { data } = useQuery({ queryKey: ['flags', status], queryFn: () => get<Flag[]>(`/admin/risk/flags${status ? `?status=${status}` : ''}`), refetchInterval: 15_000 });
  const act = useAction();
  const decide = can(admin, 'OWNER', 'OPS', 'COMPLIANCE');
  const set = (id: string, s: string) => act.mutate(() => api('POST', `/admin/risk/flags/${id}`, { status: s }));

  return (
    <>
      <div className="page-head"><div><h1>Risk</h1><div className="sub">Flags raised by the system. Withdrawal limits and the auto-approve threshold live under Settings.</div></div></div>
      <div className="toolbar">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status"><option value="OPEN">Open</option><option value="">All</option><option>CLEARED</option><option>CONFIRMED</option></select>
      </div>
      <Table
        rows={data} rowKey={(f) => f.id} empty="No flags."
        columns={[
          { head: 'When', cell: (f) => when(new Date(f.createdAt).getTime()) },
          { head: 'Rule', cell: (f) => <><b>{f.rule.replace(/_/g, ' ')}</b><div className="muted" style={{ maxWidth: 420 }}>{f.note ?? RULES[f.rule] ?? ''}</div></> },
          { head: 'Score', num: true, cell: (f) => f.score },
          { head: 'User', cell: (f) => (f.userId ? <Link to={`/users/${f.userId}`}>open</Link> : '—') },
          { head: 'Reference', cell: (f) => <span className="mono">{f.refType} {f.refId.slice(0, 8)}</span> },
          { head: 'Status', cell: (f) => <Badge>{f.status}</Badge> },
          {
            head: '', cell: (f) => decide && f.status === 'OPEN' && (
              <div className="row-actions">
                <button className="btn" disabled={act.isPending} onClick={() => set(f.id, 'CLEARED')}>Clear</button>
                <button className="btn btn--danger" disabled={act.isPending} onClick={() => set(f.id, 'CONFIRMED')}>Confirm</button>
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
