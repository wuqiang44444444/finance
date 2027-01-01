import type { Order, Trade } from '../engine/account';
import { feeTotal } from '../engine/fees';
import type { PositionView } from '../engine/portfolio';
import { mustStock } from '../engine/stocks';
import { dayOf, fmtMd, fmtTime } from '../engine/time';
import { useApp } from '../state/store';
import { Empty, Flash } from './common';
import { money, pct, px, px3, shares, signed, spct, tone } from './format';
import { stockHref } from './router';

const Name = ({ code }: { code: string }) => (
  <td className="c-name">
    <a href={stockHref(code)}>{mustStock(code).name}</a>
    <span className="code num">{code}</span>
  </td>
);
const SideTag = ({ side }: { side: 'buy' | 'sell' }) => (
  <td className={side === 'buy' ? 'up' : 'down'}>{side === 'buy' ? '买入' : '卖出'}</td>
);

export function PositionsTable({ rows }: { rows: PositionView[] }) {
  if (!rows.length) return <Empty>当前空仓，到行情页挑一只股票买入吧</Empty>;
  return (
    <table className="grid-table" data-testid="positions">
      <thead>
        <tr>
          <th className="c-name">名称代码</th>
          <th className="r">持仓</th><th className="r">可卖</th><th className="r">成本价</th><th className="r">现价</th>
          <th className="r">市值</th><th className="r">持仓盈亏</th><th className="r">盈亏比例</th>
          <th className="r">当日盈亏</th><th className="r">仓位</th><th className="r">操作</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.code} data-code={p.code}>
            <Name code={p.code} />
            <td className="r num">{shares(p.qty)}</td>
            <td className="r num" title={p.locked ? `${shares(p.locked)} 股为今日买入，T+1 锁定` : p.frozen ? `${shares(p.frozen)} 股被卖单冻结` : undefined}>
              {shares(p.available)}{p.locked > 0 && <em className="tag amber">T+1</em>}
            </td>
            <td className="r num">{px3(p.avgCost)}</td>
            <td className={`r num ${tone(p.pct)}`}><Flash value={p.last} /></td>
            <td className="r num">{money(p.value)}</td>
            <td className={`r num strong ${tone(p.pnl)}`}>{signed(p.pnl)}</td>
            <td className={`r num ${tone(p.pnl)}`}>{spct(p.pnlPct)}</td>
            <td className={`r num ${tone(p.dayPnl)}`}>{signed(p.dayPnl)}</td>
            <td className="r num dim">{pct(p.weight, 1)}</td>
            <td className="r ops">
              <a className="op up" href={stockHref(p.code, 'buy')}>买</a>
              <a className="op down" href={stockHref(p.code, 'sell')}>卖</a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const statusText = (o: Order) => {
  if (o.status === 'open') return o.filled ? '部分成交' : '已报待成';
  if (o.status === 'filled') return '已成交';
  if (o.status === 'expired') return o.filled ? '部成，日终撤单' : '日终撤单';
  return o.filled ? '部成部撤' : '已撤单';
};

export function OrdersTable({ rows, empty }: { rows: Order[]; empty: string }) {
  const cancel = useApp((s) => s.cancel);
  const today = useApp((s) => dayOf(s.sec));
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <table className="grid-table" data-testid="orders">
      <thead>
        <tr>
          <th>时间</th><th className="c-name">名称代码</th><th>方向</th><th className="r">委托价</th>
          <th className="r">委托量</th><th className="r">已成</th><th className="r">成交均价</th><th>状态</th><th className="r">操作</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((o) => (
          <tr key={o.id} data-order={o.id}>
            <td className="num dim">{dayOf(o.sec) === today ? '' : `${fmtMd(o.sec)} `}{fmtTime(o.sec)}</td>
            <Name code={o.code} />
            <SideTag side={o.side} />
            <td className="r num">{o.type === 'market' ? '市价' : px(o.price)}</td>
            <td className="r num">{shares(o.qty)}</td>
            <td className="r num">{shares(o.filled)}</td>
            <td className="r num">{o.filled ? px3(o.amount / o.filled) : '—'}</td>
            <td className={o.status === 'open' ? 'amber' : 'dim'}>{statusText(o)}</td>
            <td className="r ops">
              {o.status === 'open' && <button type="button" className="op" onClick={() => cancel(o.id)}>撤单</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TradesTable({ rows, empty }: { rows: Trade[]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <table className="grid-table" data-testid="trades">
      <thead>
        <tr>
          <th>时间</th><th className="c-name">名称代码</th><th>方向</th><th className="r">成交价</th><th className="r">数量</th>
          <th className="r">成交额</th><th className="r">佣金</th><th className="r">印花税</th><th className="r">过户费</th>
          <th className="r">费用合计</th><th className="r">实现盈亏</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => (
          <tr key={t.id}>
            <td className="num dim">{fmtMd(t.sec)} {fmtTime(t.sec)}</td>
            <Name code={t.code} />
            <SideTag side={t.side} />
            <td className="r num">{px(t.price)}</td>
            <td className="r num">{shares(t.qty)}</td>
            <td className="r num">{money(t.amount)}</td>
            <td className="r num dim">{money(t.fees.commission)}</td>
            <td className="r num dim">{money(t.fees.stamp)}</td>
            <td className="r num dim">{money(t.fees.transfer)}</td>
            <td className="r num">{money(feeTotal(t.fees))}</td>
            <td className={`r num ${tone(t.realized ?? 0)}`}>{t.realized === undefined ? '—' : signed(t.realized)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const newestFirst = <T extends { sec: number; id: number }>(xs: T[]) =>
  [...xs].sort((a, b) => b.sec - a.sec || b.id - a.id);
