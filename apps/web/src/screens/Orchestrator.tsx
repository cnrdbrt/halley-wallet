import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Operation } from '@halley/shared';
import { Button, ErrorText, Header, Loading, Screen } from '@halley/ui';
import { api, errorMessage } from '../api';
import { useMe } from '../hooks/queries';

const FLOWS = [
  { id: 'cobrar', label: 'Cobrar' },
  { id: 'depositar', label: 'Depositar' },
  { id: 'swap', label: 'Cambiar' },
  { id: 'recibir', label: 'Recibir USDT' },
  { id: 'usdt', label: 'Retirar USDT' },
  { id: 'pesos', label: 'Retirar pesos' },
] as const;

type FlowId = (typeof FLOWS)[number]['id'];

const STATUS: Record<string, string> = {
  link_open: 'Link listo',
  awaiting_funds: 'Esperando la transferencia',
  pendiente: 'Pendiente de operador',
  acreditado: 'Acreditado',
  reserved: 'Reserva tomada',
  settled: 'Enviado',
  rejected: 'Rechazado',
};

export function Orchestrator() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [flow, setFlow] = useState<FlowId>('cobrar');
  const [amount, setAmount] = useState('50000');
  const [cuit, setCuit] = useState('20111111112');
  const [from, setFrom] = useState<'ARS' | 'USDT'>('ARS');
  const [address, setAddress] = useState('T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb');
  const [cbu, setCbu] = useState('0000003100090000000001');
  const [holder, setHolder] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Operation | null>(null);

  const account = useQuery({
    queryKey: ['orch', me?.id],
    queryFn: () => api.orchestrator.account(me!.id),
    enabled: !!me,
  });
  const ops = useQuery({
    queryKey: ['orch-ops', me?.id],
    queryFn: () => api.orchestrator.list(me!.id),
    enabled: !!me,
  });

  if (!me) return <Loading />;
  const to = from === 'ARS' ? 'USDT' : 'ARS';

  async function run(work: () => Promise<Operation>) {
    setBusy(true);
    setErr('');
    try {
      const op = await work();
      setLast(op);
      await qc.invalidateQueries({ queryKey: ['orch'] });
      await qc.invalidateQueries({ queryKey: ['orch-ops'] });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Cuenta" right={me.userHandle ?? ''} />
      <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
        <Balance label="Pesos" value={account.data?.balances.ARS ?? '…'} />
        <Balance label="USDT" value={account.data?.balances.USDT ?? '…'} />
      </div>
      <p className="fine" style={{ marginTop: 8, lineHeight: 1.4 }}>
        Los pesos los mueve Vita Wallet Business. El USDT entra y sale por la Web3 propia. Nada de esto acredita solo: si queda pendiente, un operador lo confirma.
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
        {FLOWS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => { setFlow(item.id); setLast(null); setErr(''); }}
            style={{
              border: `1px solid ${flow === item.id ? 'var(--acc)' : 'var(--line)'}`,
              background: 'var(--panel)', color: 'var(--fg)', borderRadius: 8, padding: '6px 10px',
              font: '700 12px var(--font)', cursor: 'pointer',
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 16 }}>
        {flow === 'cobrar' && (
          <>
            <Field label="Monto en pesos" value={amount} onChange={setAmount} />
            <Button className="push" disabled={busy} onClick={() => run(() => api.orchestrator.openPayin({ userId: me.id, amount }))}>
              Generar link para mi cliente
            </Button>
            <p className="fine">El cliente no es el titular. El link lo abre la pasarela de Vita. El saldo aparece cuando un operador acredita.</p>
          </>
        )}
        {flow === 'depositar' && (
          <>
            <Field label="Monto en pesos" value={amount} onChange={setAmount} />
            <Field label="Tu CUIT" value={cuit} onChange={setCuit} />
            <Button disabled={busy} onClick={() => run(() => api.orchestrator.openDeposit({ userId: me.id, amount, cuit: cuit.replace(/\D/g, '') }))}>
              Preparar depósito
            </Button>
            {last?.flow === 'deposit' && last.status === 'awaiting_funds' && (
              <Button className="push" variant="ghost" disabled={busy} onClick={() => run(() => api.orchestrator.depositReceived(last.id, { amount: last.amount, cuit: last.cuit ?? '' }))}>
                Ya transferí
              </Button>
            )}
            <p className="fine">Solo puede transferir el titular. “Ya transferí” no acredita: deja la operación pendiente si el CUIT cierra.</p>
          </>
        )}
        {flow === 'swap' && (
          <>
            <Field label={`Monto en ${from}`} value={amount} onChange={setAmount} />
            <Button variant="ghost" onClick={() => setFrom(to)}>Cambiar sentido: {from} → {to}</Button>
            <Button className="push" disabled={busy} onClick={() => run(() => api.orchestrator.swap({ userId: me.id, from, to, amount }))}>
              {from === 'ARS' ? 'Pasar pesos a USDT' : 'Pasar USDT a pesos'}
            </Button>
            <p className="fine">Es un asiento. Vita cambia la cuenta de la empresa. No hay movimiento en la red. El spread queda en USDT.</p>
          </>
        )}
        {flow === 'recibir' && (
          <>
            <Button disabled={busy} onClick={() => run(() => api.orchestrator.openUsdt(me.id))}>Pedir dirección USDT</Button>
            <p className="fine">La dirección es de la Web3 propia, no de Vita. Cuando el pago entra, queda pendiente hasta que un operador acredita USDT, sin conversión.</p>
          </>
        )}
        {flow === 'usdt' && (
          <>
            <Field label="Monto USDT" value={amount} onChange={setAmount} />
            <Field label="Dirección TRC20" value={address} onChange={setAddress} />
            <Button className="push" disabled={busy} onClick={() => run(() => api.orchestrator.payoutCrypto({ userId: me.id, amount, address }))}>
              Retirar USDT
            </Button>
            <p className="fine">Se reconstruye tu historial. Si el USDT vino de un cambio, no se devuelven los pesos. Sale de la Web3 propia.</p>
          </>
        )}
        {flow === 'pesos' && (
          <>
            <Field label="Monto en pesos" value={amount} onChange={setAmount} />
            <Field label="CBU o CVU" value={cbu} onChange={setCbu} />
            <Field label="CUIT" value={cuit} onChange={setCuit} />
            <Field label="Titular" value={holder} onChange={setHolder} />
            <Button className="push" disabled={busy} onClick={() => run(() => api.orchestrator.payoutPesos({
              userId: me.id, amount, cbu: cbu.replace(/\D/g, ''), cuit: cuit.replace(/\D/g, ''), holder: holder || me.userHandle || 'Titular',
            }))}>
              Retirar pesos
            </Button>
            <p className="fine">Vita Wallet Business manda los pesos al banco. La Web3 no interviene.</p>
          </>
        )}
      </div>
      <ErrorText>{err}</ErrorText>
      {last && <Result op={last} />}
      <div className="kicker" style={{ marginTop: 18 }}>Tus operaciones</div>
      <OpList rows={ops.data} />
      <Button variant="ghost" className="push" onClick={() => navigate('/orchestrator/operador')}>Vista del operador</Button>
    </Screen>
  );
}

