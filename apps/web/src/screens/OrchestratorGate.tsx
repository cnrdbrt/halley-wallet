import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { Operation } from '@halley/shared';
import { api, errorMessage } from '../api';

/** The page a client's browser opens. It is not the account holder, and paying does not credit them. */
export function PayGate() {
  const { id = '' } = useParams();
  const [op, setOp] = useState<Operation | null | undefined>(undefined);
  const [out, setOut] = useState('');

  useEffect(() => {
    api.orchestrator.list().then((rows) => setOp(rows.find((row) => row.id === id) ?? null)).catch((e) => {
      setOut(errorMessage(e));
      setOp(null);
    });
  }, [id]);

  async function pay(event: React.FormEvent) {
    event.preventDefault();
    if (!op) return;
    try {
      await api.orchestrator.payinReceived(op.id, op.amount);
      setOut('Pago recibido por la recaudadora. Queda pendiente de un operador.');
    } catch (e) {
      setOut(errorMessage(e));
    }
  }

  return (
    <Gate title="Pasarela de cobro">
      <p>El cliente no es el titular de la cuenta.</p>
      <h1>Pagar a Halley</h1>
      {op === undefined && <p>Buscando la orden…</p>}
      {op === null && <p>Esa orden no está.</p>}
      {op && (
        <>
          <div className="gate-amt">{op.amount} pesos</div>
          <p>Código de la orden: {op.publicCode ?? op.id}</p>
          <form onSubmit={pay}>
            <label>Nombre del cliente<input name="payer" required defaultValue="Cliente de prueba" /></label>
            <label>CUIT del cliente<input name="cuit" required defaultValue="27999888776" /></label>
            <button type="submit">Transferir</button>
          </form>
        </>
      )}
      {out && <p className="gate-ok">{out}</p>}
    </Gate>
  );
}

/** On-chain USDT landing on the house Web3 address. It stays pending and is not converted. */
export function UsdtGate() {
  const { identifier = '' } = useParams();
  const [op, setOp] = useState<Operation | null | undefined>(undefined);
  const [out, setOut] = useState('');

  useEffect(() => {
    api.orchestrator.list().then((rows) => setOp(rows.find((row) => row.identifier === identifier && row.flow === 'usdt_receive') ?? null)).catch((e) => {
      setOut(errorMessage(e));
      setOp(null);
    });
  }, [identifier]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!op?.identifier) return;
    const amount = String(new FormData(event.currentTarget).get('amount') ?? '');
    try {
      await api.orchestrator.usdtInbound({ identifier: op.identifier, amount, txid: `tx-${Date.now()}` });
      setOut('USDT visto en la red. Queda pendiente de un operador. No se convirtió.');
    } catch (e) {
      setOut(errorMessage(e));
    }
  }

  return (
    <Gate title="Recibir USDT">
      <p>La dirección es de la Web3 propia, no de Vita Wallet.</p>
      <h1>Enviar USDT</h1>
      {op === undefined && <p>Buscando la dirección…</p>}
      {op === null && <p>Ese identificador no está asignado.</p>}
      {op && (
        <>
          <p>Red {op.network ?? 'TRC20'}</p>
          <p>Dirección<br /><b style={{ wordBreak: 'break-all' }}>{op.address}</b></p>
          <p>Identificador<br /><b style={{ wordBreak: 'break-all' }}>{op.identifier}</b></p>
          <form onSubmit={send}>
            <label>Monto USDT<input name="amount" required defaultValue="25" /></label>
            <button type="submit">Enviar USDT</button>
          </form>
        </>
      )}
      {out && <p className="gate-ok">{out}</p>}
    </Gate>
  );
}

function Gate({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="screen" aria-label={title} style={{ background: '#f4f1ea', color: '#1c1915', fontFamily: 'Georgia, serif' }}>
      <style>{`
        .gate-amt { font-size: 28px; font-weight: 700; }
        .gate-ok { color: #1f6b4a; font-weight: 700; }
        .screen label { display: block; font-size: 13px; margin-top: 14px; }
        .screen input { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 10px; border: 1px solid #ddd; border-radius: 8px; font: inherit; }
        .screen button[type="submit"] { margin-top: 18px; width: 100%; padding: 12px; border: 0; border-radius: 10px; background: #1f6b4a; color: white; font-weight: 700; cursor: pointer; }
        .screen h1 { font-size: 22px; margin: 0 0 8px; }
        .screen p { line-height: 1.45; color: #4a453c; }
      `}</style>
      {children}
    </main>
  );
}
