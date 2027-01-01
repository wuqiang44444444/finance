/**
 * 示例账户。所有预置成交都走真实的下单流程，按当时的模拟盘口成交并计费，
 * 所以现金、持仓、流水和净值曲线天然对得上，不是手写的假数字。
 */
import { advance, emptyAccount, LOT, placeOrder, type Account, type OrderSide } from './account';
import { quoteAt, type Quote } from './market';
import { mustStock } from './stocks';
import { dayOf, dayStart } from './time';

/** [几天前, 时, 分, 代码, 方向, 股数] */
const HISTORY: [number, number, number, string, OrderSide, number][] = [
  [26, 10, 5, '600036', 'buy', 2000],
  [25, 14, 12, '600030', 'buy', 2000],
  [23, 9, 47, '300750', 'buy', 300],
  [21, 13, 26, '600900', 'buy', 2500],
  [18, 10, 38, '000333', 'buy', 600],
  [16, 14, 41, '600030', 'sell', 2000],
  [13, 11, 8, '002594', 'buy', 700],
  [11, 9, 53, '300308', 'buy', 100],
  [9, 21, 15, '600036', 'sell', 500],
  [6, 10, 22, '601899', 'buy', 2000],
  [5, 14, 3, '000333', 'sell', 600],
  [3, 13, 50, '300750', 'sell', 100],
  [1, 10, 17, '600276', 'buy', 800],
];

export function sampleAccount(sec: number): Account {
  const today = dayOf(sec);
  const openedSec = dayStart(today - HISTORY[0][0]) + 9 * 3600;
  let a = emptyAccount(openedSec);
  // 限价留 0.3% 余量，相当于“对手价”下单，通常立即成交
  const buyUpTo = (q: Quote) => Math.min(q.limitUp, Math.round(q.last * 1.003));
  const sellDownTo = (q: Quote) => Math.max(q.limitDown, Math.round(q.last * 0.997));

  for (const [ago, h, m, code, side, qty] of HISTORY) {
    const at = dayStart(today - ago) + h * 3600 + m * 60 + 11;
    const q = quoteAt(mustStock(code), at);
    const price = side === 'buy' ? buyUpTo(q) : sellDownTo(q);
    const r = placeOrder(a, { code, side, qty, type: 'limit', price }, { sec: at, t1: true });
    if (r.ok) a = advance(r.account, at + 300);
  }

  // 今天：一笔已成交的买入（用来展示 T+1 锁定），一笔低挂、暂不会成交的买单（用来展示冻结资金）
  const midday = dayStart(today) + Math.floor((sec - dayStart(today)) * 0.6);
  const boughtToday = '600887';
  const q1 = quoteAt(mustStock(boughtToday), midday);
  const r1 = placeOrder(
    a,
    { code: boughtToday, side: 'buy', type: 'limit', price: buyUpTo(q1), qty: 5 * LOT },
    { sec: midday, t1: true },
  );
  if (r1.ok) a = advance(r1.account, sec);
  const pending = '600519';
  const q2 = quoteAt(mustStock(pending), sec);
  const r2 = placeOrder(
    a,
    { code: pending, side: 'buy', type: 'limit', price: Math.max(q2.limitDown, Math.round(q2.low * 0.965)), qty: LOT },
    { sec, t1: true },
  );
  return r2.ok ? r2.account : a;
}
