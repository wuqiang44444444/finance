/** 资产、盈亏与净值统计。输入账户和同一时刻的行情，输出展示用数字。 */
import { frozenCash, sellable, type Account, type Trade } from './account';
import { feeTotal } from './fees';
import { closeOfDay, type Quote } from './market';
import { mustStock } from './stocks';
import { DAY_SEC, dayOf, dayStart } from './time';

export interface PositionView {
  code: string;
  qty: number;
  available: number;
  frozen: number;
  locked: number;
  last: number;
  pct: number;
  /** 含买入费用的每股成本（分，可能有小数） */
  avgCost: number;
  cost: number;
  value: number;
  pnl: number;
  pnlPct: number;
  dayPnl: number;
  weight: number;
}

export interface Summary {
  total: number;
  available: number;
  frozen: number;
  marketValue: number;
  /** 当日盈亏 = 现总资产 - 昨日收盘时总资产 */
  dayPnl: number;
  dayPnlPct: number;
  /** 当前持仓的浮动盈亏 */
  floatPnl: number;
  realizedPnl: number;
  totalPnl: number;
  totalPnlPct: number;
  exposure: number;
  positions: PositionView[];
}

/** 交易带来的现金变动：买入为负，卖出为正，含费用 */
export const cashFlow = (t: Trade) =>
  t.side === 'buy' ? -(t.amount + feeTotal(t.fees)) : t.amount - feeTotal(t.fees);

export function summarize(a: Account, quotes: Map<string, Quote>, sec: number, t1: boolean): Summary {
  const today = dayOf(sec);
  const todayTrades = a.trades.filter((t) => dayOf(t.sec) === today);

  // 今日交易对每只股票的股数与现金影响，用来还原昨日收盘时的持仓
  const delta = new Map<string, { qty: number; cash: number }>();
  for (const t of todayTrades) {
    const d = delta.get(t.code) ?? { qty: 0, cash: 0 };
    d.qty += t.side === 'buy' ? t.qty : -t.qty;
    d.cash += cashFlow(t);
    delta.set(t.code, d);
  }
  const dayPnlOf = (code: string, qty: number) => {
    const q = quotes.get(code)!;
    const d = delta.get(code) ?? { qty: 0, cash: 0 };
    return qty * q.last - (qty - d.qty) * q.prevClose + d.cash;
  };

  const held = Object.values(a.positions);
  const marketValue = held.reduce((s, p) => s + p.qty * quotes.get(p.code)!.last, 0);
  const frozen = frozenCash(a);
  const total = a.cash + marketValue;

  const positions = held
    .map((p): PositionView => {
      const q = quotes.get(p.code)!;
      const s = sellable(a, p.code, today, t1);
      const value = p.qty * q.last;
      return {
        code: p.code,
        qty: p.qty,
        available: s.available,
        frozen: s.frozen,
        locked: s.locked,
        last: q.last,
        pct: q.pct,
        avgCost: p.cost / p.qty,
        cost: p.cost,
        value,
        pnl: value - p.cost,
        pnlPct: value / p.cost - 1,
        dayPnl: dayPnlOf(p.code, p.qty),
        weight: value / total,
      };
    })
    .sort((x, y) => y.value - x.value);

  let dayPnl = positions.reduce((s, p) => s + p.dayPnl, 0);
  for (const code of delta.keys()) if (!a.positions[code]) dayPnl += dayPnlOf(code, 0);
  const totalPnl = total - a.principal;

  return {
    total,
    available: a.cash - frozen,
    frozen,
    marketValue,
    dayPnl,
    dayPnlPct: dayPnl / (total - dayPnl),
    floatPnl: positions.reduce((s, p) => s + p.pnl, 0),
    realizedPnl: a.trades.reduce((s, t) => s + (t.realized ?? 0), 0),
    totalPnl,
    totalPnlPct: totalPnl / a.principal,
    exposure: marketValue / total,
    positions,
  };
}

/** 每日收盘总资产，由成交流水与历史收盘价重放得到；最后一点为当前总资产。 */
export function equityCurve(a: Account, sec: number, totalNow: number): { sec: number; value: number }[] {
  const today = dayOf(sec);
  const first = dayOf(a.openedSec);
  const out = [{ sec: dayStart(first) - DAY_SEC, value: a.principal }];
  const trades = [...a.trades].sort((x, y) => x.sec - y.sec);
  const qty = new Map<string, number>();
  let cash = a.principal;
  let i = 0;
  for (let d = first; d < today; d++) {
    for (; i < trades.length && dayOf(trades[i].sec) <= d; i++) {
      const t = trades[i];
      cash += cashFlow(t);
      qty.set(t.code, (qty.get(t.code) ?? 0) + (t.side === 'buy' ? t.qty : -t.qty));
    }
    let value = cash;
    for (const [code, n] of qty) value += n * closeOfDay(mustStock(code), d);
    out.push({ sec: dayStart(d), value });
  }
  out.push({ sec: dayStart(today), value: totalNow });
  return out;
}
