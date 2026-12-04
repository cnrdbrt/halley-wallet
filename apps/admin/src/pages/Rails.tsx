import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, can, errorText, get } from '../api';
import { Badge, useAdmin } from '../ui';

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

interface VitaWallet {
  id: string;
  name: string;
  cvu: string;
  alias: string;
  monthly_volume_usd: number;
  monthly_limit_usd: number;
  ars_balance: number;
}
interface VitaPayin { id: string; cuit: string; amount_ars: number; status: string; wallet_id: string }
interface VitaSnapshot {
  enabled: boolean;
  error?: string;
  holdArs: number;
  monthlyLimitUsd: number;
  usdtNetwork: string;
  autoSwap: boolean;
  wallets?: VitaWallet[];
  external?: { address: string; network: string }[];
  nextPayout?: { address: string; network: string } | null;
  payins?: VitaPayin[];
}

function ars(n: number) {
  return n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
}

function VitaPanel() {
  const { admin, toast } = useAdmin();
  const qc = useQueryClient();
  const { data, isError, error } = useQuery({ queryKey: ['vita'], queryFn: () => get<VitaSnapshot>('/admin/vita'), refetchInterval: 15_000 });
  const editable = can(admin, 'OWNER', 'OPS');
  async function run(path: string, ok: string) {
    try {
      await api('POST', path);
      toast(ok);
      await qc.invalidateQueries({ queryKey: ['vita'] });
    } catch (e) { toast(errorText(e)); }
  }
  if (isError) return <div className="banner banner--bad">{errorText(error)}</div>;
  if (!data) return <div className="muted">Loading Vita Orchestrator…</div>;
  if (!data.enabled) {
    return <div className="banner banner--warn">Vita Orchestrator is off (VITA_ENABLED=false). ARS deposits stay on the mock rail.</div>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
      {data.error && <div className="banner banner--bad">Vita no respondió: {data.error}</div>}
      <div className="card">
        <b>Vita Orchestrator</b>
        <div className="sub">
          Payin ARS por CVU, acreditación, hold hasta {ars(data.holdArs)} por billetera, conversión a USDT {data.usdtNetwork}.
          Tope mensual USD {data.monthlyLimitUsd.toLocaleString('en-US')} por billetera. La rotación elige la de menor volumen.
          {data.autoSwap ? ' La conversión automática está activa.' : ' La conversión automática está apagada: usá el botón de cada billetera.'}
        </div>
        {data.nextPayout && <div className="sub">Próximo retiro externo: <span className="mono">{data.nextPayout.address}</span> · {data.nextPayout.network}</div>}
      </div>
      <div className="grid grid--2">
        {(data.wallets ?? []).map((w) => (
          <div key={w.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{w.name || w.id}</b><span className="muted">{w.id}</span></div>
            <div className="sub mono">{w.cvu}</div>
            <div className="sub">{w.alias} · {ars(w.ars_balance)} · USD {w.monthly_volume_usd.toFixed(0)} / {w.monthly_limit_usd.toFixed(0)}</div>
            {editable && (
              <button className="btn" disabled={w.ars_balance < data.holdArs} onClick={() => run(`/admin/vita/wallets/${w.id}/swap`, `Swap pedido para ${w.name || w.id}`)}>
                Convertir a USDT
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Payin</th><th>CUIT</th><th>Monto</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(data.payins ?? []).map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.id}</td>
                <td>{p.cuit}</td>
                <td>{ars(p.amount_ars)}</td>
                <td><Badge tone={p.status === 'accredited' ? 'ok' : p.status === 'pending' ? 'warn' : 'mute'}>{p.status}</Badge></td>
                <td>{editable && p.status === 'pending' && <button className="btn btn--primary" onClick={() => run(`/admin/vita/payins/${p.id}/accredit`, `Acreditado ${p.id}`)}>Acreditar</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(data.payins ?? []).length === 0 && <div className="empty">No hay payins.</div>}
      </div>
    </div>
  );
}

export function Rails() {
  const { admin } = useAdmin();
  const { data } = useQuery({ queryKey: ['rails'], queryFn: () => get<Instruction[]>('/admin/rails') });
  return (
    <>
      <div className="page-head"><div><h1>Rails</h1><div className="sub">ARS entra por Vita Orchestrator. USD y EUR siguen en el riel de prueba hasta que tengan proveedor.</div></div></div>
      <VitaPanel />
      <div className="grid grid--3">{data?.map((r) => <Editor key={r.currency} row={r} editable={can(admin, 'OWNER', 'OPS') && r.currency !== 'ARS'} />)}</div>
    </>
  );
}
