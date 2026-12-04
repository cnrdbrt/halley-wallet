import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  RAILS, bankFormToBeneficiary, beneficiaryShort, fmtFiatWithCode, getFiat, parseAmountInput, toWire, validateBankForm,
  withdrawSummaryRows,
} from '@halley/shared';
import { Button, Card, ErrorText, Header, Row, Screen } from '@halley/ui';
import { api, errorMessage, newIdempotencyKey } from '../api';
import { useActiveAccount, useRefreshMoney } from '../hooks/queries';
import { useDrafts } from '../state/drafts';

export function CashConfirm() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const draft = useDrafts((s) => s.cash);
  const setDrafts = useDrafts((s) => s.set);
  const refresh = useRefreshMoney();
  const key = useRef(newIdempotencyKey());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const cur = draft.cur;
  const rail = RAILS[cur];
  const amount = toWire(parseAmountInput(draft.amt), getFiat(cur).decimals);
  const formOk = Number(amount) > 0 && Object.keys(validateBankForm(cur, draft.bank)).length === 0;
  if (!formOk || !active) return <Navigate to="/cash" replace />;

  const amountStr = fmtFiatWithCode(cur, amount);

  async function confirm() {
    if (busy || !active) return;
    setBusy(true);
    try {
      const beneficiary = bankFormToBeneficiary(cur, draft.bank);
      await api.cash.withdraw({ accountId: active.id, currency: cur, amount, beneficiary, save: draft.saveBene }, key.current);
      refresh();
      setDrafts({
        done: {
          title: 'Withdrawal started',
          sub: `${amountStr} is on its way to ${beneficiary.holderName} (${beneficiaryShort(beneficiary)}). ${rail.withdrawTiming}.`,
        },
      });
      navigate('/cash/done', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/cash')} title="Confirm withdrawal" />
      <div style={{ textAlign: 'center', marginTop: 24 }}>
        <div style={{ font: '800 34px/1 var(--font)', letterSpacing: '-.03em' }}>{amountStr}</div>
        <div style={{ fontSize: 13, color: 'var(--mute)', marginTop: 8 }}>via {rail.name}</div>
      </div>
      <Card style={{ marginTop: 22 }}>
        {withdrawSummaryRows(cur, draft.bank, active.name).map((r) => (
          <Row key={r.label} label={r.label} valueStyle={{ wordBreak: 'break-all', fontSize: 13 }}>{r.value}</Row>
        ))}
      </Card>
      <div className="small" style={{ marginTop: 12 }}>{rail.withdrawTiming}. The name on the destination account must match yours.</div>
      <ErrorText>{err}</ErrorText>
      <div className="push" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, paddingTop: 12 }}>
        <Button variant="ghost" onClick={() => navigate('/cash')}>Back</Button>
        <Button onClick={confirm} disabled={busy}>Confirm</Button>
      </div>
    </Screen>
  );
}
