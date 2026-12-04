import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { errorText, type Admin } from './api';

// ---- session + toast context ----
export const AdminContext = createContext<{ admin: Admin; toast: (t: string) => void }>(null as never);
export const useAdmin = () => useContext(AdminContext);

// ---- formatting ----
export const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n >= 1000 ? 0 : 2 });
export const amount = (v: string | number) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 8 });
export const when = (ts: number | null) =>
  ts ? new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const short = (s: string | null | undefined, head = 8, tail = 6) => (!s ? '—' : s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s);
export const who = (u: { userHandle: string | null; telegramUsername: string | null }) => u.userHandle ?? (u.telegramUsername ? '@' + u.telegramUsername : 'user');

// ---- primitives ----
const TONE: Record<string, 'ok' | 'warn' | 'bad' | 'mute'> = {
  CONFIRMED: 'ok', DONE: 'ok', SETTLED: 'ok', CREDITED: 'ok', SWEPT: 'ok', ACTIVE: 'ok', APPROVED: 'ok', CLEARED: 'ok',
  REQUESTED: 'warn', PENDING: 'warn', OPEN: 'warn', GAS_FUNDED: 'warn', BROADCAST: 'warn', DETECTED: 'warn', FROZEN: 'bad',
  FAILED: 'bad', REJECTED: 'bad', REFUNDED: 'mute', RETURNED: 'bad', CLOSED: 'mute',
};
export const Badge = ({ children, tone }: { children: string; tone?: 'ok' | 'warn' | 'bad' | 'mute' }) => (
  <span className={`badge badge--${tone ?? TONE[children] ?? 'mute'}`}>{children}</span>
);

export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="card">
    <div className="stat-label">{label}</div>
    <div className="stat-value">{value}</div>
    {note != null && <div className="stat-note">{note}</div>}
  </div>
);

export function Table<T>({ rows, columns, empty, onRow, rowKey }: {
  rows: T[] | undefined;
  columns: { head: string; cell: (row: T) => ReactNode; num?: boolean }[];
  empty: string;
  onRow?: (row: T) => void;
  rowKey: (row: T) => string;
}) {
  if (!rows) return <div className="table-wrap"><div className="empty">Loading…</div></div>;
  if (!rows.length) return <div className="table-wrap"><div className="empty">{empty}</div></div>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((c) => <th key={c.head} className={c.num ? 'num' : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={onRow ? 'clickable' : undefined} onClick={onRow ? () => onRow(r) : undefined}>
              {columns.map((c) => <td key={c.head} className={c.num ? 'num' : undefined}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/**
 * Every console action goes through here: it runs the call, refreshes the data and reports the
 * outcome. Actions that need a written reason collect it in a modal first (it lands in the audit log).
 */
export function useAction() {
  const qc = useQueryClient();
  const { toast } = useAdmin();
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: async () => {
      await qc.invalidateQueries();
      toast('Done');
    },
    onError: (e) => toast(errorText(e)),
  });
}

export function ReasonModal({ title, hint, confirmLabel, danger, onSubmit, onClose }: {
  title: string; hint?: string; confirmLabel: string; danger?: boolean;
  onSubmit: (reason: string) => Promise<unknown>; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const { toast } = useAdmin();
  return (
    <Modal title={title} onClose={onClose}>
      {hint && <div className="muted" style={{ lineHeight: 1.5 }}>{hint}</div>}
      <label className="field">
        <span>Reason (recorded in the audit log)</span>
        <textarea className="input" value={reason} autoFocus onChange={(e) => { setReason(e.target.value); setErr(''); }} />
      </label>
      <div className="error" role={err ? 'alert' : undefined}>{err}</div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button
          className={danger ? 'btn btn--danger' : 'btn btn--primary'} disabled={busy || reason.trim().length < 5}
          onClick={async () => {
            setBusy(true);
            try {
              await onSubmit(reason.trim());
              await qc.invalidateQueries();
              toast('Done');
              onClose();
            } catch (e) {
              setErr(errorText(e));
              setBusy(false);
            }
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
