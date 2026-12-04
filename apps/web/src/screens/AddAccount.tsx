import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CHAINS, fmtBal, type ImportPreview } from '@halley/shared';
import { Button, Choice, Header, Screen } from '@halley/ui';
import { api, errorMessage, isMock } from '../api';
import { useAccounts, useServerConfig } from '../hooks/queries';
import { flash, useUi } from '../state/ui';

type Mode = 'create' | 'phrase' | 'key';
const MODES: { id: Mode; name: string; sub: string }[] = [
  { id: 'create', name: 'New sub-account', sub: 'An empty account under your login, for budgeting or separating funds.' },
  { id: 'phrase', name: 'Import a wallet (recovery phrase)', sub: 'Sweeps all coins from that wallet into Halley custody.' },
  { id: 'key', name: 'Import a private key', sub: 'Sweeps one address into Halley custody.' },
];

export function AddAccount() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: accounts = [] } = useAccounts();
  const { data: cfg } = useServerConfig();
  // Importing sweeps a real wallet into custody; it is only offered where that worker exists.
  const modes = cfg?.features.imports === false ? MODES.filter((m) => m.id === 'create') : MODES;
  const setActive = useUi((s) => s.setActiveAccount);
  const setTab = useUi((s) => s.setHomeTab);
  const [mode, setMode] = useState<Mode>('create');
  const [name, setName] = useState('');
  // The secret lives only in this component's state and is cleared as soon as it has been scanned.
  const [secret, setSecret] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const words = secret.trim().split(/\s+/).filter(Boolean);
  const isKey = /^(0x)?[0-9a-fA-F]{64}$/.test(secret.trim());
  const ok = mode === 'create' || !!preview || (mode === 'phrase' ? words.length === 12 || words.length === 24 : isKey);

  const hint = err
    ? err
    : mode === 'phrase' && secret
      ? `${words.length} of ${words.length > 12 ? 24 : 12} words${ok ? ' ✓ — ready to scan' : ''}`
      : mode === 'key' && secret ? (isKey ? 'Valid key ✓' : 'Key should be 64 hex characters') : '';

  function pickMode(m: Mode) {
    setMode(m);
    setSecret('');
    setPreview(null);
    setErr('');
  }

  async function finish(accountId: string, toast: string, tab: 'tokens' | 'activity') {
    await qc.invalidateQueries({ queryKey: ['accounts'] });
    setActive(accountId);
    setTab(tab);
    navigate('/', { replace: true });
    flash(toast);
  }

  async function submit() {
    if (busy || !ok) return;
    setBusy(true);
    setErr('');
    try {
      if (mode === 'create') {
        const a = await api.accounts.create({ name });
        return await finish(a.id, 'Created ' + a.name, 'tokens');
      }
      if (!preview) {
        const p = await api.imports.preview({ kind: mode === 'phrase' ? 'MNEMONIC' : 'PRIVATE_KEY', secret, name });
        setSecret('');
        setPreview(p);
        return;
      }
      const { accountId } = await api.imports.confirm(preview.importId);
      await finish(accountId, 'Swept into ' + (name.trim() || 'Imported wallet'), 'activity');
    } catch (e) {
      setErr(errorMessage(e));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Add account" />
      <div role="radiogroup" aria-label="Account type" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 18 }}>
        {modes.map((m) => (
          <Choice key={m.id} name={m.name} sub={m.sub} checked={m.id === mode} onSelect={() => pickMode(m.id)} />
        ))}
      </div>
      <label className="kicker" style={{ marginTop: 16 }} htmlFor="acct-name">Account name</label>
      <input
        id="acct-name" className="input" style={{ height: 44 }} value={name} maxLength={40}
        placeholder={mode === 'create' ? `Account ${accounts.length + 1}` : 'Imported wallet'}
        onChange={(e) => setName(e.target.value)}
      />

      {preview ? (
        <div className="note" style={{ marginTop: 14 }}>
          <b>{preview.found.length ? 'Found in that wallet' : 'No balances found'}</b>
          {preview.found.map((f) => (
            <div key={f.asset + f.chain} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
              <span>{f.asset} · {CHAINS[f.chain].name}</span>
              <span style={{ color: 'var(--fg)', fontWeight: 700 }}>{fmtBal(f.amount)}</span>
            </div>
          ))}
          <div style={{ marginTop: 6 }}>
            {preview.found.length
              ? 'Confirm to move everything into this account’s custody balance. The old wallet is emptied.'
              : 'Nothing on Tron, Solana or BNB Chain. You can still add it as an empty account.'}
          </div>
        </div>
      ) : (
        <>
          {mode === 'phrase' && (
            <>
              <label className="kicker" style={{ marginTop: 14 }} htmlFor="acct-secret">Recovery phrase of the wallet to import</label>
              <textarea
                id="acct-secret" className="textarea" value={secret} placeholder="12 or 24 words" autoComplete="off"
                autoCapitalize="none" spellCheck={false} onChange={(e) => { setSecret(e.target.value); setErr(''); }}
              />
              <div className="fine" style={{ marginTop: 6, lineHeight: 1.4 }}>
                Halley moves every balance found on Tron, Solana and BNB Chain into this account's custody balance. The old
                wallet is emptied.
              </div>
            </>
          )}
          {mode === 'key' && (
            <>
              <label className="kicker" style={{ marginTop: 14 }} htmlFor="acct-secret">Private key</label>
              <input
                id="acct-secret" className="input" style={{ height: 44, fontSize: 13, fontWeight: 400 }} value={secret}
                placeholder="64-character hex key" autoComplete="off" spellCheck={false} type="password"
                onChange={(e) => { setSecret(e.target.value); setErr(''); }}
              />
              <div className="fine" style={{ marginTop: 6, lineHeight: 1.4 }}>Moves the balance of that one address into custody.</div>
            </>
          )}
          {isMock && mode !== 'create' && (
            <div className="note note--warn" style={{ marginTop: 8, fontSize: 11 }}>
              <b>Demo mode.</b> Don't enter a real phrase or key — balances found here are simulated.
            </div>
          )}
        </>
      )}
      <div
        role={err ? 'alert' : undefined}
        style={{ minHeight: 16, fontSize: 12, fontWeight: 600, marginTop: 8, color: err ? 'var(--down)' : ok ? 'var(--up)' : 'var(--mute)' }}
      >
        {preview ? '' : hint}
      </div>
      <Button className="push" disabled={!ok || busy} onClick={submit}>
        {mode === 'create' ? 'Create account' : preview ? 'Sweep into Halley' : 'Scan wallet'}
      </Button>
    </Screen>
  );
}
