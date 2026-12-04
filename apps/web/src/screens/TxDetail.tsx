import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { fmtWhenFull } from '@halley/shared';
import { Card, Header, Loading, Row, Screen } from '@halley/ui';
import { api } from '../api';
import { useMoney } from '../hooks/queries';
import { ACTIVITY_ICON, STATUS_LABEL, activityAmount, networkLabel, statusColor } from '../lib/activity';
import { useUi } from '../state/ui';

export function TxDetail() {
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const setTab = useUi((s) => s.setHomeTab);
  const { money } = useMoney();
  const q = useQuery({ queryKey: ['activityItem', id], queryFn: () => api.activity.get(id), refetchInterval: (r) => (r.state.data?.status === 'PENDING' ? 2000 : false) });

  const back = () => { setTab('activity'); navigate('/'); };
  if (q.isError) return <Screen><Header onBack={back} title="Not found" /></Screen>;
  if (!q.data) return <Loading />;
  const tx = q.data;
  const d = tx.detail;
  const tone = tx.direction > 0 ? 'var(--up)' : 'var(--fg)';
  const footnote = d.provider === 'vita'
    ? 'Vita Orchestrator acredita el peso y liquida USDT en TRC20.'
    : d.rate
      ? 'Settled instantly inside Halley — no on-chain transaction.'
      : d.method ? 'Processed through Halley’s payment partner.' : 'Internal ledger entry.';

  return (
    <Screen>
      <Header onBack={back} title={tx.title} />
      <div style={{ textAlign: 'center', marginTop: 22 }}>
        <div
          style={{
            width: 52, height: 52, margin: '0 auto', borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--panel)',
            display: 'grid', placeItems: 'center', fontSize: 22, color: tone,
          }}
        >
          {ACTIVITY_ICON[tx.type](tx.direction)}
        </div>
        <div style={{ font: '800 30px/1 var(--font)', letterSpacing: '-.03em', marginTop: 14, color: tone }}>{activityAmount(tx, money)}</div>
        <div className="status-pill" style={{ marginTop: 10, color: statusColor(tx.status) }}>
          <span className="dot" />{STATUS_LABEL[tx.status]}
        </div>
      </div>
      <Card style={{ marginTop: 22 }}>
        <Row label="Date">{fmtWhenFull(tx.ts)}</Row>
        <Row label="Account">{d.accountName}</Row>
        {d.chain && <Row label="Network">{networkLabel(tx)}</Row>}
        {d.toAddress && <Row stack label={tx.direction < 0 ? 'Sent to' : 'Deposited to'}>{d.toAddress}</Row>}
        {d.fromAddress && <Row stack label={d.fromIsOneTime ? 'Sent from (one-time address)' : 'From'}>{d.fromAddress}</Row>}
        {d.method && <Row label="Method" valueStyle={{ fontSize: 13 }}>{d.method}</Row>}
        {d.rate && <Row label="Rate">{d.rate}</Row>}
        {d.txid && (
          <div className="row row--stack">
            <span className="row-label">Transaction ID</span>
            <span style={{ fontSize: 11, fontWeight: 600, wordBreak: 'break-all', color: 'var(--mute)' }}>{d.txid}</span>
          </div>
        )}
        {d.reference && <Row label="Reference">{d.reference}</Row>}
        {d.cvu && <Row stack label="CVU">{d.cvu}</Row>}
      </Card>
      {d.txid && d.explorerUrl ? (
        <a className="btn btn--panel push" style={{ marginTop: 14 }} href={d.explorerUrl} target="_blank" rel="noopener noreferrer">
          View on {d.explorerName} ↗
        </a>
      ) : (
        <div className="small push" style={{ textAlign: 'center', paddingTop: 14 }}>{footnote}</div>
      )}
    </Screen>
  );
}
