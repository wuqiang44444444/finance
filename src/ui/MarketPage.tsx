import { memo, useMemo, useState } from 'react';
import type { Quote } from '../engine/market';
import { summarize } from '../engine/portfolio';
import { SECTORS, STOCKS, type Stock } from '../engine/stocks';
import { useApp } from '../state/store';
import { Empty, Flash, Seg, Spark, Star } from './common';
import { amount, lots, money, pct, px, signed, spct, spx, tone } from './format';
import { go, stockHref } from './router';

type Scope = 'all' | 'watch' | 'sh' | 'sz' | 'cy';
const SCOPES = [['all', '全部'], ['watch', '自选'], ['sh', '沪市'], ['sz', '深市主板'], ['cy', '创业板']] as const;

type SortKey = 'code' | 'last' | 'pct' | 'change' | 'volume' | 'amount' | 'turnover' | 'amplitude' | 'high' | 'low' | 'prevClose';
const COLS: { key: SortKey; label: string; cls?: string }[] = [
  { key: 'last', label: '最新价' },
  { key: 'pct', label: '涨跌幅' },
  { key: 'change', label: '涨跌', cls: 'w1' },
  { key: 'volume', label: '成交量(手)', cls: 'w2' },
  { key: 'amount', label: '成交额', cls: 'w2' },
  { key: 'turnover', label: '换手', cls: 'w3' },
  { key: 'amplitude', label: '振幅', cls: 'w3' },
  { key: 'high', label: '最高', cls: 'w3' },
  { key: 'low', label: '最低', cls: 'w3' },
  { key: 'prevClose', label: '昨收', cls: 'w3' },
];

const Row = memo(
  function Row({ stock, q, sec }: { stock: Stock; q: Quote; sec: number }) {
    const t = tone(q.change);
    const sealed = q.last === q.limitUp ? '涨停' : q.last === q.limitDown ? '跌停' : '';
    return (
      <tr onClick={() => go(stockHref(stock.code))} data-code={stock.code}>
        <td className="c-star"><Star stock={stock} /></td>
        <td className="c-name">
          <a href={stockHref(stock.code)} onClick={(e) => e.stopPropagation()}>{stock.name}</a>
          <span className="code num">{stock.code}</span>
          {sealed && <em className={`tag ${t}`}>{sealed}</em>}
        </td>
        <td className="c-spark"><Spark stock={stock} q={q} sec={sec} /></td>
        <td className={`r num strong ${t}`}><Flash value={q.last} /></td>
        <td className={`r num strong ${t}`}>{spct(q.pct)}</td>
        <td className={`r num w1 ${t}`}>{spx(q.change)}</td>
        <td className="r num w2">{lots(q.volume)}</td>
        <td className="r num w2">{amount(q.amount)}</td>
        <td className="r num w3 dim">{pct(q.turnover)}</td>
        <td className="r num w3 dim">{pct(q.amplitude)}</td>
        <td className={`r num w3 ${tone(q.high - q.prevClose)}`}>{px(q.high)}</td>
        <td className={`r num w3 ${tone(q.low - q.prevClose)}`}>{px(q.low)}</td>
        <td className="r num w3 dim">{px(q.prevClose)}</td>
        <td className="w4 dim c-sector">{stock.sector}</td>
      </tr>
    );
  },
  (a, b) =>
    a.stock === b.stock && a.q.last === b.q.last && a.q.volume === b.q.volume &&
    a.q.prevClose === b.q.prevClose && Math.floor(a.sec / 60) === Math.floor(b.sec / 60),
);

export function MarketPage() {
  const quotes = useApp((s) => s.quotes);
  const sec = useApp((s) => s.sec);
  const watch = useApp((s) => s.watch);
  const [scope, setScope] = useState<Scope>('all');
  const [sector, setSector] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null);

  const rows = useMemo(() => {
    let list = STOCKS.filter(
      (s) =>
        (scope === 'all' || (scope === 'watch' ? watch.includes(s.code) : scope === 'cy' ? s.board === '创业板'
          : scope === 'sh' ? s.exchange === 'SH' : s.board === '深市主板')) &&
        (!sector || s.sector === sector),
    );
    if (scope === 'watch') list = [...list].sort((a, b) => watch.indexOf(a.code) - watch.indexOf(b.code));
    if (sort) {
      const dir = sort.desc ? -1 : 1;
      const key = sort.key;
      list = [...list].sort((a, b) => {
        const x = quotes.get(a.code)!;
        const y = quotes.get(b.code)!;
        return (key === 'code' ? x.code.localeCompare(y.code) : x[key] - y[key]) * dir;
      });
    }
    return list;
  }, [quotes, scope, sector, sort, watch]);

  const clickSort = (key: SortKey) =>
    setSort((s) => (s?.key !== key ? { key, desc: key !== 'code' } : s.desc === (key !== 'code') ? { key, desc: !s.desc } : null));
  const ariaSort = (key: SortKey) => (sort?.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none');
  const arrow = (key: SortKey) => (sort?.key === key ? (sort.desc ? ' ↓' : ' ↑') : '');

  return (
    <main className="market">
      <section className="panel market-main" aria-label="行情列表">
        <div className="bar">
          <Seg label="股票范围" value={scope} options={SCOPES} onChange={setScope} />
          <select aria-label="行业" value={sector ?? ''} onChange={(e) => setSector(e.target.value || null)}>
            <option value="">全部行业</option>
            {SECTORS.map((s) => <option key={s}>{s}</option>)}
          </select>
          <span className="dim bar-note">{rows.length} 只</span>
        </div>
        <div className="scroll">
          <table className="grid-table market-table">
            <thead>
              <tr>
                <th className="c-star" />
                <th className="c-name" aria-sort={ariaSort('code')}>
                  <button type="button" onClick={() => clickSort('code')}>名称代码{arrow('code')}</button>
                </th>
                <th className="c-spark">今日走势</th>
                {COLS.map((c) => (
                  <th key={c.key} className={`r ${c.cls ?? ''}`} aria-sort={ariaSort(c.key)}>
                    <button type="button" className={sort?.key === c.key ? 'on' : ''} onClick={() => clickSort(c.key)}>
                      {c.label}{arrow(c.key)}
                    </button>
                  </th>
                ))}
                <th className="w4">行业</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => <Row key={s.code} stock={s} q={quotes.get(s.code)!} sec={sec} />)}
            </tbody>
          </table>
          {!rows.length && (
            <Empty>{scope === 'watch' && !watch.length ? '还没有自选股，点击股票名称左侧的星标即可添加' : '当前筛选条件下没有股票'}</Empty>
          )}
        </div>
      </section>
      <aside className="market-side">
        <Breadth quotes={quotes} />
        <Movers quotes={quotes} />
        <SectorHeat quotes={quotes} active={sector} onPick={setSector} />
        <AccountCard />
      </aside>
    </main>
  );
}

