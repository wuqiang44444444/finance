import { describe, expect, it } from 'vitest';
import {
  advance, availableCash, cancelOrder, emptyAccount, frozenCash, marketBuyRef, maxBuyQty, placeOrder,
  PRINCIPAL, sellable, type Account, type OrderRequest,
} from './account';
import { calcFees, feeTotal } from './fees';
import { allQuotes, bookAt, quoteAt, type Book, type Quote } from './market';
import { cashFlow, equityCurve, summarize } from './portfolio';
import { Rng } from './rng';
import { sampleAccount } from './seed';
import { mustStock, STOCKS } from './stocks';
import { DAY_SEC, dayOf, dayStart } from './time';

const NOW = Date.UTC(2027, 0, 1, 9, 38, 20) / 1000;
const TODAY = dayOf(NOW);
const CODE = '600036';
const stock = mustStock(CODE);

const quote = (last: number, over: Partial<Quote> = {}): Quote => ({
  ...quoteAt(stock, NOW), last, prevClose: last, limitUp: Math.round(last * 1.1), limitDown: Math.round(last * 0.9), ...over,
});
const book = (asks: [number, number][], bids: [number, number][]): Book => ({
  asks: asks.map(([price, lots]) => ({ price, lots })),
  bids: bids.map(([price, lots]) => ({ price, lots })),
});
const place = (a: Account, req: Partial<OrderRequest>, over: { sec?: number; t1?: boolean; quote?: Quote; book?: Book } = {}) => {
  const r = placeOrder(
    a,
    { code: CODE, side: 'buy', type: 'limit', price: 0, qty: 100, ...req },
    { sec: NOW, t1: true, ...over },
  );
  if (!r.ok) throw new Error(r.error);
  return r;
};
const reject = (a: Account, req: Partial<OrderRequest>, over = {}) => {
  const r = placeOrder(
    a,
    { code: CODE, side: 'buy', type: 'limit', price: 0, qty: 100, ...req },
    { sec: NOW, t1: true, ...over },
  );
  return r.ok ? null : r.error;
};

/** 任何时刻都必须成立的恒等式 */
function checkInvariants(a: Account, sec: number) {
  const s = summarize(a, allQuotes(sec), sec, true);
  expect(s.available + s.frozen + s.marketValue).toBe(s.total);
  expect(s.available).toBeGreaterThanOrEqual(0);
  expect(s.frozen).toBeGreaterThanOrEqual(0);
  expect(s.floatPnl + s.realizedPnl).toBe(s.totalPnl);
  expect(a.cash).toBe(a.principal + a.trades.reduce((x, t) => x + cashFlow(t), 0));
  for (const p of Object.values(a.positions)) {
    expect(p.qty).toBeGreaterThan(0);
    const net = a.trades.filter((t) => t.code === p.code).reduce((x, t) => x + (t.side === 'buy' ? t.qty : -t.qty), 0);
    expect(net).toBe(p.qty);
    const sl = sellable(a, p.code, dayOf(sec), false);
    expect(sl.frozen).toBeLessThanOrEqual(sl.held);
  }
  for (const o of a.orders) {
    const ts = a.trades.filter((t) => t.orderId === o.id);
    expect(ts.reduce((x, t) => x + t.qty, 0)).toBe(o.filled);
    expect(ts.reduce((x, t) => x + feeTotal(t.fees), 0)).toBe(o.filled ? feeTotal(calcFees(o.side, o.amount)) : 0);
  }
  return s;
}

