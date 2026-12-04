import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, can, errorText, get } from '../api';
import { Badge, Modal, ReasonModal, Table, amount, short, useAction, useAdmin, usd, when, who } from '../ui';

interface UserRow {
  id: string; userHandle: string | null; telegramUsername: string | null; authMethod: string; twofaMethod: string | null;
  kycTier: number; status: string; accounts: number; createdAt: number;
}

export function Users() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const { data } = useQuery({ queryKey: ['users', q], queryFn: () => get<UserRow[]>(`/admin/users?q=${encodeURIComponent(q)}`) });
  return (
    <>
      <div className="page-head"><div><h1>Users</h1><div className="sub">Search by username, Telegram handle or user id.</div></div></div>
      <div className="toolbar"><input className="input" style={{ width: 320 }} placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" /></div>
      <Table
        rows={data} rowKey={(u) => u.id} empty="No users match." onRow={(u) => navigate(`/users/${u.id}`)}
        columns={[
          { head: 'User', cell: (u) => <b>{who(u)}</b> },
          { head: 'Sign-in', cell: (u) => u.authMethod.toLowerCase() },
          { head: '2FA', cell: (u) => (u.twofaMethod ? <Badge tone="ok">{u.twofaMethod}</Badge> : <Badge tone="mute">off</Badge>) },
          { head: 'KYC tier', num: true, cell: (u) => u.kycTier },
          { head: 'Accounts', num: true, cell: (u) => u.accounts },
          { head: 'Status', cell: (u) => <Badge>{u.status}</Badge> },
          { head: 'Joined', cell: (u) => when(u.createdAt) },
        ]}
      />
    </>
  );
}

interface Detail {
  profile: UserRow & { displayCurrency: string };
  accounts: { id: string; name: string; kind: string; balances: { asset: string; amount: string; valueUsd: string }[]; depositAddresses: { chain: string; address: string }[] }[];
  sessions: { id: string; deviceLabel: string | null; ip: string | null; createdAt: number }[];
  activity: { id: string; title: string; sub: string; amount: string; asset: string; direction: number; status: string; ts: number }[];
  flags: { id: string; rule: string; status: string; score: number; createdAt: string }[];
}

