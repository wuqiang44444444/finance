import { useEffect, useMemo, useRef, useState } from 'react';
import { equityCurve, summarize, type Summary } from '../engine/portfolio';
import { mustStock } from '../engine/stocks';
import { dayOf } from '../engine/time';
import { useApp } from '../state/store';
import { mountEquityChart } from './charts';
import { Seg } from './common';
import { money, pct, signed, spct, tone } from './format';
import { newestFirst, OrdersTable, PositionsTable, TradesTable } from './tables';

const SPAN = [['today', '当日'], ['all', '全部']] as const;

export function PortfolioPage() {
  const { account, quotes, sec, t1, cancelAll } = useApp();
  const [orderSpan, setOrderSpan] = useState<'today' | 'all'>('today');
  const [tradeSpan, setTradeSpan] = useState<'today' | 'all'>('all');
  const today = dayOf(sec);
  const s = summarize(account, quotes, sec, t1);
  const orders = newestFirst(account.orders.filter((o) => orderSpan === 'all' || dayOf(o.sec) === today));
  const trades = newestFirst(account.trades.filter((t) => tradeSpan === 'all' || dayOf(t.sec) === today));
  const openCount = account.orders.filter((o) => o.status === 'open').length;

  return (
    <main className="portfolio">
      <AssetPanel s={s} principal={account.principal} />
      <EquityPanel total={s.total} />
      <AllocationPanel s={s} />
      <section className="panel wide" aria-label="持仓列表">
        <h2>持仓列表<small>{s.positions.length} 只，成本含买入费用</small></h2>
        <div className="scroll-x"><PositionsTable rows={s.positions} /></div>
      </section>
      <div className="records">
        <section className="panel orders-panel" aria-label="委托记录">
          <h2>
            {orderSpan === 'today' ? '当日委托' : '全部委托'}
            <Seg label="委托范围" value={orderSpan} options={SPAN} onChange={setOrderSpan} />
            <button type="button" className="tool" disabled={!openCount} onClick={cancelAll}>全部撤单</button>
          </h2>
          <div className="scroll"><OrdersTable rows={orders} empty="今天还没有委托" /></div>
        </section>
        <section className="panel trades-panel" aria-label="成交记录">
          <h2>
            {tradeSpan === 'today' ? '当日成交' : '历史成交'}
            <Seg label="成交范围" value={tradeSpan} options={SPAN} onChange={setTradeSpan} />
          </h2>
          <div className="scroll"><TradesTable rows={trades} empty="没有成交记录" /></div>
        </section>
      </div>
    </main>
  );
}

function AssetPanel({ s, principal }: { s: Summary; principal: number }) {
  return (
    <section className="panel assets" aria-label="资产概况">
      <h2>总资产<small>初始资金 {money(principal)}</small></h2>
      <div className="asset-total num" data-testid="total-asset">{money(s.total)}</div>
      <dl className="asset-grid">
        <div><dt>当日盈亏</dt><dd className={`num ${tone(s.dayPnl)}`} data-testid="day-pnl">{signed(s.dayPnl)}<small>{spct(s.dayPnlPct)}</small></dd></div>
        <div><dt>累计盈亏</dt><dd className={`num ${tone(s.totalPnl)}`}>{signed(s.totalPnl)}<small>{spct(s.totalPnlPct)}</small></dd></div>
        <div><dt>持仓浮动盈亏</dt><dd className={`num ${tone(s.floatPnl)}`}>{signed(s.floatPnl)}</dd></div>
        <div><dt>已实现盈亏</dt><dd className={`num ${tone(s.realizedPnl)}`}>{signed(s.realizedPnl)}</dd></div>
      </dl>
      <div className="balance" aria-label="资产构成">
        <span className="balance-bar">
          <i style={{ flex: s.marketValue }} className="b-mv" />
          <i style={{ flex: s.frozen }} className="b-fz" />
          <i style={{ flex: s.available }} className="b-av" />
        </span>
        <dl>
          <div><dt><i className="b-mv" />持仓市值</dt><dd className="num" data-testid="market-value">{money(s.marketValue)}</dd></div>
          <div><dt><i className="b-fz" />冻结资金</dt><dd className="num" data-testid="frozen">{money(s.frozen)}</dd></div>
          <div><dt><i className="b-av" />可用资金</dt><dd className="num" data-testid="available">{money(s.available)}</dd></div>
        </dl>
      </div>
    </section>
  );
}

function EquityPanel({ total }: { total: number }) {
  const account = useApp((s) => s.account);
  const sec = useApp((s) => s.sec);
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof mountEquityChart> | null>(null);
  useEffect(() => {
    const c = mountEquityChart(host.current!, account.principal);
    chart.current = c;
    return () => {
      chart.current = null;
      c.destroy();
    };
  }, [account.principal]);
  useEffect(() => chart.current?.set(equityCurve(account, sec, total)), [account, sec, total]);
  return (
    <section className="panel equity" aria-label="资产走势">
      <h2>资产走势<small>每日收盘总资产</small></h2>
      <div className="chart-host" ref={host} />
    </section>
  );
}

function AllocationPanel({ s }: { s: Summary }) {
  const rows = useMemo(() => {
    const by = new Map<string, number>();
    for (const p of s.positions) {
      const k = mustStock(p.code).sector;
      by.set(k, (by.get(k) ?? 0) + p.weight);
    }
    return [...by].sort((a, b) => b[1] - a[1]);
  }, [s.positions]);
  const max = Math.max(0.0001, ...rows.map(([, w]) => w));
  return (
    <section className="panel alloc" aria-label="行业分布">
      <h2>行业分布<small>总仓位 {pct(s.exposure, 1)}</small></h2>
      <ul>
        {rows.map(([name, w]) => (
          <li key={name}>
            <span>{name}</span>
            <i><b style={{ width: `${(w / max) * 100}%` }} /></i>
            <span className="num r">{pct(w, 1)}</span>
          </li>
        ))}
        {!rows.length && <li className="dim">空仓</li>}
      </ul>
    </section>
  );
}
