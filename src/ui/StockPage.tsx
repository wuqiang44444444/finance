import { useEffect, useState } from 'react';
import { bookAt, recentTicks, type Book, type Quote } from '../engine/market';
import { summarize } from '../engine/portfolio';
import { mustStock, STOCKS, type Stock } from '../engine/stocks';
import { dayOf, fmtTime } from '../engine/time';
import { useApp } from '../state/store';
import { Empty, Flash, Seg, Star } from './common';
import { amount, lots, pct, px, shares, spct, spx, tone } from './format';
import { OrderPanel, type OrderForm } from './OrderPanel';
import { rememberStock, stockHref } from './router';
import { StockChart } from './StockChart';
import { newestFirst, OrdersTable, PositionsTable, TradesTable } from './tables';

export function StockPage({ code, side }: { code: string; side?: 'buy' | 'sell' }) {
  const stock = mustStock(code);
  const sec = useApp((s) => s.sec);
  const q = useApp((s) => s.quotes.get(code)!);
  const position = useApp((s) => s.account.positions[code]);
  const book = bookAt(stock, sec, q);
  const [form, setForm] = useState<OrderForm>(() => ({ side: side ?? 'buy', type: 'limit', price: px(q.last), qty: '100' }));
  const [sheet, setSheet] = useState(side !== undefined);

  useEffect(() => rememberStock(code), [code]);

  const openSheet = (s: 'buy' | 'sell') => {
    setForm({ ...form, side: s });
    setSheet(true);
  };

  return (
    <main className="stock">
      <StockList active={code} />
      <div className="stock-center">
        <QuoteHead stock={stock} q={q} />
        <StockChart stock={stock} avgCost={position ? position.cost / position.qty : null} />
        <Dock />
      </div>
      <div className="stock-book">
        <BookPanel
          q={q}
          book={book}
          code={code}
          onPick={(price) => setForm({ ...form, type: 'limit', price: px(price) })}
        />
        <TapePanel stock={stock} q={q} sec={sec} />
      </div>
      <div className={`panel stock-order ${sheet ? 'open' : ''}`}>
        <button type="button" className="sheet-close" onClick={() => setSheet(false)}>收起</button>
        <OrderPanel stock={stock} q={q} book={book} form={form} onChange={setForm} onPlaced={() => setSheet(false)} />
        <Pending code={code} />
      </div>
      <div className="trade-bar">
        <span className={`num ${tone(q.change)}`}>{px(q.last)}<small>{spct(q.pct)}</small></span>
        <button type="button" className="bg-up" onClick={() => openSheet('buy')}>买入</button>
        <button type="button" className="bg-down" onClick={() => openSheet('sell')}>卖出</button>
      </div>
    </main>
  );
}

function Pending({ code }: { code: string }) {
  const orders = useApp((s) => s.account.orders);
  const cancel = useApp((s) => s.cancel);
  const open = newestFirst(orders.filter((o) => o.code === code && o.status === 'open'));
  return (
    <section className="pending" aria-label="本股挂单" data-testid="pending">
      <h3>本股挂单</h3>
      <ul>
        {open.map((o) => (
          <li key={o.id}>
            <span className={o.side === 'buy' ? 'up' : 'down'}>{o.side === 'buy' ? '买入' : '卖出'}</span>
            <span className="num">{px(o.price)} × {shares(o.qty)}</span>
            <span className="num dim">已成 {shares(o.filled)}</span>
            <button type="button" className="op" onClick={() => cancel(o.id)}>撤单</button>
          </li>
        ))}
      </ul>
      {!open.length && <p>没有未成交的挂单</p>}
    </section>
  );
}

function StockList({ active }: { active: string }) {
  const quotes = useApp((s) => s.quotes);
  const watch = useApp((s) => s.watch);
  const [scope, setScope] = useState<'watch' | 'all'>('watch');
  const list = scope === 'watch' ? watch.map(mustStock) : STOCKS;
  return (
    <nav className="panel stock-list" aria-label="股票切换">
      <div className="bar">
        <Seg label="列表范围" value={scope} options={[['watch', '自选'], ['all', '全部']]} onChange={setScope} />
      </div>
      <div className="scroll">
        {list.map((s) => {
          const k = quotes.get(s.code)!;
          return (
            <a key={s.code} href={stockHref(s.code)} className={s.code === active ? 'on' : ''} aria-current={s.code === active || undefined}>
              <span>{s.name}<small className="num">{s.code}</small></span>
              <span className={`num r ${tone(k.change)}`}><Flash value={k.last} /><small>{spct(k.pct)}</small></span>
            </a>
          );
        })}
        {!list.length && <Empty>没有自选股</Empty>}
      </div>
    </nav>
  );
}

