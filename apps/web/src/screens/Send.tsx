import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CHAINS, D, getCrypto, parseAmountInput, sanitizeAmountInput, toWire, validateAddress } from '@halley/shared';
import { AmountInput, Button, ErrorText, Header, Loading, Screen, Segmented } from '@halley/ui';
import { api, errorMessage } from '../api';
import { useActiveAccount, useMoney, usePortfolio, useServerConfig } from '../hooks/queries';
import { ASSET_ICON, CHAIN_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';

export function Send() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { money, bal } = useMoney();
  const draft = useDrafts((s) => s.send);
  const patch = useDrafts((s) => s.patch);
  const [err, setErr] = useState<{ field: 'to' | 'amt'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: cfg } = useServerConfig();

  if (!active || !p.ready) return <Loading />;
  if (!p.tokens.length) {
    return (
      <Screen>
        <Header onBack={() => navigate('/')} title="Send" />
        <div className="small" style={{ marginTop: 18 }}>Every crypto asset is hidden. Un-hide one under Manage assets to send it.</div>
      </Screen>
    );
  }

  const tok = p.tokens.find((t) => t.sym === draft.sym) ?? p.tokens[0];
  const netId = tok.chains.includes(draft.net) ? draft.net : tok.chains[0];
  const net = CHAINS[netId];
  const amount = parseAmountInput(draft.amt);
  const set = (v: Partial<typeof draft>) => { patch('send', v); setErr(null); };

  async function review() {
    if (busy || !active) return;
    const to = draft.to.trim();
    if (!validateAddress(netId, to)) return setErr({ field: 'to', text: `That doesn’t look like a ${net.name} address` });
    if (amount.lte(0)) return setErr({ field: 'amt', text: 'Enter an amount' });
    if (amount.gt(D(tok.amount))) return setErr({ field: 'amt', text: `Not enough ${tok.sym}` });
    setBusy(true);
    try {
      const amt = toWire(amount, getCrypto(tok.sym).decimals);
      const preview = await api.withdrawals.preview({ accountId: active.id, asset: tok.sym, chain: netId, toAddress: to, amount: amt });
      patch('send', { sym: tok.sym, net: netId, to, amt, ...preview });
      navigate('/send/confirm');
    } catch (e) {
      setErr({ field: 'amt', text: errorMessage(e) });
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Send" right={active.name} />
      <div className="kicker" style={{ marginTop: 18 }}>Asset</div>
      <Segmented
        label="Asset" value={tok.sym} onChange={(sym) => set({ sym })}
        options={p.tokens.map((t) => ({ id: t.sym, label: t.sym, icon: ASSET_ICON[t.sym] }))}
      />
      <div className="kicker" style={{ marginTop: 14 }}>Recipient's network</div>
      <Segmented
        label="Recipient's network" value={netId} onChange={(n) => set({ net: n })}
        options={tok.chains.map((c) => ({ id: c, label: CHAINS[c].name, icon: CHAIN_ICON[c] }))}
      />
      <label className="kicker" style={{ marginTop: 14 }} htmlFor="send-to">To</label>
      <input
        id="send-to" className={'input' + (err?.field === 'to' ? ' is-bad' : '')} style={{ fontSize: 13, fontWeight: 400 }}
        value={draft.to} placeholder={net.addressPlaceholder} autoComplete="off" autoCapitalize="none" spellCheck={false}
        onChange={(e) => set({ to: e.target.value })}
      />
      <div className="kicker" style={{ marginTop: 14 }}>Amount</div>
      <AmountInput
        label="Amount" value={draft.amt} bad={err?.field === 'amt'} unit={tok.sym}
        onChange={(v) => set({ amt: sanitizeAmountInput(v) })} onMax={() => set({ amt: tok.amount })}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12, color: 'var(--mute)' }}>
        <span>≈ {money(amount.toNumber() * tok.price)}</span>
        <span>Available {bal(tok.amount)}</span>
      </div>
      <ErrorText style={{ marginTop: 8 }}>{err?.text}</ErrorText>
      {cfg?.vita && tok.sym === 'USDT' && (
        <div className="fine" style={{ marginTop: 10, lineHeight: 1.4 }}>
          USDT sale solo por TRC20. Vita liquida la tesorería en esa red, rotando billeteras externas con tope de USD 2.500 por mes.
        </div>
      )}
      <Button className="push" onClick={review} disabled={busy}>Review</Button>
    </Screen>
  );
}
