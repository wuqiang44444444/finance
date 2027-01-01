/**
 * 账户与撮合。所有函数都是纯函数：传入旧账户，返回新账户，不触碰界面和存储。
 *
 * 只保存 cash（可用 + 冻结的全部现金）和持仓总股数；冻结资金、冻结股份、可用数量都由未完成委托推导，
 * 因此“总资产 = 可用 + 冻结 + 持仓市值”是结构上成立的，不会因为漏释放而失衡。
 *
 * 金额、价格单位为“分”，数量单位为“股”。
 */
import { addFees, calcFees, feeTotal, subFees, ZERO_FEES, type Fees } from './fees';
import { bookAt, dayData, minuteTicks, quoteAt, type Book, type Level, type Quote } from './market';
import { mustStock, stockOf } from './stocks';
import { DAY_SEC, dayOf, dayStart } from './time';

export const LOT = 100;
export const PRINCIPAL = 100_000_000;
const MAX_QTY = 1_000_000;

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'limit' | 'market';
export type OrderStatus = 'open' | 'filled' | 'cancelled' | 'expired';

export interface Order {
  id: number;
  code: string;
  side: OrderSide;
  type: OrderType;
  /** 限价；市价委托为 0 */
  price: number;
  qty: number;
  filled: number;
  /** 累计成交额 */
  amount: number;
  fees: Fees;
  status: OrderStatus;
  sec: number;
  /** 已撮合到的时刻，重新打开页面时从下一秒接着撮合 */
  checkedSec: number;
  doneSec?: number;
}

export interface Trade {
  id: number;
  orderId: number;
  code: string;
  side: OrderSide;
  price: number;
  qty: number;
  amount: number;
  fees: Fees;
  sec: number;
  /** 卖出的已实现盈亏（扣除买卖双边费用） */
  realized?: number;
}

export interface Position {
  code: string;
  qty: number;
  /** 持仓总成本，含买入费用 */
  cost: number;
  /** boughtDay 当天买入的股数，T+1 下当天不可卖 */
  bought: number;
  boughtDay: number;
}

export interface Account {
  principal: number;
  cash: number;
  openedSec: number;
  nextId: number;
  positions: Record<string, Position>;
  orders: Order[];
  trades: Trade[];
}

export interface OrderRequest {
  code: string;
  side: OrderSide;
  type: OrderType;
  /** 分 */
  price: number;
  qty: number;
}

export type PlaceResult =
  | { ok: true; account: Account; order: Order }
  | { ok: false; error: string };

export const emptyAccount = (sec: number): Account => ({
  principal: PRINCIPAL,
  cash: PRINCIPAL,
  openedSec: sec,
  nextId: 1,
  positions: {},
  orders: [],
  trades: [],
});

// ───────────────────────── 推导量 ─────────────────────────

/** 一笔委托当前冻结的资金：剩余数量按限价计，并预留整笔委托尚未收取的费用。 */
export function orderFrozen(o: Order): number {
  if (o.status !== 'open' || o.side !== 'buy') return 0;
  const rest = o.price * (o.qty - o.filled);
  return rest + feeTotal(calcFees('buy', o.amount + rest)) - feeTotal(o.fees);
}

export const frozenCash = (a: Account) => a.orders.reduce((s, o) => s + orderFrozen(o), 0);
export const availableCash = (a: Account) => a.cash - frozenCash(a);

export const frozenShares = (a: Account, code: string) =>
  a.orders.reduce(
    (s, o) => s + (o.status === 'open' && o.side === 'sell' && o.code === code ? o.qty - o.filled : 0),
    0,
  );

export interface Sellable {
  held: number;
  frozen: number;
  /** 因 T+1 当日锁定的股数 */
  locked: number;
  available: number;
}

export function sellable(a: Account, code: string, today: number, t1: boolean): Sellable {
  const p = a.positions[code];
  const held = p?.qty ?? 0;
  const frozen = frozenShares(a, code);
  const locked = t1 && p && p.boughtDay === today ? Math.min(p.bought, held) : 0;
  return { held, frozen, locked, available: Math.max(0, held - frozen - locked) };
}

/** 某价格下，可用资金（含费用）最多能买的整手股数 */
export function maxBuyQty(available: number, price: number): number {
  if (price <= 0 || available <= 0) return 0;
  let lots = Math.floor(available / (price * LOT));
  while (lots > 0) {
    const amt = price * lots * LOT;
    if (amt + feeTotal(calcFees('buy', amt)) <= available) break;
    lots--;
  }
  return Math.min(lots * LOT, MAX_QTY);
}

/** 市价买入按最新价上浮 1%（不超过涨停价）估算可买数量，给下单瞬间的价格变动留余量 */
export const marketBuyRef = (q: Quote) => Math.min(Math.ceil(q.last * 1.01), q.limitUp);