export function OrchestratorDesk() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [err, setErr] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [amount, setAmount] = useState('30');
  const ops = useQuery({ queryKey: ['orch-all'], queryFn: () => api.orchestrator.list() });
  const [rows, setRows] = useState<Operation[] | null>(null);
  const shown = rows ?? ops.data;

  async function refresh() {
    const next = await api.orchestrator.list();
    setRows(next);
    qc.setQueryData(['orch-all'], next);
    await qc.invalidateQueries({ queryKey: ['orch'] });
    await qc.invalidateQueries({ queryKey: ['orch-ops'] });
  }

  async function accredit(id: string) {
    setErr('');
    try {
      await api.orchestrator.accredit(id, 'operador');
      await refresh();
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  async function inbound() {
    setErr('');
    try {
      await api.orchestrator.usdtInbound({ identifier, amount, txid: `tx-${Date.now()}` });
      await refresh();
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/orchestrator')} title="Operador" />
      <p className="fine" style={{ marginTop: 12, lineHeight: 1.4 }}>
        Pendiente es plata ya en la recaudadora. Acreditado es saldo en el ledger. La acreditación es manual.
      </p>
      <OpList rows={shown} onAccredit={accredit} />
      <div className="kicker" style={{ marginTop: 16 }}>Registrar USDT que llegó a la Web3</div>
      <Field label="Identificador" value={identifier} onChange={setIdentifier} />
      <Field label="Monto USDT" value={amount} onChange={setAmount} />
      <Button onClick={inbound}>Dejar pendiente</Button>
      <ErrorText>{err}</ErrorText>
    </Screen>
  );
}

function Balance({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ flex: 1, border: '1px solid var(--line)', borderRadius: 12, padding: 12, background: 'var(--panel)' }}>
      <div className="kicker">{label}</div>
      <div style={{ fontWeight: 800, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label style={{ display: 'block', marginTop: 10 }}>
      <span className="kicker">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Result({ op }: { op: Operation }) {
  return (
    <div className="note" style={{ marginTop: 12, padding: 12, fontSize: 13, lineHeight: 1.45 }}>
      <b>{STATUS[op.status] ?? op.status}.</b> {op.flow} · {op.amount} {op.asset}
      {op.url && <div style={{ marginTop: 6, wordBreak: 'break-all' }}>Link: {op.url}</div>}
      {op.address && <div style={{ marginTop: 6, wordBreak: 'break-all' }}>Dirección: {op.address}</div>}
      {op.identifier && <div>Identificador: {op.identifier}</div>}
      {op.reference && <div>Referencia: {op.reference}</div>}
    </div>
  );
}

function OpList({ rows, onAccredit }: { rows?: Operation[]; onAccredit?: (id: string) => void }) {
  if (!rows) return <div className="fine">Cargando…</div>;
  if (!rows.length) return <div className="fine">Todavía no hay operaciones.</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
      {rows.map((op) => (
        <div key={op.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
            <b>{op.flow}</b>
            <span>{STATUS[op.status] ?? op.status}</span>
          </div>
          <div className="fine">{op.amount} {op.asset} · {op.userId.slice(0, 8)}</div>
          {onAccredit && op.status === 'pendiente' && (
            <Button size="md" style={{ marginTop: 6 }} onClick={() => onAccredit(op.id)}>Acreditar</Button>
          )}
        </div>
      ))}
    </div>
  );
}
