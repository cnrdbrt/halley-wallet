import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ACCENTS, FIAT_CODES, initials, type FiatCode, type ThemeId } from '@halley/shared';
import { Button, Card, Header, Loading, PillSegmented, Screen, Switch } from '@halley/ui';
import { api, errorMessage } from '../api';
import { endSession } from '../app/session';
import { useActiveAccount, useMe, usePatchMe, useSecurity } from '../hooks/queries';
import { flash, useUi } from '../state/ui';
import { ensureNotifyPermission, notifyEnabled, setNotifyEnabled } from '../lib/notify';

export function Settings() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: security } = useSecurity();
  const { accounts, active } = useActiveAccount();
  const patchMe = usePatchMe();
  const setAccountsOpen = useUi((s) => s.setAccountsOpen);
  const [name, setName] = useState('');
  const [pushOn, setPushOn] = useState(() => notifyEnabled());

  useEffect(() => setName(active?.name ?? ''), [active?.id, active?.name]);

  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.accounts.rename(v.id, v.name),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['accounts'] }); flash('Renamed'); },
    onError: (e) => { flash(errorMessage(e)); setName(active?.name ?? ''); },
  });

  if (!me || !active) return <Loading />;

  function saveName() {
    const n = name.trim();
    if (n && n !== active!.name) rename.mutate({ id: active!.id, name: n });
    else setName(active!.name);
  }

  const hiddenCount = me.hiddenAssets.length;
  const twofaOn = !!security?.twofaMethod;
  const signIn =
    me.authMethod === 'TELEGRAM' ? 'Telegram' : me.authMethod === 'PASSKEY' ? 'Passkey' : 'Password';
  const who = me.authMethod === 'TELEGRAM' ? me.telegramUsername && '@' + me.telegramUsername : me.userHandle;
  const passkeyCount = security?.passkeys?.length ?? 0;

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Settings" />

      <div className="kicker" style={{ marginTop: 18 }}>Account</div>
      <Card style={{ marginTop: 6 }}>
        <div className="row" style={{ padding: '10px 14px', gap: 10, justifyContent: 'flex-start' }}>
          <span className="avatar" style={{ width: 32, height: 32, borderRadius: 9 }}>{initials(name || active.name)}</span>
          <input
            value={name} maxLength={40} aria-label="Account name" onChange={(e) => setName(e.target.value)} onBlur={saveName}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            style={{
              flex: 1, minWidth: 0, height: 32, background: 'none', border: 0, borderBottom: '1px dashed var(--line)', color: 'var(--fg)',
              font: '700 14px var(--font)', padding: 0,
            }}
          />
          <span style={{ fontSize: 11, color: 'var(--mute)' }}>tap to rename</span>
        </div>
        <div className="nav-row nav-row--static" style={{ height: 48 }}>
          <span>Sign-in method</span>
          <span style={{ color: 'var(--mute)', fontSize: 13 }}>{signIn}{who ? ` · ${who}` : ''}</span>
        </div>
        <button type="button" className="nav-row" style={{ height: 48 }} onClick={() => { setAccountsOpen(true); navigate('/'); }}>
          <span>Switch, add or import</span>
          <span style={{ color: 'var(--mute)' }}>{accounts.length} accounts ›</span>
        </button>
      </Card>

      <div className="kicker" style={{ marginTop: 18 }}>Appearance</div>
      <Card style={{ marginTop: 6 }}>
        <div className="nav-row nav-row--static">
          <span>Theme</span>
          <PillSegmented<ThemeId>
            label="Theme" value={me.theme} onChange={(theme) => patchMe.mutate({ theme })}
            options={[{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }]}
          />
        </div>
        <div className="nav-row nav-row--static">
          <span>Accent color</span>
          <div role="radiogroup" aria-label="Accent color" style={{ display: 'flex', gap: 8 }}>
            {ACCENTS.map((c) => (
              <button
                key={c.id} type="button" role="radio" aria-checked={c.id === me.accent} aria-label={c.id} title={c.id}
                onClick={() => patchMe.mutate({ accent: c.id })}
                style={{
                  width: 24, height: 24, borderRadius: '50%', background: c.color, cursor: 'pointer', padding: 0,
                  border: `2px solid ${c.id === me.accent ? 'var(--fg)' : 'transparent'}`, boxShadow: '0 0 0 2px var(--panel) inset',
                }}
              />
            ))}
          </div>
        </div>
        <div className="nav-row nav-row--static">
          <span>Display currency</span>
          <PillSegmented<FiatCode>
            label="Display currency" pad={10} value={me.displayCurrency} onChange={(displayCurrency) => patchMe.mutate({ displayCurrency })}
            options={FIAT_CODES.map((code) => ({ id: code, label: code }))}
          />
        </div>
        <button type="button" className="nav-row" onClick={() => navigate('/manage')}>
          <span>Assets shown & order</span>
          <span className="nav-row-hint">{hiddenCount ? `${hiddenCount} hidden` : 'All shown'} ›</span>
        </button>
        <div className="nav-row nav-row--static">
          <span>Hide balances</span>
          <Switch label="Hide balances" checked={me.hideBalances} onChange={(hideBalances) => patchMe.mutate({ hideBalances })} />
        </div>
      </Card>

      <div className="kicker" style={{ marginTop: 18 }}>Card</div>
      <Card style={{ marginTop: 6 }}>
        <button type="button" className="nav-row" onClick={() => navigate('/cards')}>
          <span>Visa / Mastercard</span>
          <span className="nav-row-hint">Issue, load, Apple Pay ›</span>
        </button>
      </Card>

      <div className="kicker" style={{ marginTop: 18 }}>Notifications</div>
      <Card style={{ marginTop: 6 }}>
        <div className="nav-row nav-row--static">
          <span>Incoming transactions</span>
          <Switch
            label="Incoming transactions"
            checked={pushOn}
            onChange={(on) => {
              void (async () => {
                if (on) {
                  const ok = await ensureNotifyPermission();
                  if (!ok) {
                    flash('Allow notifications in the browser settings');
                    return;
                  }
                }
                setNotifyEnabled(on);
                setPushOn(on);
                flash(on ? 'You’ll get a ping on new activity' : 'Notifications off');
              })();
            }}
          />
        </div>
        <div className="small" style={{ padding: '0 14px 12px', color: 'var(--mute)' }}>
          Also DMs you on Telegram if the account was created with @halleywalletbot.
        </div>
      </Card>

      <div className="kicker" style={{ marginTop: 18 }}>Security</div>
      <Card style={{ marginTop: 6 }}>
        <button type="button" className="nav-row" onClick={() => navigate('/settings/2fa')}>
          <span>Two-factor login (TOTP / Telegram)</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: twofaOn ? 'var(--up)' : 'var(--mute)', fontWeight: 700, fontSize: 12 }}>
            <span className="dot" />{twofaOn ? 'On' : 'Off'} <span style={{ color: 'var(--mute)' }}>›</span>
          </span>
        </button>
        <button type="button" className="nav-row" onClick={() => navigate('/settings/recovery')}>
          <span>Recovery code</span><span className="nav-row-hint">Regenerate ›</span>
        </button>
        {me.authMethod === 'PASSWORD' && (
          <button type="button" className="nav-row" onClick={() => navigate('/settings/password')}>
            <span>Change password</span><span style={{ color: 'var(--mute)' }}>›</span>
          </button>
        )}
        {me.authMethod === 'TELEGRAM' && (
          <div className="nav-row nav-row--static">
            <span>Linked Telegram</span>
            <span style={{ color: 'var(--mute)', fontSize: 13 }}>@{me.telegramUsername}</span>
          </div>
        )}
        {passkeyCount > 0 && (
          <div className="nav-row nav-row--static">
            <span>Passkeys</span>
            <span style={{ color: 'var(--mute)', fontSize: 13 }}>
              {passkeyCount} device{passkeyCount === 1 ? '' : 's'}
            </span>
          </div>
        )}
        <div className="nav-row nav-row--static">
          <span>Auto-lock</span><span style={{ color: 'var(--mute)' }}>5 min</span>
        </div>
      </Card>
      <div className="fine" style={{ marginTop: 14 }}>
        Assets are held in Halley's custody. There is no seed phrase — your sign-in method, recovery code and two-factor
        protect your account.
      </div>
      <Button
        variant="ghost" size="md" style={{ marginTop: 14 }}
        onClick={async () => { await endSession(); navigate('/login', { replace: true }); }}
      >
        Log out
      </Button>
      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mute)', marginTop: 10, paddingBottom: 4 }}>Halley v0.8</div>
    </Screen>
  );
}