const BUCKETS: [string, (p: number) => boolean][] = [
  ['<-5', (p) => p < -0.05],
  ['-5~-3', (p) => p >= -0.05 && p < -0.03],
  ['-3~-1', (p) => p >= -0.03 && p < -0.01],
  ['-1~0', (p) => p >= -0.01 && p < 0],
  ['0', (p) => p === 0],
  ['0~1', (p) => p > 0 && p <= 0.01],
  ['1~3', (p) => p > 0.01 && p <= 0.03],
  ['3~5', (p) => p > 0.03 && p <= 0.05],
  ['>5', (p) => p > 0.05],
];

function Breadth({ quotes }: { quotes: Map<string, Quote> }) {
  const ps = [...quotes.values()].map((q) => q.pct);
  const up = ps.filter((p) => p > 0).length;
  const down = ps.filter((p) => p < 0).length;
  const counts = BUCKETS.map(([, f]) => ps.filter(f).length);
  const max = Math.max(...counts);
  return (
    <section className="panel">
      <h2>涨跌分布</h2>
      <div className="hist" role="img" aria-label={`上涨 ${up} 家，下跌 ${down} 家`}>
        {BUCKETS.map(([label], i) => (
          <div key={label} className={i < 4 ? 'down' : i > 4 ? 'up' : 'flat'}>
            <span className="num">{counts[i]}</span>
            <i style={{ height: `${2 + (counts[i] / max) * 46}px` }} />
            <small className="num">{label}</small>
          </div>
        ))}
      </div>
      <div className="split">
        <span className="up">涨 <b className="num">{up}</b></span>
        <span className="split-bar"><i style={{ flex: up }} className="bg-up" /><i style={{ flex: ps.length - up - down }} className="bg-flat" /><i style={{ flex: down }} className="bg-down" /></span>
        <span className="down"><b className="num">{down}</b> 跌</span>
      </div>
    </section>
  );
}

function Movers({ quotes }: { quotes: Map<string, Quote> }) {
  const [dir, setDir] = useState<'up' | 'down'>('up');
  const list = [...STOCKS]
    .sort((a, b) => (quotes.get(b.code)!.pct - quotes.get(a.code)!.pct) * (dir === 'up' ? 1 : -1))
    .slice(0, 6);
  return (
    <section className="panel">
      <h2>
        异动排行
        <Seg label="排行方向" value={dir} options={[['up', '涨幅'], ['down', '跌幅']]} onChange={setDir} />
      </h2>
      <ol className="movers">
        {list.map((s) => {
          const q = quotes.get(s.code)!;
          return (
            <li key={s.code}>
              <a href={stockHref(s.code)}>
                <span>{s.name}</span>
                <span className={`num r ${tone(q.change)}`}>{px(q.last)}</span>
                <span className={`num r ${tone(q.change)}`}>{spct(q.pct)}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SectorHeat({ quotes, active, onPick }: { quotes: Map<string, Quote>; active: string | null; onPick: (s: string | null) => void }) {
  const list = SECTORS.map((name) => {
    const m = STOCKS.filter((s) => s.sector === name);
    return { name, p: m.reduce((x, s) => x + quotes.get(s.code)!.pct, 0) / m.length };
  }).sort((a, b) => b.p - a.p);
  return (
    <section className="panel grow">
      <h2>行业热度<small>平均涨跌幅，点击筛选</small></h2>
      <div className="heat">
        {list.map(({ name, p }) => (
          <button
            key={name}
            type="button"
            aria-pressed={active === name}
            onClick={() => onPick(active === name ? null : name)}
            style={{
              background: `color-mix(in srgb, var(${p >= 0 ? '--up' : '--down'}) ${Math.round(10 + Math.min(Math.abs(p) / 0.045, 1) * 46)}%, var(--panel))`,
            }}
          >
            <span>{name}</span>
            <b className="num">{spct(p)}</b>
          </button>
        ))}
      </div>
    </section>
  );
}

function AccountCard() {
  const { account, quotes, sec, t1 } = useApp();
  const s = summarize(account, quotes, sec, t1);
  return (
    <section className="panel">
      <h2>我的账户<a href="#/portfolio">查看资产</a></h2>
      <dl className="kv">
        <dt>总资产</dt><dd className="num">{money(s.total)}</dd>
        <dt>当日盈亏</dt><dd className={`num ${tone(s.dayPnl)}`}>{signed(s.dayPnl)}</dd>
        <dt>可用资金</dt><dd className="num">{money(s.available)}</dd>
      </dl>
    </section>
  );
}
