import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, can, errorText, get } from '../api';
import { Table, amount, useAction, useAdmin } from '../ui';

interface Rule { id: string; pair: string; operation: string; tier: number; bps: number; updatedBy: string; updatedAt: string }
interface PricingData { prices: Record<string, string>; rules: Rule[] }

export function Pricing() {
  const { admin, toast } = useAdmin();
  const { data, refetch } = useQuery({ queryKey: ['pricing'], queryFn: () => get<PricingData>('/admin/pricing'), refetchInterval: 10_000 });
  const act = useAction();
  const editable = can(admin, 'OWNER', 'OPS');
  const [f, setF] = useState({ pair: '*', operation: 'CONVERT', tier: 0, bps: 100 });

  async function save() {
    try {
      await api('PUT', '/admin/pricing/rules', f);
      toast('Rule saved');
      await refetch();
    } catch (e) {
      toast(errorText(e));
    }
  }
  const preview = (pair: string, bps: number) => {
    const [a, b] = pair.split('/');
    if (!data || !b) return '—';
    const mid = Number(data.prices[a]) / Number(data.prices[b]);
    return Number.isFinite(mid) ? `1 ${a} = ${amount((mid * (1 - bps / 10_000)).toPrecision(8))} ${b} (mid ${amount(mid.toPrecision(8))})` : '—';
  };

  return (
    <>
      <div className="page-head"><div><h1>Pricing</h1><div className="sub">Users are quoted mid × (1 − spread). The spread is the only revenue and is never shown to them as a fee.</div></div></div>

      <h2 style={{ marginTop: 0 }}>Oracle (USD mid)</h2>
      <div className="grid grid--4">
        {data && Object.entries(data.prices).map(([asset, p]) => (
          <div className="card" key={asset}><div className="stat-label">{asset}</div><div className="stat-value" style={{ fontSize: 18 }}>{Number(p) > 0 ? amount(Number(p).toPrecision(8)) : 'stale'}</div></div>
        ))}
      </div>

      <h2>Spread rules</h2>
      <div className="sub" style={{ margin: '0 0 10px' }}>The most specific rule wins: an exact pair like SOL/USDT beats “*”. Spreads are capped at 1000 bps (10%).</div>
      <Table
        rows={data?.rules} rowKey={(r) => r.id} empty="No rules."
        columns={[
          { head: 'Pair', cell: (r) => <b>{r.pair}</b> },
          { head: 'Operation', cell: (r) => r.operation },
          { head: 'Tier', num: true, cell: (r) => r.tier },
          { head: 'Spread', num: true, cell: (r) => `${r.bps} bps (${(r.bps / 100).toFixed(2)}%)` },
          { head: 'Effective rate now', cell: (r) => <span className="muted">{preview(r.pair, r.bps)}</span> },
          { head: 'Updated by', cell: (r) => r.updatedBy },
          {
            head: '', cell: (r) => editable && (
              <div className="row-actions">
                <button className="btn" onClick={() => setF({ pair: r.pair, operation: r.operation, tier: r.tier, bps: r.bps })}>Edit</button>
                {!(r.pair === '*' && r.tier === 0) && <button className="btn btn--danger" disabled={act.isPending} onClick={() => act.mutate(() => api('DELETE', `/admin/pricing/rules/${r.id}`))}>Delete</button>}
              </div>
            ),
          },
        ]}
      />

      {editable && (
        <>
          <h2>Add or change a rule</h2>
          <div className="card toolbar" style={{ marginBottom: 0 }}>
            <label className="field"><span>Pair (“*” or SOL/USDT)</span><input className="input" value={f.pair} onChange={(e) => setF({ ...f, pair: e.target.value.toUpperCase() })} /></label>
            <label className="field"><span>Operation</span><select className="input" value={f.operation} onChange={(e) => setF({ ...f, operation: e.target.value })}><option>CONVERT</option><option>CASH</option><option>SEND</option></select></label>
            <label className="field"><span>KYC tier</span><select className="input" value={f.tier} onChange={(e) => setF({ ...f, tier: Number(e.target.value) })}><option value={0}>0</option><option value={1}>1</option><option value={2}>2</option></select></label>
            <label className="field"><span>Spread (bps)</span><input className="input" type="number" min={0} max={1000} value={f.bps} onChange={(e) => setF({ ...f, bps: Number(e.target.value) })} /></label>
            <button className="btn btn--primary" style={{ alignSelf: 'flex-end' }} onClick={save}>Save rule</button>
            <div className="muted" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>{preview(f.pair, f.bps)}</div>
          </div>
        </>
      )}
    </>
  );
}