describe('费用', () => {
  it('小额成交按最低 5 元佣金', () => {
    // 10.00 元 × 1000 股 = 10 000 元：佣金 2.5 → 5.00，过户费 0.10
    expect(calcFees('buy', 1_000_000)).toEqual({ commission: 500, stamp: 0, transfer: 10 });
  });
  it('卖出加收万 5 印花税', () => {
    // 100 000 元：佣金 25.00，印花税 50.00，过户费 1.00
    expect(calcFees('sell', 10_000_000)).toEqual({ commission: 2500, stamp: 5000, transfer: 100 });
  });
  it('佣金在 2 万元处越过最低标准', () => {
    expect(calcFees('buy', 2_000_000).commission).toBe(500);
    expect(calcFees('buy', 2_004_000).commission).toBe(501);
  });
  it('一笔委托分多次成交，合计费用与一次成交相同，最低佣金只收一次', () => {
    const b = book([[1000, 2], [1001, 3], [1002, 50]], [[999, 5]]);
    const { account, order } = place(emptyAccount(NOW), { type: 'market', qty: 1000 }, { quote: quote(1000), book: b });
    expect(account.trades.map((t) => [t.price, t.qty])).toEqual([[1000, 200], [1001, 300], [1002, 500]]);
    expect(account.trades.map((t) => t.fees.commission)).toEqual([500, 0, 0]);
    expect(order.fees).toEqual(calcFees('buy', order.amount));
    checkInvariants(account, NOW);
  });
});

describe('买入', () => {
  const q = quote(4000);
  const b = book([[4001, 10], [4002, 10]], [[4000, 10], [3999, 10]]);

  it('限价高于卖一时立即按卖盘价成交，不按委托价', () => {
    const { account, order } = place(emptyAccount(NOW), { price: 4010, qty: 500 }, { quote: q, book: b });
    expect(order.status).toBe('filled');
    expect(account.cash).toBe(PRINCIPAL - 4001 * 500 - feeTotal(calcFees('buy', 4001 * 500)));
    expect(frozenCash(account)).toBe(0);
  });

  it('限价低于卖一时挂单并冻结资金（含费用），撤单全额释放', () => {
    const { account, order } = place(emptyAccount(NOW), { price: 3990, qty: 1000 }, { quote: q, book: b });
    expect(order.status).toBe('open');
    const need = 3990 * 1000 + feeTotal(calcFees('buy', 3990 * 1000));
    expect(frozenCash(account)).toBe(need);
    expect(availableCash(account)).toBe(PRINCIPAL - need);
    checkInvariants(account, NOW);
    const after = cancelOrder(account, order.id, NOW + 5);
    expect(frozenCash(after)).toBe(0);
    expect(availableCash(after)).toBe(PRINCIPAL);
    expect(after.orders[0]).toMatchObject({ status: 'cancelled', doneSec: NOW + 5 });
    expect(cancelOrder(after, order.id, NOW + 6)).toBe(after);
  });

  it('部分成交后剩余挂单，只冻结剩余部分', () => {
    const { account, order } = place(emptyAccount(NOW), { price: 4001, qty: 3000 }, { quote: q, book: b });
    expect(order).toMatchObject({ status: 'open', filled: 1000 });
    const full = feeTotal(calcFees('buy', 4001 * 3000));
    expect(frozenCash(account)).toBe(4001 * 2000 + full - feeTotal(order.fees));
    expect(availableCash(account)).toBe(PRINCIPAL - 4001 * 3000 - full);
    checkInvariants(account, NOW);
  });

  it('市价单吃完五档后剩余撤销', () => {
    const { order, account } = place(emptyAccount(NOW), { type: 'market', qty: 5000 }, { quote: q, book: b });
    expect(order).toMatchObject({ status: 'cancelled', filled: 2000 });
    expect(frozenCash(account)).toBe(0);
  });

  it('拒绝不合规的委托', () => {
    const a = emptyAccount(NOW);
    const o = { quote: q, book: b };
    expect(reject(a, { price: 4000, qty: 150 }, o)).toContain('100 股');
    expect(reject(a, { price: 4401, qty: 100 }, o)).toContain('涨停价');
    expect(reject(a, { price: 3599, qty: 100 }, o)).toContain('跌停价');
    expect(reject(a, { price: 4000, qty: 30000 }, o)).toContain('可用资金不足');
    expect(reject(a, { price: 4000, qty: 0 }, o)).toContain('数量');
    expect(reject(a, { price: 0, qty: 100 }, o)).toContain('价格');
    expect(reject(a, { type: 'market', qty: 100 }, { quote: q, book: book([], [[4400, 10]]) })).toContain('涨停');
    expect(reject({ ...a, cash: 300_000 }, { type: 'market', qty: 100 }, o)).toContain('可用资金不足');
  });

  it('可买数量：含费用不超可用资金，且再多一手就超', () => {
    for (const cash of [0, 99_999, 400_500, 1_000_000, 54_321_098, PRINCIPAL])
      for (const price of [411, 4000, 142_000]) {
        const n = maxBuyQty(cash, price);
        const cost = (k: number) => price * k + feeTotal(calcFees('buy', price * k));
        expect(n % 100).toBe(0);
        expect(cost(n)).toBeLessThanOrEqual(cash);
        expect(cost(n + 100)).toBeGreaterThan(cash);
      }
  });
});