export function UserDetail() {
  const { id = '' } = useParams();
  const { admin } = useAdmin();
  const { data } = useQuery({ queryKey: ['user', id], queryFn: () => get<Detail>(`/admin/users/${id}`) });
  const act = useAction();
  const [modal, setModal] = useState<'freeze' | 'unfreeze' | 'reset2fa' | 'adjust' | null>(null);
  if (!data) return <div className="muted">Loading…</div>;
  const p = data.profile;
  const support = can(admin, 'OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE');

  return (
    <>
      <div className="page-head">
        <div>
          <div className="sub" style={{ marginTop: 0 }}><Link to="/users">← Users</Link></div>
          <h1>{who(p)} <Badge>{p.status}</Badge></h1>
          <div className="sub mono">{p.id}</div>
        </div>
        {support && (
          <div className="row-actions">
            <button className="btn" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/users/${id}/force-logout`))}>Sign out everywhere</button>
            {p.twofaMethod && <button className="btn" onClick={() => setModal('reset2fa')}>Reset 2FA…</button>}
            {p.status === 'ACTIVE'
              ? <button className="btn btn--danger" onClick={() => setModal('freeze')}>Freeze…</button>
              : <button className="btn" onClick={() => setModal('unfreeze')}>Unfreeze…</button>}
          </div>
        )}
      </div>

      <div className="grid grid--2">
        <div className="card">
          <dl className="kv">
            <dt>Sign-in</dt><dd>{p.authMethod.toLowerCase()}{p.telegramUsername ? ` · @${p.telegramUsername}` : ''}</dd>
            <dt>Two-factor</dt><dd>{p.twofaMethod ?? 'off'}</dd>
            <dt>Joined</dt><dd>{when(p.createdAt)}</dd>
            <dt>Display currency</dt><dd>{p.displayCurrency}</dd>
            <dt>KYC tier</dt>
            <dd>
              {can(admin, 'OWNER', 'COMPLIANCE') ? (
                <select className="input" value={p.kycTier} aria-label="KYC tier" disabled={act.isPending}
                  onChange={(e) => act.mutate(() => api('POST', `/admin/users/${id}/kyc-tier`, { tier: Number(e.target.value) }))}>
                  {[0, 1, 2].map((t) => <option key={t} value={t}>Tier {t}</option>)}
                </select>
              ) : `Tier ${p.kycTier}`}
            </dd>
          </dl>
        </div>
        <div className="card">
          <div className="stat-label">Active sessions</div>
          {data.sessions.length === 0 && <div className="muted" style={{ marginTop: 8 }}>None.</div>}
          {data.sessions.map((s) => (
            <div key={s.id} style={{ marginTop: 8 }}>{when(s.createdAt)} · <span className="muted">{s.ip ?? 'unknown ip'} · {short(s.deviceLabel, 40, 0)}</span></div>
          ))}
        </div>
      </div>

      <h2>Accounts</h2>
      <div className="grid grid--2">
        {data.accounts.map((a) => (
          <div className="card" key={a.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{a.name}</b><span className="muted">{a.kind}</span></div>
            <div className="mono muted" style={{ marginTop: 2 }}>{a.id}</div>
            {a.balances.length === 0 && <div className="muted" style={{ marginTop: 10 }}>Empty.</div>}
            {a.balances.map((b) => (
              <div key={b.asset} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span>{b.asset}</span><span><b>{amount(b.amount)}</b> <span className="muted">· {usd(Number(b.valueUsd))}</span></span>
              </div>
            ))}
            {a.depositAddresses.map((d) => <div key={d.chain} className="mono muted" style={{ marginTop: 6 }}>{d.chain}: {d.address}</div>)}
          </div>
        ))}
      </div>
      {can(admin, 'OWNER', 'OPS') && <button className="btn" style={{ marginTop: 12 }} onClick={() => setModal('adjust')}>Request a ledger adjustment…</button>}

      <h2>Recent activity</h2>
      <Table
        rows={data.activity} rowKey={(a) => a.id} empty="Nothing yet."
        columns={[
          { head: 'When', cell: (a) => when(a.ts) },
          { head: 'What', cell: (a) => <><b>{a.title}</b> <span className="muted">· {a.sub}</span></> },
          { head: 'Amount', num: true, cell: (a) => `${a.direction > 0 ? '+' : '−'}${amount(a.amount)} ${a.asset}` },
          { head: 'Status', cell: (a) => <Badge>{a.status}</Badge> },
        ]}
      />

      {data.flags.length > 0 && (
        <>
          <h2>Risk flags</h2>
          <Table rows={data.flags} rowKey={(f) => f.id} empty="" columns={[
            { head: 'Rule', cell: (f) => f.rule }, { head: 'Score', num: true, cell: (f) => f.score }, { head: 'Status', cell: (f) => <Badge>{f.status}</Badge> },
          ]} />
        </>
      )}

      {modal === 'freeze' && <ReasonModal title="Freeze this user" danger confirmLabel="Freeze" hint="They are signed out everywhere and can’t log in, send or swap until unfrozen." onClose={() => setModal(null)} onSubmit={(reason) => api('POST', `/admin/users/${id}/status`, { status: 'FROZEN', reason })} />}
      {modal === 'unfreeze' && <ReasonModal title="Unfreeze this user" confirmLabel="Unfreeze" onClose={() => setModal(null)} onSubmit={(reason) => api('POST', `/admin/users/${id}/status`, { status: 'ACTIVE', reason })} />}
      {modal === 'reset2fa' && <ReasonModal title="Request a 2FA reset" confirmLabel="Send for approval" hint="A second operator has to approve this. The user is then signed out and can log in with their password or Telegram alone." onClose={() => setModal(null)} onSubmit={(reason) => api('POST', `/admin/users/${id}/reset-2fa`, { reason })} />}
      {modal === 'adjust' && <AdjustModal accounts={data.accounts} onClose={() => setModal(null)} />}
    </>
  );
}

function AdjustModal({ accounts, onClose }: { accounts: Detail['accounts']; onClose: () => void }) {
  const { toast } = useAdmin();
  const [f, setF] = useState({ accountId: accounts[0]?.id ?? '', asset: 'USD', amount: '', note: '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setF({ ...f, [k]: e.target.value }); setErr(''); };
  return (
    <Modal title="Request a ledger adjustment" onClose={onClose}>
      <div className="muted" style={{ lineHeight: 1.5 }}>Credits or debits the user against the SUSPENSE account. A second operator has to approve it before anything moves.</div>
      <label className="field"><span>Account</span><select className="input" value={f.accountId} onChange={set('accountId')}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <div className="grid grid--2">
        <label className="field"><span>Asset</span><select className="input" value={f.asset} onChange={set('asset')}>{['USD', 'EUR', 'ARS', 'USDT', 'TRX', 'SOL', 'BNB'].map((a) => <option key={a}>{a}</option>)}</select></label>
        <label className="field"><span>Amount (+ credit, − debit)</span><input className="input" placeholder="+25.00" value={f.amount} onChange={set('amount')} /></label>
      </div>
      <label className="field"><span>Note shown to the user</span><input className="input" value={f.note} onChange={set('note')} /></label>
      <label className="field"><span>Reason (audit log)</span><textarea className="input" value={f.reason} onChange={set('reason')} /></label>
      <div className="error" role={err ? 'alert' : undefined}>{err}</div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn--primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            await api('POST', '/admin/ledger/adjustments', f);
            toast('Sent for approval');
            onClose();
          } catch (e) { setErr(errorText(e)); setBusy(false); }
        }}>Send for approval</button>
      </div>
    </Modal>
  );
}
