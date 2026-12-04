import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CHAINS } from '@halley/shared';
import { Button, Header, Loading, Screen, Segmented } from '@halley/ui';
import { api } from '../api';
import { QrCode } from '../components/QrCode';
import { useActiveAccount, usePortfolio, useServerConfig } from '../hooks/queries';
import { copyText } from '../lib/clipboard';
import { ASSET_ICON, CHAIN_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';
import { flash } from '../state/ui';

export function Receive() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const draft = useDrafts((s) => s.recv);
  const patch = useDrafts((s) => s.patch);
  const { data: cfg } = useServerConfig();

  const tok = p.tokens.find((t) => t.sym === draft.sym) ?? p.tokens[0];
  const netId = tok ? (tok.chains.includes(draft.net) ? draft.net : tok.chains[0]) : undefined;
  const addr = useQuery({
    queryKey: ['depositAddress', active?.id, tok?.sym, netId],
    queryFn: () => api.accounts.depositAddress(active!.id, tok!.sym, netId!),
    enabled: !!active && !!tok && !!netId,
    staleTime: Infinity,
  });

  if (!active || !p.ready) return <Loading />;
  if (!tok || !netId) {
    return (
      <Screen>
        <Header onBack={() => navigate('/')} title="Receive" />
        <div className="small" style={{ marginTop: 18 }}>Every crypto asset is hidden. Un-hide one under Manage assets to receive it.</div>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Receive" right={active.name} />
      <div className="kicker" style={{ marginTop: 16 }}>Asset</div>
      <Segmented
        label="Asset" value={tok.sym} onChange={(sym) => patch('recv', { sym })}
        options={p.tokens.map((t) => ({ id: t.sym, label: t.sym, icon: ASSET_ICON[t.sym] }))}
      />
      <div className="kicker" style={{ marginTop: 12 }}>Sender's network</div>
      <Segmented
        label="Sender's network" value={netId} onChange={(net) => patch('recv', { net })}
        options={tok.chains.map((c) => ({ id: c, label: CHAINS[c].name, icon: CHAIN_ICON[c] }))}
      />
      <QrCode value={addr.data?.address} label={`${tok.sym} deposit address on ${CHAINS[netId].name}`} />
      <div
        data-testid="deposit-address"
        style={{
          marginTop: 12, padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)',
          fontSize: 12, fontWeight: 600, lineHeight: 1.5, wordBreak: 'break-all', textAlign: 'center', minHeight: 18,
        }}
      >
        {addr.data?.address ?? (addr.isError ? 'Couldn’t load the address' : '…')}
      </div>
      <div className="small" style={{ marginTop: 8, textAlign: 'center' }}>{addr.data?.note}</div>
      {cfg?.vita && tok.sym === 'USDT' && (
        <div className="fine" style={{ marginTop: 8, textAlign: 'center', lineHeight: 1.4 }}>
          USDT se recibe solo por TRC20.
        </div>
      )}
      <Button
        className="push" style={{ marginTop: 12 }} disabled={!addr.data}
        onClick={async () => addr.data && (await copyText(addr.data.address)) && flash('Address copied')}
      >
        Copy address
      </Button>
    </Screen>
  );
}