describe('卖出与 T+1', () => {
  const q = quote(4000);
  const b = book([[4001, 10]], [[4000, 10], [3999, 10]]);
  const bought = place(emptyAccount(NOW), { price: 4001, qty: 1000 }, { quote: q, book: b }).account;

  it('当日买入不可卖并给出原因，关闭 T+1 后可卖，次日可卖', () => {
    expect(sellable(bought, CODE, TODAY, true)).toEqual({ held: 1000, frozen: 0, locked: 1000, available: 0 });
    expect(reject(bought, { side: 'sell', price: 4000 }, { quote: q, book: b })).toContain('T+1');
    expect(sellable(bought, CODE, TODAY, false).available).toBe(1000);
    expect(sellable(bought, CODE, TODAY + 1, true).available).toBe(1000);
  });

  it('老仓可卖、当日加仓部分锁定', () => {
    const next = NOW + DAY_SEC;
    const more = place(bought, { price: 4001, qty: 300 }, { sec: next, quote: q, book: b }).account;
    expect(sellable(more, CODE, TODAY + 1, true)).toMatchObject({ held: 1300, locked: 300, available: 1000 });
    const sold = place(more, { side: 'sell', price: 3999, qty: 1000 }, { sec: next, quote: q, book: b }).account;
    expect(sellable(sold, CODE, TODAY + 1, true)).toMatchObject({ held: 300, locked: 300, available: 0 });
  });

  it('卖出挂单冻结股份，撤单释放；已实现盈亏扣除双边费用', () => {
    const next = NOW + DAY_SEC;
    const o = { sec: next, quote: q, book: b };
    const hung = place(bought, { side: 'sell', price: 4200, qty: 600 }, o);
    expect(sellable(hung.account, CODE, TODAY + 1, true)).toMatchObject({ frozen: 600, available: 400 });
    expect(reject(hung.account, { side: 'sell', price: 4200, qty: 500 }, o)).toContain('冻结');
    const freed = cancelOrder(hung.account, hung.order.id, next);
    expect(sellable(freed, CODE, TODAY + 1, true).available).toBe(1000);

    const sold = place(freed, { side: 'sell', type: 'market', qty: 1000 }, o).account;
    const gross = 4000 * 1000;
    const expected = gross - feeTotal(calcFees('sell', gross)) - 4001 * 1000 - feeTotal(calcFees('buy', 4001 * 1000));
    expect(sold.trades.at(-1)!.realized).toBe(expected);
    expect(sold.positions[CODE]).toBeUndefined();
    expect(sold.cash).toBe(PRINCIPAL + expected);
  });

  it('未持有或数量不合规时拒绝', () => {
    expect(reject(emptyAccount(NOW), { side: 'sell', price: 4000 }, { quote: q, book: b })).toContain('未持有');
    expect(reject(bought, { side: 'sell', price: 4000, qty: 150 }, { sec: NOW + DAY_SEC, quote: q, book: b })).toContain('整数倍');
  });
});

