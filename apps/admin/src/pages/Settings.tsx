import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, can, errorText, get, type Role } from '../api';
import { Badge, Modal, Table, useAction, useAdmin, when } from '../ui';

interface SettingsData { withdrawals_paused: boolean; maintenance: boolean; auto_approve_usd: number; daily_limit_usd: Record<string, number> }
interface AdminRow { id: string; email: string; role: Role; disabled: boolean; totpConfirmed: boolean; lastLoginAt: number | null }

export function Settings() {
  const { admin, toast } = useAdmin();
  const qc = useQueryClient();
  const { data: s } = useQuery({ queryKey: ['settings'], queryFn: () => get<SettingsData>('/admin/settings') });
  const { data: admins } = useQuery({ queryKey: ['admins'], queryFn: () => get<AdminRow[]>('/admin/admins') });
  const act = useAction();
  const ops = can(admin, 'OWNER', 'OPS');
  const [auto, setAuto] = useState('');
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (!s) return;
    setAuto(String(s.auto_approve_usd));
    setLimits(Object.fromEntries(Object.entries(s.daily_limit_usd).map(([k, v]) => [k, String(v)])));
  }, [s]);

  const put = (key: string, value: unknown) => act.mutate(() => api('PUT', `/admin/settings/${key}`, { value }));
  if (!s) return <div className="muted">Loading…</div>;

  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><div className="sub">Switches and limits take effect within a few seconds. Every change is in the audit log.</div></div></div>

      <div className="grid grid--2">
        <div className="card">
          <b>Emergency switches</b>
          {([['withdrawals_paused', 'Pause withdrawals', 'New sends are refused. Transfers already in flight still complete.'],
            ['maintenance', 'Maintenance mode', 'Blocks new withdrawals with a maintenance message.']] as const).map(([key, label, hint]) => (
            <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', marginTop: 14 }}>
              <div><div style={{ fontWeight: 700 }}>{label} {s[key] && <Badge tone="bad">ON</Badge>}</div><div className="muted">{hint}</div></div>
              <button className={s[key] ? 'btn btn--primary' : 'btn btn--danger'} disabled={!ops || act.isPending} onClick={() => put(key, !s[key])}>{s[key] ? 'Turn off' : 'Turn on'}</button>
            </div>
          ))}
        </div>

        <div className="card">
          <b>Withdrawal limits (USD)</b>
          <div className="toolbar" style={{ marginTop: 12 }}>
            <label className="field"><span>Auto-approve up to</span><input className="input" type="number" min={0} value={auto} disabled={!ops} onChange={(e) => setAuto(e.target.value)} /></label>
            <button className="btn" style={{ alignSelf: 'flex-end' }} disabled={!ops || act.isPending || Number(auto) === s.auto_approve_usd} onClick={() => put('auto_approve_usd', Number(auto))}>Save</button>
          </div>
          <div className="muted">Anything larger waits under Transactions for an operator. 0 = every withdrawal needs approval.</div>
          <div className="toolbar" style={{ marginTop: 14 }}>
            {['0', '1', '2'].map((tier) => (
              <label className="field" key={tier}><span>Tier {tier} · per 24 h</span>
                <input className="input" style={{ width: 120 }} type="number" min={0} value={limits[tier] ?? ''} disabled={!ops} onChange={(e) => setLimits({ ...limits, [tier]: e.target.value })} />
              </label>
            ))}
            <button className="btn" style={{ alignSelf: 'flex-end' }} disabled={!ops || act.isPending}
              onClick={() => put('daily_limit_usd', Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, Number(v)])))}>Save</button>
          </div>
        </div>
      </div>

      <div className="page-head" style={{ margin: '26px 0 10px' }}>
        <h2 style={{ margin: 0 }}>Operators</h2>
        {can(admin, 'OWNER') && <button className="btn btn--primary" onClick={() => setCreating(true)}>Add operator…</button>}
      </div>
      <Table
        rows={admins} rowKey={(a) => a.id} empty="No operators."
        columns={[
          { head: 'Email', cell: (a) => <b>{a.email}</b> },
          { head: 'Role', cell: (a) => a.role },
          { head: '2FA', cell: (a) => <Badge tone={a.totpConfirmed ? 'ok' : 'warn'}>{a.totpConfirmed ? 'confirmed' : 'never signed in'}</Badge> },
          { head: 'Last sign-in', cell: (a) => when(a.lastLoginAt) },
          { head: 'Status', cell: (a) => <Badge tone={a.disabled ? 'bad' : 'ok'}>{a.disabled ? 'DISABLED' : 'ACTIVE'}</Badge> },
          {
            head: '', cell: (a) => can(admin, 'OWNER') && a.id !== admin.id && (
              <div className="row-actions"><button className="btn" disabled={act.isPending} onClick={() => act.mutate(() => api('POST', `/admin/admins/${a.id}/disabled`, { disabled: !a.disabled }))}>{a.disabled ? 'Enable' : 'Disable'}</button></div>
            ),
          },
        ]}
      />
      <div className="sub">Roles: OWNER everything · OPS custody, pricing, rails, settings, approvals · COMPLIANCE KYC, risk, approvals · SUPPORT freeze, sign-out, request resets · READONLY look only.</div>

      {creating && <CreateOperator onClose={() => { setCreating(false); void qc.invalidateQueries({ queryKey: ['admins'] }); }} toast={toast} />}
    </>
  );
}

function CreateOperator({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const [f, setF] = useState({ email: '', password: '', role: 'READONLY' as Role });
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ email: string; totpSecret: string; otpauthUrl: string } | null>(null);

  if (done) {
    return (
      <Modal title="Operator created" onClose={onClose}>
        <div style={{ lineHeight: 1.5 }}>Give <b>{done.email}</b> this authenticator key over a secure channel. It is shown <b>once</b> — they cannot sign in without it.</div>
        <div className="card mono" style={{ fontSize: 14 }}>{done.totpSecret}</div>
        <div className="mono muted">{done.otpauthUrl}</div>
        <div className="modal-actions">
          <button className="btn" onClick={() => void navigator.clipboard.writeText(done.totpSecret).then(() => toast('Key copied'))}>Copy key</button>
          <button className="btn btn--primary" onClick={onClose}>I’ve handed it over</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Add operator" onClose={onClose}>
      <label className="field"><span>Email</span><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label className="field"><span>Temporary password (12+ characters)</span><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
      <label className="field"><span>Role</span><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{['READONLY', 'SUPPORT', 'COMPLIANCE', 'OPS', 'OWNER'].map((r) => <option key={r}>{r}</option>)}</select></label>
      <div className="error" role={err ? 'alert' : undefined}>{err}</div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn--primary" onClick={async () => {
          try { setDone(await api('POST', '/admin/admins', f)); } catch (e) { setErr(errorText(e)); }
        }}>Create</button>
      </div>
    </Modal>
  );
}
