import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, can, errorText, get } from '../api';
import { Badge, useAdmin } from '../ui';

interface Op {
  id: string;
  flow: string;
  userId: string;
  asset: string;
  amount: string;
  status: string;
  url?: string;
  address?: string;
  identifier?: string;
  cuit?: string;
  txid?: string;
}

const TONE: Record<string, 'ok' | 'warn' | 'bad' | 'mute'> = {
  pendiente: 'warn',
  acreditado: 'ok',
  settled: 'ok',
  rejected: 'bad',
  link_open: 'mute',
  awaiting_funds: 'mute',
  reserved: 'warn',
};

export function OrchestratorQueue() {
  const { admin, toast } = useAdmin();
  const qc = useQueryClient();
  const ops = useQuery({
    queryKey: ['orchestrator'],
    queryFn: () => get<Op[]>('/orchestrator/operations'),
    refetchInterval: 10_000,
  });
  const editable = can(admin, 'OWNER', 'OPS');

  async function accredit(id: string) {
    try {
      await api('POST', `/orchestrator/operations/${id}/accredit`, { operatorId: admin.email });
      toast('Acreditado en el ledger');
      await qc.invalidateQueries({ queryKey: ['orchestrator'] });
    } catch (e) {
      toast(errorText(e));
    }
  }

  const rows = ops.data ?? [];
  const pending = rows.filter((op) => op.status === 'pendiente').length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Orquestador</h1>
          <div className="sub">
            Pesos por Vita Wallet Business. USDT por la Web3 propia. {pending} pendiente{pending === 1 ? '' : 's'}. La acreditación no es automática.
          </div>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Flujo</th><th>Usuario</th><th>Monto</th><th>Estado</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((op) => (
              <tr key={op.id}>
                <td>{op.flow}</td>
                <td className="mono">{op.userId.slice(0, 8)}</td>
                <td>{op.amount} {op.asset}</td>
                <td><Badge tone={TONE[op.status] ?? 'mute'}>{op.status}</Badge></td>
                <td>
                  {editable && op.status === 'pendiente' && (
                    <button className="btn btn--primary" onClick={() => accredit(op.id)}>Acreditar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {ops.isError && <div className="empty">{errorText(ops.error)}</div>}
        {ops.data && rows.length === 0 && <div className="empty">No hay operaciones del orquestador.</div>}
      </div>
    </>
  );
}
