import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  D, RAILS, cbuBankHint, cuitValid, digits, fmt, fmtCuit, fmtIban, getFiat, ibanCountryHint, parseAmountInput, routingBankHint,
  sanitizeAmountInput, validateBankForm, type BankForm, type BankFormErrors, type FiatCode,
} from '@halley/shared';
import { AmountInput, Button, Choice, ErrorText, Header, Loading, Screen, Segmented } from '@halley/ui';
import { useActiveAccount, useMoney, usePortfolio, useServerConfig } from '../hooks/queries';
import { ASSET_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';

export function Cash() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { money, fiat, cur: displayCur } = useMoney();
  const draft = useDrafts((s) => s.cash);
  const patch = useDrafts((s) => s.patch);
  const [amtErr, setAmtErr] = useState('');
  const [errs, setErrs] = useState<BankFormErrors>({});

  const { data: cfg } = useServerConfig();

  if (!active || !p.ready || !cfg) return <Loading />;
  if (!cfg.features.cash) {
    return (
      <Screen>
        <Header onBack={() => navigate('/')} title="Cash" right={active.name} />
        <div className="note" style={{ marginTop: 18, padding: 14, fontSize: 13 }}>
          <b>Bank deposits and withdrawals are coming soon.</b> Halley is connecting its banking partner for ARS, USD and EUR.
          Until then you can hold cash balances you already have and convert them under Swap.
        </div>
        <Button className="push" variant="ghost" onClick={() => navigate('/swap')}>Go to Swap</Button>
      </Screen>
    );
  }

  const fiats = p.fiats.length ? p.fiats : p.allFiats;
  const row = fiats.find((f) => f.code === draft.cur) ?? fiats[0];
  const cur = row.code;
  const info = getFiat(cur);
  const rail = RAILS[cur];
  const isDeposit = draft.mode === 'deposit';
  const amount = parseAmountInput(draft.amt);
  const b = draft.bank;

  const setCash = (v: Partial<typeof draft>) => { patch('cash', v); setAmtErr(''); };
  const switchTo = (v: Partial<typeof draft>) => { setCash(v); setErrs({}); };
  const setBank = (k: keyof BankForm, value: string) => {
    patch('cash', { bank: { ...b, [k]: value } });
    setErrs((e) => ({ ...e, [k]: undefined }));
  };

  function getDepositDetails() {
    if (amount.lte(0)) return setAmtErr('Enter an amount');
    if (amount.lt(rail.minDeposit)) return setAmtErr(`Minimum deposit is ${info.sign}${fmt(rail.minDeposit, 0)}`);
    if (cfg?.vita && cur === 'ARS' && !cuitValid(b.cuit)) {
      setErrs({ cuit: 'Ingresá un CUIT/CUIL válido de 11 dígitos' });
      return;
    }
    patch('cash', { cur });
    navigate('/cash/deposit');
  }

  function reviewWithdraw() {
    const bankErrs = validateBankForm(cur, b);
    const aErr = amount.lte(0) ? 'Enter an amount' : amount.gt(D(row.amount)) ? `Not enough ${cur}` : '';
    setErrs(bankErrs);
    setAmtErr(aErr);
    if (aErr || Object.keys(bankErrs).length) return;
    patch('cash', { cur });
    navigate('/cash/confirm');
  }

  const field = (
    k: keyof BankForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, transform: (v: string) => string,
    hint?: React.ReactNode, first = false,
  ) => (
    <>
      {label && <label className="kicker" style={{ marginTop: first ? 0 : 14 }} htmlFor={'bk-' + k}>{label}</label>}
      <input
        id={'bk-' + k} className={'input' + (errs[k] ? ' is-bad' : '')} value={b[k]} aria-invalid={!!errs[k] || undefined}
        autoComplete="off" spellCheck={false} {...props} onChange={(e) => setBank(k, transform(e.target.value))}
      />
      {hint}
      <ErrorText small>{errs[k]}</ErrorText>
    </>
  );
  const hintRow = (text: React.ReactNode, right?: React.ReactNode) => (
    <div className="fine" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, lineHeight: 1.3 }}>
      <span>{text}</span>{right != null && <span>{right}</span>}
    </div>
  );

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Cash" right={active.name} />
      <Segmented
        label="Deposit or withdraw" size="13" style={{ marginTop: 16 }} value={draft.mode}
        onChange={(mode) => switchTo({ mode, amt: '' })}
        options={[{ id: 'deposit', label: 'Deposit' }, { id: 'withdraw', label: 'Withdraw' }]}
      />
      <div className="kicker" style={{ marginTop: 18 }}>Currency</div>
      <div role="radiogroup" aria-label="Currency" style={{ display: 'grid', gridTemplateColumns: `repeat(${fiats.length},1fr)`, gap: 6, marginTop: 6 }}>
        {fiats.map((f) => (
          <button
            key={f.code} type="button" role="radio" aria-checked={f.code === cur} onClick={() => switchTo({ cur: f.code as FiatCode })}
            style={{
              height: 56, border: `1px solid ${f.code === cur ? 'var(--acc)' : 'var(--line)'}`, borderRadius: 10, background: 'var(--panel)',
              color: 'var(--fg)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
              justifyContent: 'center', gap: 3, padding: '0 10px', textAlign: 'left', minWidth: 0,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 13 }}>
              <img src={ASSET_ICON[f.code]} alt="" className="round" width={16} height={16} />{f.code}
            </span>
            <span style={{ fontSize: 11, color: 'var(--mute)', whiteSpace: 'nowrap' }}>{fiat(f.code, f.amount)}</span>
          </button>
        ))}
      </div>
      <div className="kicker" style={{ marginTop: 14 }}>Amount</div>
      <AmountInput
        label="Amount" height={60} prefix={info.sign} value={draft.amt} bad={!!amtErr}
        onChange={(v) => setCash({ amt: sanitizeAmountInput(v) })}
        onMax={isDeposit ? undefined : () => setCash({ amt: row.amount })}
      />
      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--mute)' }}>
        {amount.gt(0) && cur !== displayCur
          ? '≈ ' + money(amount.toNumber() * row.rate)
          : isDeposit ? `Minimum ${info.sign}${fmt(rail.minDeposit, 0)}` : `Available ${fiat(cur, row.amount)}`}
      </div>
      <ErrorText small>{amtErr}</ErrorText>

      {isDeposit ? (
        <>
          <div className="kicker" style={{ marginTop: 14 }}>How</div>
          <div role="radiogroup" aria-label="Deposit method" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
            <Choice checked name={rail.name} sub={rail.depositTiming} />
            <Choice checked={false} name="Debit card" sub="Visa / Mastercard · Apple Pay" onSelect={() => navigate('/cards')} />
          </div>
          {cfg.vita && cur === 'ARS' && field('cuit', 'Tu CUIT / CUIL', { placeholder: '11 dígitos', inputMode: 'numeric', maxLength: 13 }, fmtCuit)}
          <div className="fine" style={{ marginTop: 10 }}>
            {cfg.vita && cur === 'ARS'
              ? 'La transferencia tiene que salir de una cuenta a tu nombre. Vita asigna el CVU de la billetera con menor volumen del mes.'
              : 'Transfers must come from a bank account in your own name.'}
          </div>
          {cfg.vita && cfg.mode !== 'mock' && cur !== 'ARS' && (
            <div className="note" style={{ marginTop: 10, padding: 12, fontSize: 13 }}>En esta red solo están activos los depósitos en pesos por Vita.</div>
          )}
          <Button className="push" style={{ marginTop: 12 }} disabled={!!cfg.vita && cfg.mode !== 'mock' && cur !== 'ARS'} onClick={getDepositDetails}>
            {cfg.vita && cur === 'ARS' ? 'Ver CVU' : 'Get deposit details'}
          </Button>
        </>
      ) : cfg.vita && cur === 'ARS' ? (
        <>
          <div className="note" style={{ marginTop: 18, padding: 14, fontSize: 13, lineHeight: 1.45 }}>
            <b>Los pesos no se retiran por CBU.</b> Convertí el saldo a USDT y envialo por TRC20.
            Vita liquida cada billetera al llegar a 50.000 ARS y rota el USDT entre billeteras externas, con un tope de USD 2.500 por mes.
          </div>
          <Button className="push" onClick={() => { patch('swap', { from: 'ARS', to: 'USDT', amt: draft.amt }); navigate('/swap'); }}>Convertir a USDT</Button>
        </>
      ) : (
        <>
          <div className="kicker" style={{ marginTop: 14 }}>Send to</div>
          {cur === 'ARS' && (
            <>
              <Segmented
                label="Destination type" size="sm" value={b.arsType} onChange={(v) => setBank('arsType', v)}
                options={[{ id: 'cbu', label: 'CBU / CVU' }, { id: 'alias', label: 'Alias' }]}
              />
              {b.arsType === 'cbu'
                ? field('cbu', '', { placeholder: '22 digits', inputMode: 'numeric', maxLength: 22, 'aria-label': 'CBU or CVU' },
                    (v) => digits(v).slice(0, 22), hintRow(cbuBankHint(b.cbu), `${digits(b.cbu).length}/22`), true)
                : field('alias', '', { placeholder: 'e.g. juan.perez.mp', maxLength: 20, 'aria-label': 'Alias', autoCapitalize: 'none' },
                    (v) => v.replace(/[^a-zA-Z0-9.\-]/g, '').slice(0, 20), hintRow('6–20 characters: letters, numbers, dots or hyphens'), true)}
              {field('cuit', 'Account holder CUIT / CUIL', { placeholder: '11 digits', inputMode: 'numeric', maxLength: 13 }, fmtCuit)}
              {field('holder', 'Account holder name', { placeholder: 'As it appears at the bank', autoComplete: 'name' }, (v) => v.slice(0, 60))}
              <div className="fine" style={{ marginTop: 6 }}>
                Argentine banks require the destination account to belong to you. The CUIT/CUIL must match the account holder.
              </div>
            </>
          )}
          {cur === 'USD' && (
            <>
              <Segmented
                label="Transfer type" size="sm" value={b.usType} onChange={(v) => setBank('usType', v)}
                options={[{ id: 'ach', label: 'ACH · 1–3 days' }, { id: 'wire', label: 'Wire · same day' }]}
              />
              {field('routing', 'Routing number (ABA)', { placeholder: '9 digits', inputMode: 'numeric', maxLength: 9 },
                (v) => digits(v).slice(0, 9), hintRow(routingBankHint(b.routing)))}
              {field('account', 'Account number', { placeholder: '4–17 digits', inputMode: 'numeric', maxLength: 17 }, (v) => digits(v).slice(0, 17))}
              {b.usType === 'ach' ? (
                <>
                  <div className="kicker" style={{ marginTop: 14 }}>Account type</div>
                  <Segmented
                    label="Account type" size="sm" value={b.acctType} onChange={(v) => setBank('acctType', v)}
                    options={[{ id: 'checking', label: 'Checking' }, { id: 'savings', label: 'Savings' }]}
                  />
                </>
              ) : (
                field('bankName', 'Bank name', { placeholder: 'e.g. Chase' }, (v) => v.slice(0, 60))
              )}
              {field('holder', 'Account holder name', { placeholder: 'Full legal name', autoComplete: 'name' }, (v) => v.slice(0, 60))}
              <div className="fine" style={{ marginTop: 6 }}>
                {b.usType === 'ach'
                  ? 'ACH withdrawals go to US bank accounts only. Same-day ACH where your bank supports it.'
                  : 'Domestic wires only for now. Your bank may charge an incoming wire fee.'}
              </div>
            </>
          )}
          {cur === 'EUR' && (
            <>
              <div role="radiogroup" aria-label="Transfer type" style={{ marginTop: 6 }}>
                <Choice checked name="SEPA transfer" sub="Instant where supported, otherwise next business day" />
              </div>
              {field('iban', 'IBAN', { placeholder: 'DE89 3704 0044 0532 0130 00', maxLength: 42, autoCapitalize: 'characters' },
                (v) => fmtIban(v).slice(0, 42), hintRow(ibanCountryHint(b.iban)))}
              {field('bic', 'BIC / SWIFT (optional)', { placeholder: '8 or 11 characters', maxLength: 11, autoCapitalize: 'characters' },
                (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
              {field('holder', 'Account holder name', { placeholder: 'Full legal name', autoComplete: 'name' }, (v) => v.slice(0, 60))}
            </>
          )}
          <label className="check" style={{ alignItems: 'center', marginTop: 10, fontSize: 12 }}>
            <input type="checkbox" checked={draft.saveBene} onChange={() => patch('cash', { saveBene: !draft.saveBene })} />
            Save this account for next time
          </label>
          <Button style={{ marginTop: 14 }} onClick={reviewWithdraw}>Review withdrawal</Button>
        </>
      )}
    </Screen>
  );
}
