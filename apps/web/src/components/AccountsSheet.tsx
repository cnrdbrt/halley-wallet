import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { initials, type AccountKind } from '@halley/shared';
import { Sheet } from '@halley/ui';
import { api, errorMessage } from '../api';
import { useActiveAccount, useMoney } from '../hooks/queries';
import { flash, useUi } from '../state/ui';

const KIND_LABEL: Record<AccountKind, string> = { MAIN: 'Main account', SUB: 'Sub-account', IMPORTED: 'Imported · in custody' };

export function AccountsSheet() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { accounts, active } = useActiveAccount();
  const { money } = useMoney();
  const setOpen = useUi((s) => s.setAccountsOpen);
  const setActive = useUi((s) => s.setActiveAccount);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const cancelled = useRef(false);

  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.accounts.rename(v.id, v.name),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
    onError: (e) => flash(errorMessage(e)),
  });

  const close = () => setOpen(false);
  const pick = (id: string) => { setActive(id); close(); };
  function save() {
    if (!renamingId) return;
    if (cancelled.current) {
      cancelled.current = false;
      return setRenamingId(null);
    }
    const name = text.trim();
    const current = accounts.find((a) => a.id === renamingId);
    if (name && name !== current?.name) rename.mutate({ id: renamingId, name });
    setRenamingId(null);
  }

  return (
    <Sheet
      title="Accounts" onClose={close}
      footer={
        <div style={{ padding: '10px 16px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button type="button" className="btn btn--dashed" onClick={() => { close(); navigate('/accounts/new'); }}>
            + New account or import funds
          </button>
        </div>
      }
    >
      {accounts.map((a) => {
        const isActive = a.id === active?.id;
        return (
          <div
            key={a.id}
            style={{
              display: 'grid', gridTemplateColumns: '36px 1fr auto', gap: 10, alignItems: 'center', padding: '10px 8px',
              borderRadius: 10, background: isActive ? 'var(--panel)' : 'transparent',
            }}
          >
            <button
              type="button" className="avatar" aria-label={`Switch to ${a.name}`} onClick={() => pick(a.id)}
              style={{ width: 36, height: 36, border: 0, borderRadius: 10, fontSize: 13, cursor: 'pointer' }}
            >
              {initials(a.name)}
            </button>
            {renamingId === a.id ? (
              <input
                value={text} autoFocus maxLength={40} aria-label="Account name"
                onChange={(e) => setText(e.target.value)} onBlur={save}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    cancelled.current = true;
                    e.currentTarget.blur();
                  }
                }}
                style={{
                  height: 32, background: 'var(--panel)', border: '1px solid var(--acc)', borderRadius: 8, color: 'var(--fg)',
                  padding: '0 10px', font: '700 13px var(--font)', minWidth: 0,
                }}
              />
            ) : (
              <button
                type="button" onClick={() => pick(a.id)} aria-current={isActive || undefined}
                style={{ minWidth: 0, border: 0, background: 'none', color: 'var(--fg)', cursor: 'pointer', textAlign: 'left', padding: 0, font: 'inherit' }}
              >
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {a.name}
                  {isActive && <span className="dot" style={{ color: 'var(--up)' }} />}
                </div>
                <div className="list-row-sub">{KIND_LABEL[a.kind]} · {money(Number(a.totalUsd))}</div>
              </button>
            )}
            <button
              type="button" title="Rename" aria-label={`Rename ${a.name}`}
              onClick={() => { setRenamingId(a.id); setText(a.name); }}
              style={{
                width: 30, height: 30, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)',
                color: 'var(--mute)', cursor: 'pointer', fontSize: 13,
              }}
            >
              ✎
            </button>
          </div>
        );
      })}
    </Sheet>
  );
}