describe('挂单撮合', () => {
  // 在当天随后的真实模拟走势里选一个会被触及的价格
  const start = dayStart(TODAY) + 9 * 3600;
  const end = dayStart(TODAY + 1) - 1;
  const q0 = quoteAt(stock, start);
  let low = q0.last;
  let lowAt = start;
  for (let t = start; t <= end; t++) {
    const p = quoteAt(stock, t).last;
    if (p < low) { low = p; lowAt = t; }
  }

  it('价格触及时按限价成交，之前保持挂单', () => {
    const a = place(emptyAccount(start), { price: low, qty: 100 }, { sec: start }).account;
    expect(advance(a, lowAt - 1)).toBe(a);
    const b = advance(a, lowAt);
    expect(b.orders[0]).toMatchObject({ status: 'filled', doneSec: lowAt, amount: low * 100 });
    checkInvariants(b, lowAt);
  });

  it('页面一直开着与关掉再打开，成交结果完全相同', () => {
    const limit = Math.round((low + q0.last) / 2);
    const a = place(emptyAccount(start), { price: limit, qty: 20000 }, { sec: start }).account;
    let live = a;
    for (let t = start + 1; t <= end; t += 1) live = advance(live, t);
    expect(live.trades.length).toBeGreaterThan(1);
    expect(advance(a, end)).toEqual(live);
    let chunks = a;
    for (let t = start + 1; t < end; t += 1009) chunks = advance(chunks, t);
    expect(advance(chunks, end)).toEqual(live);
  });

  it('跨日未成交自动撤单并释放资金', () => {
    const a = place(emptyAccount(start), { price: q0.limitDown, qty: 1000 }, { sec: start }).account;
    expect(frozenCash(a)).toBeGreaterThan(0);
    const b = advance(a, end + 5 * DAY_SEC);
    expect(b.orders[0]).toMatchObject({ status: 'expired', doneSec: end });
    expect(availableCash(b)).toBe(PRINCIPAL);
  });
});

describe('示例账户', () => {
  const times = [NOW, dayStart(TODAY), dayStart(TODAY) + 7, dayStart(TODAY + 1) - 1, NOW + 40 * DAY_SEC, NOW + 400 * DAY_SEC];
  it.each(times)('起始 100 万，流水、现金、持仓、净值相互对得上（%i）', (sec) => {
    const a = sampleAccount(sec);
    expect(a.principal).toBe(PRINCIPAL);
    const s = checkInvariants(a, sec);
    expect(s.positions.length).toBeGreaterThanOrEqual(4);
    expect(a.trades.length).toBeGreaterThanOrEqual(10);
    expect(a.trades.every((t) => t.sec <= sec)).toBe(true);
    expect(Math.abs(s.totalPnlPct)).toBeLessThan(0.25);

    // 当日盈亏 = 现总资产 - 昨收时总资产（由净值曲线独立重放得到）
    const curve = equityCurve(a, sec, s.total);
    expect(s.total - curve.at(-2)!.value).toBe(s.dayPnl);
  });
  it('相同时刻重置得到相同账户', () => {
    expect(sampleAccount(NOW)).toEqual(sampleAccount(NOW));
  });
});

describe('随机操作', () => {
  it('跨多日随机下单、撤单后，资产恒等式始终成立', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const r = new Rng(seed * 7919);
      let sec = NOW;
      let a = emptyAccount(sec);
      let accepted = 0;
      for (let step = 0; step < 160; step++) {
        sec += 1 + r.int(r.next() < 0.1 ? 40_000 : 900);
        a = advance(a, sec);
        const t1 = r.next() < 0.8;
        const s = STOCKS[r.int(6) * 9];
        const q = quoteAt(s, sec);
        const open = a.orders.filter((o) => o.status === 'open');
        if (open.length && r.next() < 0.25) a = cancelOrder(a, open[r.int(open.length)].id, sec);
        else {
          const side = r.next() < 0.55 ? 'buy' : 'sell';
          const type = r.next() < 0.3 ? 'market' : 'limit';
          const max = side === 'buy'
            ? maxBuyQty(availableCash(a), type === 'market' ? marketBuyRef(q) : q.last)
            : sellable(a, s.code, dayOf(sec), t1).available;
          const qty = Math.ceil((max * r.next()) / 100) * 100;
          const price = Math.round(q.last * (1 + (r.next() - 0.5) * 0.02));
          const res = placeOrder(a, { code: s.code, side, type, price, qty }, { sec, t1, quote: q, book: bookAt(s, sec, q) });
          if (res.ok) { a = res.account; accepted++; }
        }
        checkInvariants(a, sec);
      }
      expect(accepted).toBeGreaterThan(40);
      expect(a.trades.some((t) => t.side === 'sell')).toBe(true);
    }
  });
});
