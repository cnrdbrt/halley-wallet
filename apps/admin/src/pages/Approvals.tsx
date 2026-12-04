import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, can, get } from '../api';
import { Badge, Table, useAction, useAdmin, when } from '../ui';

interface Approval {
  id: string; action: string; payload: Record<string, unknown>; reason: string; status: string;
  requestedBy: string; requestedByEmail: string | null; approvedByEmail: string | null; createdAt: number; decidedAt: number | null;
}

export function Approvals() {
  const { admin } = useAdmin();
  const [status, setStatus] = useState('PENDING');
  const { data } = useQuery({ queryKey: ['approvals', status], queryFn: () => get<Approval[]>(`/admin/approvals${status ? `?status=${status}` : ''}`), refetchInterval: 10_000 });
  const act = useAction();
  const decider = can(admin, 'OWNER', 'OPS', 'COMPLIANCE');

  return (
    <>
      <div className="page-head"><div><h1>Approvals</h1><div className="sub">Dual control: ledger adjustments and 2FA resets only run once a second operator approves them.</div></div></div>
      <div className="toolbar">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="PENDING">Pending</option><option value="">All</option><option>APPROVED</option><option>REJECTED</option>
        </select>
      </div>
      <Table
        rows={data} rowKey={(a) => a.id} empty="Nothing to decide."
        columns={[
          { head: 'When', cell: (a) => when(a.createdAt) },
          { head: 'Action', cell: (a) => <b>{a.action.replace(/_/g, ' ')}</b> },
          { head: 'Details', cell: (a) => <pre className="json">{JSON.stringify(a.payload, null, 1)}</pre> },
          { head: 'Reason', cell: (a) => <span style={{ maxWidth: 260, display: 'inline-block' }}>{a.reason}</span> },
          { head: 'Requested by', cell: (a) => a.requestedByEmail },
          { head: 'Status', cell: (a) => <><Badge>{a.status}</Badge>{a.approvedByEmail && <div className="muted">{a.approvedByEmail}</div>}</> },
          {
            head: '', cell: (a) => a.status === 'PENDING' && decider && (
              a.requestedBy === admin.id
                ? <span className="muted">Needs another operator</span>
                : (
                  <div className="row-actions">
                    <button className="btn btn--primary" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/approvals/${a.id}/approve`))}>Approve</button>
                    <button className="btn btn--danger" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/approvals/${a.id}/reject`))}>Reject</button>
                  </div>
                )
            ),
          },
        ]}
      />
    </>
  );
}
