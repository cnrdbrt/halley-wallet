import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { cuitValid, digits, fmtFiatWithCode, getFiat, parseAmountInput, toWire } from '@halley/shared';
import { Button, Card, ErrorText, Header, Loading, Screen } from '@halley/ui';
import { api, errorMessage, newIdempotencyKey } from '../api';
import { useActiveAccount, useRefreshMoney, useServerConfig } from '../hooks/queries';
import { copyText } from '../lib/clipboard';
import { ASSET_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';
import { flash } from '../state/ui';

export function CashDeposit() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const draft = useDrafts((s) => s.cash);
  const setDrafts = useDrafts((s) => s.set);
  const refresh = useRefreshMoney();
  const { data: cfg } = useServerConfig();
  const [attempt, setAttempt] = useState(0);
  const keys = useRef<string[]>([]);
  if (!keys.current[attempt]) keys.current[attempt] = newIdempotencyKey();
  const idem = keys.current[attempt];
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const cur = draft.cur;
  const amount = toWire(parseAmountInput(draft.amt), getFiat(cur).decimals);
  const amountStr = fmtFiatWithCode(cur, amount);
  const cuit = digits(draft.bank.cuit);
  const vita = !!cfg?.vita && cur === 'ARS';

  const ins = useQuery({
    queryKey: ['instructions', active?.id, cur, amount],
    queryFn: () => api.cash.instructions({ accountId: active!.id, currency: cur, amount }),
    enabled: !!cfg && !vita && !!active && Number(amount) > 0,
  });
  const created = useQuery({
    queryKey: ['vita-deposit', active?.id, cur, amount, cuit, attempt],
    queryFn: () => api.cash.deposit({ accountId: active!.id, currency: cur, amount, cuit }, idem),
    enabled: vita && !!active && Number(amount) > 0 && cuitValid(cuit),
    staleTime: Infinity,
    retry: false,
  });

  if (!(Number(amount) > 0)) return <Navigate to="/cash" replace />;
  if (vita && !cuitValid(cuit)) return <Navigate to="/cash" replace />;
  if (!cfg || !active) return <Loading />;

  const vitaRow = created.data?.vita;
  const fields = vita
    ? [
        { label: 'Titular', value: vitaRow?.walletName ?? '…' },
        { label: 'CVU', value: vitaRow?.cvu ?? '…' },
        { label: 'Alias', value: vitaRow?.alias ?? '…' },
        { label: 'Concepto', value: created.data?.reference ?? '…' },
        { label: 'Monto', value: amountStr },
      ]
    : ins.data
      ? [...ins.data.fields, { label: 'Reference / concepto', value: ins.data.reference }, { label: 'Amount', value: amountStr }]
      : null;

  if (!vita && !ins.data) return ins.isError ? <Navigate to="/cash" replace /> : <Loading />;
  if (vita && created.isLoading) return <Loading label="Pidiendo el CVU a Vita…" />;

  async function confirm() {
    if (busy || !active) return;
    if (vita) {
      if (!created.data) return;
      refresh();
      setDrafts({
        done: {
          title: 'Depósito pendiente',
          sub: `Cuando Vita acredite la transferencia vas a ver ${amountStr} en tu saldo. Concepto ${created.data.reference}.`,
        },
      });
      navigate('/cash/done', { replace: true });
      return;
    }
    setBusy(true);
    try {
      const res = await api.cash.deposit({ accountId: active.id, currency: cur, amount }, idem);
      refresh();
      setDrafts({
        done: {
          title: 'Deposit pending',
          sub: `We’ll credit ${amountStr} to your ${cur} balance as soon as the transfer arrives. Reference ${res.reference}.`,
        },
      });
      navigate('/cash/done', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  const shownError = err || (created.isError ? errorMessage(created.error) : '');

  return (
    <Screen>
      <Header
        onBack={() => navigate('/cash')} title={vita ? 'Depositar pesos' : `Deposit ${cur}`}
        right={<img src={ASSET_ICON[cur]} alt="" className="round" width={20} height={20} />}
      />
      <div style={{ color: 'var(--mute)', fontSize: 13, lineHeight: 1.5, marginTop: 12 }}>
        {vita ? (
          <>
            Transferí <span style={{ color: 'var(--fg)', fontWeight: 700 }}>{amountStr}</span> al CVU de Vita Orchestrator.
            Usá el concepto tal cual para que podamos acreditarlo.
          </>
        ) : (
          <>
            Send <span style={{ color: 'var(--fg)', fontWeight: 700 }}>{amountStr}</span> by {ins.data!.rail} to the account below.
            Include the reference so we can match it to you.
          </>
        )}
      </div>
      {fields && (
        <Card style={{ marginTop: 14 }}>
          {fields.map((f) => (
            <button
              key={f.label} type="button" className="row" aria-label={`Copy ${f.label}`}
              onClick={async () => f.value !== '…' && (await copyText(f.value)) && flash('Copiado')}
              style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'none', color: 'var(--fg)', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
            >
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 11, color: 'var(--mute)' }}>{f.label}</span>
                <span style={{ fontWeight: 700, fontSize: 13, wordBreak: 'break-all' }}>{f.value}</span>
              </span>
              <span style={{ fontSize: 12, color: 'var(--mute)', flex: 'none' }}>⧉</span>
            </button>
          ))}
        </Card>
      )}
      <div className="note note--warn" style={{ marginTop: 10 }}>
        {vita
          ? <><b>El concepto es obligatorio.</b> Sin él, o si la cuenta no está a tu nombre, Vita no acredita el depósito.</>
          : <><b>Reference is required.</b> Transfers without it, or from an account not in your name, are returned.</>}
      </div>
      <div className="small" style={{ marginTop: 10 }}>
        {vita
          ? 'Queda pendiente hasta que Vita acredite. Al juntar 50.000 ARS, esa billetera se convierte a USDT en TRC20.'
          : `${ins.data!.timing}. You'll see it under Activity as Pending until it clears.`}
      </div>
      <ErrorText>{shownError}</ErrorText>
      {vita && created.isError ? (
        <Button className="push" onClick={() => setAttempt((n) => n + 1)}>Reintentar</Button>
      ) : (
        <Button className="push" onClick={confirm} disabled={busy || (vita && !created.data)}>
          {vita ? 'Ya transferí' : "I've made the transfer"}
        </Button>
      )}
    </Screen>
  );
}
