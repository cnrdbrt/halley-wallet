import { useNavigate } from 'react-router-dom';
import { CRYPTO_ASSETS, FIAT_ASSETS, type AssetSort, type AssetSymbol } from '@halley/shared';
import { Card, Header, Loading, Screen, Segmented, Switch } from '@halley/ui';
import { useMe, usePatchMe } from '../hooks/queries';
import { ASSET_ICON } from '../lib/icons';

export function Manage() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const patchMe = usePatchMe();
  if (!me) return <Loading />;

  const hidden = new Set(me.hiddenAssets);
  const toggle = (sym: AssetSymbol) => {
    const next = new Set(hidden);
    if (next.has(sym)) next.delete(sym);
    else next.add(sym);
    patchMe.mutate({ hiddenAssets: [...next] });
  };
  const list = (items: { symbol: AssetSymbol; name: string }[]) => (
    <Card style={{ marginTop: 6 }}>
      {items.map((a) => (
        <div key={a.symbol} className="row" style={{ height: 52, padding: '0 14px', gap: 10, boxSizing: 'border-box' }}>
          <img src={ASSET_ICON[a.symbol]} alt="" className="round" width={26} height={26} />
          <span style={{ flex: 1, fontWeight: 600 }}>
            {a.name} <span style={{ color: 'var(--mute)', fontSize: 12 }}>{a.symbol}</span>
          </span>
          <Switch checked={!hidden.has(a.symbol)} onChange={() => toggle(a.symbol)} label={`Show ${a.name}`} />
        </div>
      ))}
    </Card>
  );

  return (
    <Screen>
      <Header onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))} title="Manage assets" />
      <div style={{ color: 'var(--mute)', fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>
        Hide what you don't use. Hidden assets still count toward your total.
      </div>
      <div className="kicker" style={{ marginTop: 16 }}>Sort</div>
      <Segmented<AssetSort>
        label="Sort assets" value={me.assetSort} onChange={(assetSort) => patchMe.mutate({ assetSort })}
        options={[{ id: 'value', label: 'High → low' }, { id: 'valueAsc', label: 'Low → high' }, { id: 'default', label: 'Default' }]}
      />
      <div className="kicker" style={{ marginTop: 16 }}>Crypto</div>
      {list(CRYPTO_ASSETS)}
      <div className="kicker" style={{ marginTop: 16 }}>Cash</div>
      {list(FIAT_ASSETS)}
    </Screen>
  );
}
