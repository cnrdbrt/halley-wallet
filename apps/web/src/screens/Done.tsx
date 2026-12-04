import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@halley/ui';
import { useDrafts } from '../state/drafts';
import { useUi } from '../state/ui';

/** Shared success screen for sends, cash deposits and cash withdrawals. */
export function Done() {
  const navigate = useNavigate();
  const done = useDrafts((s) => s.done);
  const resetForms = useDrafts((s) => s.resetForms);
  const setTab = useUi((s) => s.setHomeTab);

  if (!done) return <Navigate to="/" replace />;

  return (
    <main
      style={{
        flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24,
        boxSizing: 'border-box', animation: 'rise .25s ease', textAlign: 'center', minHeight: 0, overflow: 'auto',
      }}
    >
      <div style={{ flex: 1 }} />
      <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'var(--up)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 26, fontWeight: 800, flex: 'none' }}>✓</div>
      <h1 style={{ font: '800 22px var(--font)', margin: '20px 0 0' }}>{done.title}</h1>
      <div style={{ color: 'var(--mute)', marginTop: 6, lineHeight: 1.5 }}>{done.sub}</div>
      {done.addr && (
        <div
          style={{
            marginTop: 14, padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)',
            fontSize: 11, color: 'var(--mute)', wordBreak: 'break-all', lineHeight: 1.5,
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--fg)' }}>From</span> {done.addr}
        </div>
      )}
      <div style={{ flex: 1 }} />
      <Button
        style={{ width: '100%', flex: 'none' }}
        onClick={() => { setTab('activity'); navigate('/', { replace: true }); resetForms(); }}
      >
        Done
      </Button>
    </main>
  );
}
