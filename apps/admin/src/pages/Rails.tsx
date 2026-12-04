import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, can, errorText, get } from '../api';
import { useAdmin } from '../ui';

interface Instruction { currency: string; rail: string; details: [string, string][] }

function Editor({ row, editable }: { row: Instruction; editable: boolean }) {
  const { toast } = useAdmin();
  const [details, setDetails] = useState(row.details);
  useEffect(() => setDetails(row.details), [row.details]);
  const dirty = JSON.stringify(details) !== JSON.stringify(row.details);
  const setCell = (i: number, j: 0 | 1, v: string) => setDetails(details.map((d, k) => (k === i ? (j === 0 ? [v, d[1]] : [d[0], v]) : d)) as [string, string][]);

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontSize: 15 }}>{row.currency}</b><span className="muted">{row.rail}</span></div>
      <div className="sub" style={{ marginBottom: 10 }}>Shown to users on “Deposit {row.currency}”, followed by their personal reference.</div>
      {details.map((d, i) => (
        <div key={i} className="toolbar" style={{ marginBottom: 6, flexWrap: 'nowrap' }}>
          <input className="input" style={{ width: 150 }} value={d[0]} disabled={!editable} aria-label="Label" onChange={(e) => setCell(i, 0, e.target.value)} />
          <input className="input" style={{ flex: 1 }} value={d[1]} disabled={!editable} aria-label="Value" onChange={(e) => setCell(i, 1, e.target.value)} />
          {editable && <button className="btn" aria-label="Remove row" onClick={() => setDetails(details.filter((_, k) => k !== i))}>✕</button>}
        </div>
      ))}
      {editable && (
        <div className="row-actions" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
          <button className="btn" onClick={() => setDetails([...details, ['', '']])}>Add row</button>
          <button className="btn btn--primary" disabled={!dirty} onClick={async () => {
            try {
              await api('PUT', `/admin/rails/${row.currency}`, { rail: row.rail, details });
              toast(`${row.currency} instructions saved`);
            } catch (e) { toast(errorText(e)); }
          }}>Save</button>
        </div>
      )}
    </div>
  );
}

export function Rails() {
  const { admin } = useAdmin();
  const { data } = useQuery({ queryKey: ['rails'], queryFn: () => get<Instruction[]>('/admin/rails') });
  return (
    <>
      <div className="page-head"><div><h1>Rails</h1><div className="sub">The receiving bank accounts users are told to pay into. Matching incoming transfers, payouts and returns arrive with the banking-partner integration.</div></div></div>
      <div className="banner banner--warn">Bank rails are not connected yet. On real networks cash deposits and withdrawals are switched off for users; these details only appear in mock mode.</div>
      <div className="grid grid--3">{data?.map((r) => <Editor key={r.currency} row={r} editable={can(admin, 'OWNER', 'OPS')} />)}</div>
    </>
  );
}
