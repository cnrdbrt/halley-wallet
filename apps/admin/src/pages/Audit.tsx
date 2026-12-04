import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { get } from '../api';
import { Badge, Table, when } from '../ui';

interface Row { id: string; at: number; admin: string | null; action: string; target: string | null; ip: string | null; detail: { outcome?: string; body?: unknown } | null }

export function Audit() {
  const [q, setQ] = useState('');
  const { data } = useQuery({ queryKey: ['audit', q], queryFn: () => get<Row[]>(`/admin/audit?q=${encodeURIComponent(q)}&take=200`), refetchInterval: 20_000 });
  return (
    <>
      <div className="page-head"><div><h1>Audit</h1><div className="sub">Every sign-in and every change made from this console, successful or not. Passwords and codes are redacted before they are stored.</div></div></div>
      <div className="toolbar"><input className="input" style={{ width: 320 }} placeholder="Filter by action or target…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter audit log" /></div>
      <Table
        rows={data} rowKey={(r) => r.id} empty="Nothing logged yet."
        columns={[
          { head: 'When', cell: (r) => when(r.at) },
          { head: 'Operator', cell: (r) => r.admin ?? <span className="muted">—</span> },
          { head: 'Action', cell: (r) => <span className="mono">{r.action}</span> },
          { head: 'Target', cell: (r) => <span className="mono">{r.target ? r.target.slice(0, 36) : '—'}</span> },
          { head: 'Outcome', cell: (r) => (r.action === 'LOGIN_FAILED' ? <Badge tone="bad">failed</Badge> : r.detail?.outcome ? <Badge tone={r.detail.outcome === 'ok' ? 'ok' : 'bad'}>{r.detail.outcome}</Badge> : <Badge tone="ok">ok</Badge>) },
          { head: 'Request', cell: (r) => (r.detail?.body && Object.keys(r.detail.body as object).length ? <pre className="json">{JSON.stringify(r.detail.body)}</pre> : null) },
          { head: 'IP', cell: (r) => <span className="muted">{r.ip ?? ''}</span> },
        ]}
      />
    </>
  );
}