// ───────────────────────── 成交 ─────────────────────────

interface Fill {
  price: number;
  qty: number;
}

/** 按对手盘从优到劣吃单 */
export function sweep(levels: Level[], qty: number, acceptable: (price: number) => boolean = () => true): Fill[] {
  const fills: Fill[] = [];
  let left = qty;
  for (const lv of levels) {
    if (left <= 0 || !acceptable(lv.price)) break;
    const take = Math.min(left, lv.lots * LOT);
    fills.push({ price: lv.price, qty: take });
    left -= take;
  }
  return fills;
}

const fillsAmount = (fills: Fill[]) => fills.reduce((s, f) => s + f.price * f.qty, 0);

function draft(a: Account): Account {
  return { ...a, positions: { ...a.positions }, orders: [...a.orders], trades: [...a.trades] };
}

/** 就地修改 draft 出来的账户 */
function applyFill(a: Account, orderId: number, fill: Fill, sec: number) {
  const i = a.orders.findIndex((o) => o.id === orderId);
  const o = { ...a.orders[i] };
  const amount = fill.price * fill.qty;
  const fees = subFees(calcFees(o.side, o.amount + amount), o.fees);
  o.filled += fill.qty;
  o.amount += amount;
  o.fees = addFees(o.fees, fees);
  o.checkedSec = sec;
  if (o.filled === o.qty) {
    o.status = 'filled';
    o.doneSec = sec;
  }
  a.orders[i] = o;

  const today = dayOf(sec);
  const p = a.positions[o.code];
  let realized: number | undefined;
  if (o.side === 'buy') {
    const gross = amount + feeTotal(fees);
    a.cash -= gross;
    a.positions[o.code] = {
      code: o.code,
      qty: (p?.qty ?? 0) + fill.qty,
      cost: (p?.cost ?? 0) + gross,
      bought: (p?.boughtDay === today ? p.bought : 0) + fill.qty,
      boughtDay: today,
    };
  } else {
    const net = amount - feeTotal(fees);
    const costPart = Math.round((p.cost * fill.qty) / p.qty);
    a.cash += net;
    realized = net - costPart;
    const qty = p.qty - fill.qty;
    if (qty === 0) delete a.positions[o.code];
    else a.positions[o.code] = { ...p, qty, cost: p.cost - costPart, bought: Math.min(p.bought, qty) };
  }
  a.trades.push({
    id: a.nextId++,
    orderId: o.id,
    code: o.code,
    side: o.side,
    price: fill.price,
    qty: fill.qty,
    amount,
    fees,
    sec,
    realized,
  });
}

// ───────────────────────── 下单 / 撤单 ─────────────────────────