function QuoteHead({ stock, q }: { stock: Stock; q: Quote }) {
  const t = tone(q.change);
  const rel = (p: number) => tone(p - q.prevClose);
  const items: [string, string, string?][] = [
    ['今开', px(q.open), rel(q.open)],
    ['最高', px(q.high), rel(q.high)],
    ['成交量', `${lots(q.volume)}手`],
    ['换手率', pct(q.turnover)],
    ['涨停', px(q.limitUp), 'up'],
    ['均价', px(q.avg), rel(Math.round(q.avg))],
    ['昨收', px(q.prevClose)],
    ['最低', px(q.low), rel(q.low)],
    ['成交额', amount(q.amount)],
    ['振幅', pct(q.amplitude)],
    ['跌停', px(q.limitDown), 'down'],
    ['流通市值', amount(q.last * stock.float * 1e8)],
  ];
  return (
    <header className="panel quote-head">
      <div className="quote-id">
        <h1>{stock.name}</h1>
        <Star stock={stock} />
        <span className="num code">{stock.code}</span>
        <span className="dim">{stock.board} · {stock.sector}</span>
      </div>
      <div className={`quote-last num ${t}`}>
        <strong data-testid="last-price"><Flash value={q.last} /></strong>
        <span>{spx(q.change)}</span>
        <span>{spct(q.pct)}</span>
      </div>
      <dl className="quote-grid">
        {items.map(([k, v, c]) => (
          <div key={k}><dt>{k}</dt><dd className={`num ${c ?? ''}`}>{v}</dd></div>
        ))}
      </dl>
    </header>
  );
}

const CN = ['一', '二', '三', '四', '五'];

function BookPanel({ q, book, code, onPick }: { q: Quote; book: Book; code: string; onPick: (price: number) => void }) {
  const orders = useApp((s) => s.account.orders);
  const mine = new Set(orders.filter((o) => o.code === code && o.status === 'open').map((o) => `${o.side}${o.price}`));
  const sum = (xs: { lots: number }[]) => xs.reduce((s, l) => s + l.lots, 0);
  const a = sum(book.asks);
  const b = sum(book.bids);
  const max = Math.max(1, ...book.asks.concat(book.bids).map((l) => l.lots));
  const row = (kind: 'sell' | 'buy', i: number) => {
    const l = (kind === 'sell' ? book.asks : book.bids)[i];
    const label = `${kind === 'sell' ? '卖' : '买'}${CN[i]}`;
    return (
      <button key={label} type="button" className={kind} disabled={!l} onClick={() => l && onPick(l.price)}
        title={l ? '点击填入委托价' : undefined}>
        <span className="dim">{label}</span>
        <span className={`num r ${l ? tone(l.price - q.prevClose) : 'dim'}`}>
          {l && mine.has(`${kind}${l.price}`) && <i className="mine" title="你的挂单" />}
          {l ? px(l.price) : '—'}
        </span>
        <span className="num r">{l ? lots(l.lots) : '—'}</span>
        {l && <i className="depth" style={{ width: `${Math.max(2, (l.lots / max) * 100)}%` }} />}
      </button>
    );
  };
  return (
    <section className="panel book" aria-label="五档盘口" data-testid="book">
      <h2>五档盘口<small className="num">委比 <b className={tone(b - a)}>{spct((b - a) / Math.max(1, a + b))}</b></small></h2>
      {[4, 3, 2, 1, 0].map((i) => row('sell', i))}
      <div className={`book-last num ${tone(q.change)}`}>
        <b><Flash value={q.last} /></b><span>{spct(q.pct)}</span>
      </div>
      {[0, 1, 2, 3, 4].map((i) => row('buy', i))}
    </section>
  );
}

function TapePanel({ stock, q, sec }: { stock: Stock; q: Quote; sec: number }) {
  const ticks = recentTicks(stock, sec, 60);
  return (
    <section className="panel tape" aria-label="成交明细" data-testid="tape">
      <h2>成交明细<small>手</small></h2>
      <div className="scroll">
        {ticks.map((t) => (
          <div key={t.sec}>
            <span className="num dim">{fmtTime(t.sec)}</span>
            <span className={`num r ${tone(t.price - q.prevClose)}`}>{px(t.price)}</span>
            <span className={`num r ${t.side === 'B' ? 'up' : 'down'}`}>{t.lots}<i>{t.side}</i></span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Dock() {
  const { account, quotes, sec, t1 } = useApp();
  const [tab, setTab] = useState<'pos' | 'ord' | 'trd'>('pos');
  const today = dayOf(sec);
  const s = summarize(account, quotes, sec, t1);
  const orders = newestFirst(account.orders.filter((o) => dayOf(o.sec) === today));
  const trades = newestFirst(account.trades.filter((t) => dayOf(t.sec) === today));
  return (
    <section className="panel dock" aria-label="持仓与委托">
      <div className="bar">
        <Seg
          label="账户数据"
          value={tab}
          options={[['pos', `持仓 ${s.positions.length}`], ['ord', `当日委托 ${orders.length}`], ['trd', `当日成交 ${trades.length}`]]}
          onChange={setTab}
        />
      </div>
      <div className="scroll">
        {tab === 'pos' && <PositionsTable rows={s.positions} />}
        {tab === 'ord' && <OrdersTable rows={orders} empty="今天还没有委托" />}
        {tab === 'trd' && <TradesTable rows={trades} empty="今天还没有成交" />}
      </div>
    </section>
  );
}
