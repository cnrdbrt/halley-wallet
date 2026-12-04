import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { CHAINS, fmtPct, fmtUsdPrice, isCrypto, type CryptoSymbol } from '@halley/shared';
import { Button, Card, Header, Loading, Row, Screen } from '@halley/ui';
import { api } from '../api';
import { useActiveAccount, useMoney, usePortfolio } from '../hooks/queries';
import { ASSET_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';

const chgColor = (c: number) => (c > 0 ? 'var(--up)' : c < 0 ? 'var(--down)' : 'var(--mute)');
const compactUsd = (n: number) =>
  '$' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function sparkPoints(vals: number[]): string {
  if (!vals.length) return '';
  const mn = Math.min(...vals);
  const mx = Math.max(...vals);
  return vals
    .map((y, i) => ((i / (vals.length - 1 || 1)) * 300).toFixed(1) + ',' + (66 - ((y - mn) / (mx - mn || 1)) * 62).toFixed(1))
    .join(' ');
}

export function AssetDetail() {
  const navigate = useNavigate();
  const { symbol = '' } = useParams();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { money, bal, hide } = useMoney();
  const patch = useDrafts((s) => s.patch);
  const valid = isCrypto(symbol);
  const stats = useQuery({
    queryKey: ['stats', symbol], queryFn: () => api.assets.stats(symbol as CryptoSymbol), enabled: valid, refetchInterval: 15_000,
  });

  if (!valid) return <Navigate to="/" replace />;
  const t = p.allTokens.find((x) => x.sym === symbol);
  if (!t || !p.ready || !stats.data) return <Loading />;
  const s = stats.data;
  const price = Number(s.price);
  const color = chgColor(s.change24h);

  return (
    <Screen>
      <Header
        onBack={() => navigate('/')} title={t.name}
        before={<img src={ASSET_ICON[t.sym]} alt="" className="round" width={22} height={22} />}
        right={t.sym}
      />
      <div style={{ marginTop: 16 }}>
        <div className="kicker">Price</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
          <span style={{ font: '800 30px/1 var(--font)', letterSpacing: '-.03em' }}>{fmtUsdPrice(price, true)}</span>
          <span style={{ fontSize: 13, fontWeight: 700, color }}>{fmtPct(s.change24h)} today</span>
        </div>
      </div>
      <div
        style={{
          marginTop: 14, height: 110, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--panel)',
          padding: '10px 12px 6px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column',
        }}
      >
        <svg viewBox="0 0 300 70" preserveAspectRatio="none" style={{ width: '100%', height: 70, display: 'block' }} role="img" aria-label="Price over the last 7 days">
          <polyline points={sparkPoints(s.sparkline7d)} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--mute)', marginTop: 4 }}>
          <span>7 days ago</span><span>Now</span>
        </div>
      </div>
      <Card style={{ marginTop: 14 }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <span className="row-label">Your balance</span>
          <span style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 700 }}>{money(t.valueUsd)}</div>
            <div style={{ fontSize: 12, color: 'var(--mute)' }}>{bal(t.amount)} {t.sym}</div>
          </span>
        </div>
        <Row label="Share of portfolio">{hide ? '••••' : ((t.valueUsd / (p.totalUsd || 1)) * 100).toFixed(1) + '%'}</Row>
        <Row label="24h range">{fmtUsdPrice(s.range24h.low)} – {fmtUsdPrice(s.range24h.high)}</Row>
        <Row label="7d change" valueStyle={{ color: chgColor(s.change7d) }}>{fmtPct(s.change7d)}</Row>
        <Row label="Market cap">{compactUsd(Number(s.marketCap))}</Row>
        <Row label="Networks">{s.chains.map((c) => CHAINS[c].name).join(' · ')}</Row>
      </Card>
      <div className="push" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, paddingTop: 14 }}>
        <Button size="md" className="btn--13" onClick={() => { patch('send', { sym: t.sym, net: t.chains[0] }); navigate('/send'); }}>Send</Button>
        <Button size="md" variant="panel" className="btn--13" onClick={() => { patch('recv', { sym: t.sym, net: t.chains[0] }); navigate('/receive'); }}>Receive</Button>
        <Button size="md" variant="panel" className="btn--13" onClick={() => { patch('swap', { from: t.sym, to: t.sym === 'USDT' ? 'USD' : 'USDT', amt: '' }); navigate('/swap'); }}>Swap</Button>
      </div>
    </Screen>
  );
}