export const yuan = (cents: number) =>
  (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface PlaceOptions {
  sec: number;
  t1: boolean;
  /** 默认取该时刻的模拟盘口，测试可以注入 */
  quote?: Quote;
  book?: Book;
}

export function validateOrder(a: Account, req: OrderRequest, opt: PlaceOptions): string | null {
  const stock = stockOf(req.code);
  if (!stock) return '股票代码不存在';
  const q = opt.quote ?? quoteAt(stock, opt.sec);
  if (!Number.isInteger(req.qty) || req.qty <= 0) return '请输入委托数量';
  if (req.qty > MAX_QTY) return '单笔委托不能超过 100 万股';
  if (req.type === 'limit') {
    if (!Number.isInteger(req.price) || req.price <= 0) return '请输入委托价格';
    if (req.price > q.limitUp) return `委托价高于涨停价 ${yuan(q.limitUp)}`;
    if (req.price < q.limitDown) return `委托价低于跌停价 ${yuan(q.limitDown)}`;
  }
  if (req.side === 'buy') {
    if (req.qty % LOT !== 0) return '买入数量须为 100 股的整数倍';
    if (req.type === 'limit') {
      const amt = req.price * req.qty;
      const need = amt + feeTotal(calcFees('buy', amt));
      const avail = availableCash(a);
      if (need > avail) return `可用资金不足：需 ${yuan(need)}，可用 ${yuan(avail)}`;
    }
    return null;
  }
  const s = sellable(a, req.code, dayOf(opt.sec), opt.t1);
  if (s.held === 0) return `未持有${stock.name}，无法卖出`;
  if (req.qty > s.available) {
    if (s.locked > 0)
      return `可卖 ${s.available} 股。今日买入的 ${s.locked} 股受 T+1 限制，下一交易日才能卖出`;
    if (s.frozen > 0) return `可卖 ${s.available} 股，另有 ${s.frozen} 股已被卖出委托冻结`;
    return `可卖数量不足，最多 ${s.available} 股`;
  }
  // 零股只能随全部可卖数量一次卖出
  if (req.qty % LOT !== 0 && req.qty !== s.available) return '卖出数量须为 100 股的整数倍';
  return null;
}

/**
 * 下单。先与当前五档对手盘撮合；限价单剩余部分挂单，市价单剩余部分撤销（最优五档即时成交剩余撤销）。
 */
export function placeOrder(a: Account, req: OrderRequest, opt: PlaceOptions): PlaceResult {
  const error = validateOrder(a, req, opt);
  if (error) return { ok: false, error };
  const stock = mustStock(req.code);
  const quote = opt.quote ?? quoteAt(stock, opt.sec);
  const book = opt.book ?? bookAt(stock, opt.sec, quote);
  const levels = req.side === 'buy' ? book.asks : book.bids;
  const ok = (price: number) =>
    req.type === 'market' || (req.side === 'buy' ? price <= req.price : price >= req.price);
  const fills = sweep(levels, req.qty, ok);

  if (req.type === 'market') {
    if (!fills.length)
      return {
        ok: false,
        error: req.side === 'buy' ? '已封涨停，没有卖盘，市价单无法成交' : '已封跌停，没有买盘，市价单无法成交',
      };
    if (req.side === 'buy') {
      const amt = fillsAmount(fills);
      const need = amt + feeTotal(calcFees('buy', amt));
      const avail = availableCash(a);
      if (need > avail) return { ok: false, error: `可用资金不足：需 ${yuan(need)}，可用 ${yuan(avail)}` };
    }
  }

  const next = draft(a);
  const id = next.nextId++;
  next.orders.push({
    id,
    code: req.code,
    side: req.side,
    type: req.type,
    price: req.type === 'limit' ? req.price : 0,
    qty: req.qty,
    filled: 0,
    amount: 0,
    fees: ZERO_FEES,
    status: 'open',
    sec: opt.sec,
    checkedSec: opt.sec,
  });
  for (const f of fills) applyFill(next, id, f, opt.sec);
  const i = next.orders.length - 1;
  if (req.type === 'market' && next.orders[i].status === 'open')
    next.orders[i] = { ...next.orders[i], status: 'cancelled', doneSec: opt.sec };
  return { ok: true, account: next, order: next.orders[i] };
}

export function cancelOrder(a: Account, id: number, sec: number): Account {
  const i = a.orders.findIndex((o) => o.id === id);
  if (i < 0 || a.orders[i].status !== 'open') return a;
  const next = draft(a);
  next.orders[i] = { ...next.orders[i], status: 'cancelled', doneSec: sec };
  return next;
}

/**
 * 挂单撮合：市场上出现价格不劣于限价的成交，挂单就按自己的限价成交，数量不超过该笔市场成交量。
 * 只依赖时间段内的行情，所以页面一直开着和关掉再打开，得到的成交完全相同。
 */
function matchResting(o: Order, toSec: number): (Fill & { orderId: number; sec: number })[] {
  const stock = mustStock(o.code);
  const out: (Fill & { orderId: number; sec: number })[] = [];
  const day = dayOf(o.sec);
  const base = dayStart(day);
  const d = dayData(stock, day);
  const buy = o.side === 'buy';
  let left = o.qty - o.filled;
  const start = o.checkedSec + 1 - base;
  const end = toSec - base;
  for (let m = Math.floor(start / 60); m <= Math.floor(end / 60) && m < 1440 && left > 0; m++) {
    if (buy ? d.l[m] > o.price : d.h[m] < o.price) continue;
    const t = minuteTicks(stock, day, m);
    for (let s = Math.max(0, start - m * 60); s < 60 && m * 60 + s <= end && left > 0; s++) {
      if (!t.v[s] || (buy ? t.p[s] > o.price : t.p[s] < o.price)) continue;
      const qty = Math.min(left, t.v[s] * LOT);
      out.push({ orderId: o.id, price: o.price, qty, sec: base + m * 60 + s });
      left -= qty;
    }
  }
  return out;
}

/** 把账户推进到 sec：撮合挂单，并撤销跨日未成交的委托。没有变化时返回原对象。 */
export function advance(a: Account, sec: number): Account {
  const open = a.orders.filter((o) => o.status === 'open');
  if (!open.length) return a;
  const today = dayOf(sec);
  const fills = open
    .flatMap((o) => matchResting(o, Math.min(sec, dayStart(dayOf(o.sec)) + DAY_SEC - 1)))
    .sort((x, y) => x.sec - y.sec || x.orderId - y.orderId);
  const stale = open.some((o) => dayOf(o.sec) < today);
  if (!fills.length && !stale) return a;

  const next = draft(a);
  for (const f of fills) applyFill(next, f.orderId, f, f.sec);
  next.orders = next.orders.map((o) =>
    o.status === 'open' && dayOf(o.sec) < today
      ? { ...o, status: 'expired' as const, doneSec: dayStart(dayOf(o.sec)) + DAY_SEC - 1 }
      : o,
  );
  return next;
}
